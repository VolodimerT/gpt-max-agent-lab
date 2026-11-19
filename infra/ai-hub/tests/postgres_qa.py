"""Run with the hash-locked driver and a fresh disposable PostgreSQL database.

Set HUB_QA_ADMIN_DSN and HUB_QA_APP_DSN for the same empty database. The
harness installs the checked-in migrations, creates one more empty database
for the restore drill, and never drops existing objects. Put the matching
pg_dump and pg_restore in PATH.
It routes connections to the test database instead of the Compose hostname.
"""
import hashlib
import json
import os
import shutil
import subprocess
import tarfile
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

import psycopg
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from hub import api, recovery, restore, service

MIGRATIONS = Path(__file__).resolve().parents[1] / 'migrations'
GOAL = {'goal': 'Review GitHub repository PR and CI', 'profile': 'SYNTHETIC_LAB'}
ROUTE = '/v1/projects/lab/missions'
ACTOR = 'lab-qa'
TOKEN = 'synthetic-lab-postgres-qa'
OTHER_TOKEN = 'synthetic-lab-other-qa'


def grant_app(db):
    db.execute('GRANT USAGE ON SCHEMA hub TO hub_app')
    db.execute('GRANT SELECT,INSERT,UPDATE ON hub.jobs TO hub_app')
    db.execute('GRANT SELECT,INSERT ON hub.requests,hub.audit TO hub_app')
    db.execute('GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA hub TO hub_app')


def pg_cli(connection, command, *arguments):
    env = {key: value for key, value in os.environ.items() if not key.startswith('PG')}
    for field in ('host', 'port', 'dbname', 'user', 'password', 'passfile'):
        if field in connection:
            env['PG' + ('DATABASE' if field == 'dbname' else field.upper())] = connection[field]
    subprocess.run([command, '--no-password', *map(str, arguments)], env=env, check=True, timeout=30)


class PostgresQA(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        admin = conninfo_to_dict(os.environ['HUB_QA_ADMIN_DSN'])
        app = conninfo_to_dict(os.environ['HUB_QA_APP_DSN'])
        for key in ('host', 'hostaddr', 'port', 'dbname'):
            if admin.get(key) != app.get(key):
                raise ValueError('QA connections must address the same database')
        if admin.get('host') not in {'127.0.0.1', '::1'} or admin.get('hostaddr') not in {None, admin['host']}:
            raise ValueError('Use a loopback PostgreSQL instance')
        if not admin.get('dbname', '').startswith('gptmax_qa_') or app.get('user') != 'hub_app':
            raise ValueError('Use a fresh gptmax_qa_ database and the hub_app role')

        with psycopg.connect(**admin) as db:
            if db.execute("SELECT 1 FROM information_schema.tables WHERE table_schema IN ('hub','public') LIMIT 1").fetchone():
                raise ValueError('QA database must be empty')
            for migration in sorted(MIGRATIONS.glob('*.sql')):
                db.execute(migration.read_text())
            grant_app(db)

        def connect():
            return psycopg.connect(**app, row_factory=dict_row,
                                   options='-c statement_timeout=5000 -c lock_timeout=3000')

        cls.connect = staticmethod(connect)
        cls.admin = admin
        cls.app = app
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        auth = Path(tmp.name) / 'auth.json'
        auth.write_text(json.dumps({'principals': [
            {'actor': ACTOR, 'projects': ['lab'], 'token_sha256': hashlib.sha256(TOKEN.encode()).hexdigest()},
            {'actor': 'other-qa', 'projects': ['lab'], 'token_sha256': hashlib.sha256(OTHER_TOKEN.encode()).hexdigest()},
        ]}))
        cls.enterClassContext(patch.dict(os.environ, {'AUTH_FILE': str(auth), 'STATE_ROOT': str(Path(tmp.name) / 'tasks')}))
        cls.enterClassContext(patch.object(service, 'connect', connect))
        server = api.Server(('127.0.0.1', 0), api.Handler)
        cls.addClassCleanup(server.server_close)
        cls.base_url = f'http://127.0.0.1:{server.server_port}'
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        cls.addClassCleanup(server.shutdown)

    def request(self, path=ROUTE, payload=None, key=None, token=TOKEN):
        headers = {'Authorization': 'Bearer ' + token}
        data = None
        if payload is not None:
            data = json.dumps(payload).encode()
            headers.update({'Content-Type': 'application/json', 'X-Hub-Intent': '1'})
            if key is not None:
                headers['Idempotency-Key'] = key
        request = urllib.request.Request(self.base_url + path, data=data, headers=headers)
        try:
            with urllib.request.urlopen(request, timeout=10) as response:
                return response.status, json.load(response)
        except urllib.error.HTTPError as error:
            with error:
                return error.code, json.load(error)

    def create(self, key):
        status, job = self.request(payload=GOAL, key=key)
        self.assertEqual(status, 200, job)
        self.assertEqual(job['state'], 'PLANNED')
        return job

    def enqueue(self, job):
        path = ROUTE + '/' + job['id']
        fields = {'binding': job['binding'], 'nonce': job['id'], 'revision': job['revision']}
        status, approved = self.request(path + '/approve', {
            **fields, 'ttl_seconds': 120, 'lab_confirmation': True
        }, 'approve-' + job['id'])
        self.assertEqual(status, 200, approved)
        fields['revision'] = approved['revision']
        status, queued = self.request(path + '/run', fields, 'run-' + job['id'])
        self.assertEqual(status, 200, queued)
        self.assertEqual(queued['state'], 'QUEUED')
        return queued

    def test_07_action_key_is_serialized_across_missions(self):
        jobs = [self.create('action-race-create-' + suffix) for suffix in ('a', 'b')]
        key = 'shared-action-race'
        gate = 27470985
        with psycopg.connect(**self.admin) as admin:
            admin.execute(f"""CREATE FUNCTION hub.qa_gate_action_insert() RETURNS trigger
                LANGUAGE plpgsql AS $$
                BEGIN
                    IF NEW.idem = '{key}' THEN
                        PERFORM pg_advisory_xact_lock({gate});
                    END IF;
                    RETURN NEW;
                END $$""")
            admin.execute("""CREATE TRIGGER qa_gate_action_insert
                BEFORE INSERT ON hub.requests FOR EACH ROW
                EXECUTE FUNCTION hub.qa_gate_action_insert()""")

        def cancel(job):
            path = ROUTE + '/' + job['id'] + '/cancel'
            return self.request(path, {'revision': job['revision']}, key)

        def wait_for_action_locks(monitor, count):
            deadline = time.monotonic() + 4
            while time.monotonic() < deadline:
                waiting = monitor.execute("""SELECT count(*) FROM pg_stat_activity
                    WHERE datname = current_database() AND usename = 'hub_app'
                    AND wait_event_type = 'Lock' AND wait_event = 'advisory'
                    AND (query LIKE 'INSERT INTO hub.requests%'
                         OR query LIKE 'SELECT pg_advisory_xact_lock%')""").fetchone()[0]
                if waiting >= count:
                    return
                time.sleep(.01)
            self.fail(f'Expected {count} concurrent action transactions waiting on locks')

        try:
            with ThreadPoolExecutor(max_workers=2) as pool:
                with psycopg.connect(**self.admin, autocommit=True) as monitor:
                    monitor.execute('SELECT pg_advisory_lock(%s)', (gate,))
                    try:
                        first = pool.submit(cancel, jobs[0])
                        wait_for_action_locks(monitor, 1)
                        second = pool.submit(cancel, jobs[1])
                        wait_for_action_locks(monitor, 2)
                    finally:
                        monitor.execute('SELECT pg_advisory_unlock(%s)', (gate,))
                winner, conflict = first.result(timeout=10), second.result(timeout=10)
            self.assertEqual((winner[0], winner[1]['state']), (200, 'CANCELLED'))
            self.assertEqual(conflict, (409, {'error': 'idempotency_conflict'}))
            self.assertEqual(cancel(jobs[0]), winner)
            status, untouched = self.request(ROUTE + '/' + jobs[1]['id'])
            self.assertEqual((status, untouched['state'], untouched['revision']),
                             (200, 'PLANNED', jobs[1]['revision']))
            with self.connect() as db:
                self.assertEqual(db.execute('SELECT count(*) AS n FROM hub.requests WHERE idem=%s',
                                            (key,)).fetchone()['n'], 1)
        finally:
            with psycopg.connect(**self.admin) as admin:
                admin.execute('DROP TRIGGER qa_gate_action_insert ON hub.requests')
                admin.execute('DROP FUNCTION hub.qa_gate_action_insert()')

    def test_08_worker_lease_must_be_live_after_row_lock(self):
        job = self.create('lease-wait-create')
        worker_id = 'lease-wait-worker'
        with self.connect() as db:
            db.execute("""UPDATE hub.jobs SET state='RUNNING', worker_id=%s,
                          lease_until=clock_timestamp()+interval '2 seconds'
                          WHERE id=%s""", (worker_id, job['id']))

        def check_lease():
            with self.connect() as db:
                return service.active_claim(db, {'id': job['id'], 'worker_id': worker_id})

        with ThreadPoolExecutor(max_workers=1) as pool:
            with self.connect() as blocker, psycopg.connect(**self.admin, autocommit=True) as monitor:
                blocker.execute('SELECT id FROM hub.jobs WHERE id=%s FOR UPDATE', (job['id'],))
                pending = pool.submit(check_lease)
                deadline = time.monotonic() + 1
                while time.monotonic() < deadline:
                    waiting = monitor.execute("""SELECT EXISTS (SELECT 1 FROM pg_stat_activity
                        WHERE datname=current_database() AND wait_event_type='Lock'
                        AND usename='hub_app' AND query LIKE 'SELECT * FROM hub.jobs WHERE id=%')""").fetchone()[0]
                    if waiting:
                        break
                    time.sleep(.01)
                else:
                    self.fail('Expected the worker to wait for the locked mission row')
                monitor.execute("""SELECT pg_sleep(greatest(0,
                    extract(epoch from lease_until-clock_timestamp())) + .05)
                    FROM hub.jobs WHERE id=%s""", (job['id'],))
            self.assertIsNone(pending.result(timeout=5))

    def test_09_expired_approval_denied_despite_api_clock_skew(self):
        from datetime import datetime as RealDatetime, timedelta
        class Skew:
            @staticmethod
            def now(tz=None):return RealDatetime.now(tz)-timedelta(days=1)
        job=self.create('clock-skew-run');path=ROUTE+'/'+job['id']
        fields={'revision':job['revision'],'binding':job['binding'],'nonce':job['id']}
        status,approved=self.request(path+'/approve',{**fields,'ttl_seconds':120,'lab_confirmation':True},'clock-skew-approve')
        self.assertEqual(status,200)
        try:
            with self.connect() as db:db.execute("UPDATE hub.jobs SET approval_until=clock_timestamp()-interval '1 second' WHERE id=%s",(job['id'],))
            with patch.object(service,'datetime',Skew,create=True):
                result=self.request(path+'/run',{**fields,'revision':approved['revision']},'clock-skew-run-action')
            self.assertEqual(result,(400,{'error':'approval_invalid_or_expired'}))
        finally:
            with self.connect() as db:db.execute("UPDATE hub.jobs SET state='CANCELLED',cancel_requested=true,nonce=NULL,approval_until=NULL WHERE id=%s",(job['id'],))

    def test_10_expired_approval_denied_despite_worker_clock_skew(self):
        from datetime import datetime as RealDatetime, timedelta
        class Skew:
            @staticmethod
            def now(tz=None):return RealDatetime.now(tz)-timedelta(days=1)
        job=self.enqueue(self.create('clock-skew-worker'))
        try:
            with self.connect() as db:db.execute("UPDATE hub.jobs SET approval_until=clock_timestamp()-interval '1 second' WHERE id=%s",(job['id'],))
            with patch.object(service,'datetime',Skew,create=True):claimed=service.Hub().claim('skewed-worker')
            self.assertIsNone(claimed)
            with self.connect() as db:row=db.execute('SELECT state,claimed,error FROM hub.jobs WHERE id=%s',(job['id'],)).fetchone()
            self.assertEqual((row['state'],row['claimed'],row['error']),('BLOCKED',False,'approval_invalid_or_expired'))
        finally:
            with self.connect() as db:db.execute("UPDATE hub.jobs SET state='CANCELLED',cancel_requested=true,nonce=NULL,approval_until=NULL WHERE id=%s",(job['id'],))

    def test_11_approval_ttl_begins_after_row_lock(self):
        job=self.create('clock-approval-lock');path=ROUTE+'/'+job['id']+'/approve'
        fields={'revision':job['revision'],'binding':job['binding'],'nonce':job['id'],'ttl_seconds':1,'lab_confirmation':True}
        with ThreadPoolExecutor(max_workers=1) as pool:
            with self.connect() as blocker,psycopg.connect(**self.admin,autocommit=True) as monitor:
                blocker.execute('SELECT id FROM hub.jobs WHERE id=%s FOR UPDATE',(job['id'],))
                pending=pool.submit(self.request,path,fields,'clock-delayed-approval')
                deadline=time.monotonic()+2
                while time.monotonic()<deadline:
                    waiting=monitor.execute("SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND usename='hub_app' AND wait_event_type='Lock' AND query LIKE 'SELECT * FROM hub.jobs WHERE id=%')").fetchone()[0]
                    if waiting:break
                    time.sleep(.01)
                else:self.fail('approval did not wait for row lock')
                monitor.execute('SELECT pg_sleep(1.1)')
            status,response=pending.result(timeout=5)
        self.assertEqual(status,200,response)
        with self.connect() as db:
            remaining=db.execute('SELECT extract(epoch FROM approval_until-clock_timestamp()) AS seconds FROM hub.jobs WHERE id=%s',(job['id'],)).fetchone()['seconds']
        self.assertGreater(remaining,.5,'TTL must not be consumed while waiting on the mission row')

    def test_12_interrupted_reservation_is_quarantined_without_recreation(self):
        hub = service.Hub()
        with patch.object(hub.executor, 'create', side_effect=SystemExit(87)):
            with self.assertRaises(SystemExit):
                hub.create('lab', ACTOR, 'interrupted-reservation', GOAL)
        status, pending = self.request(payload=GOAL, key='interrupted-reservation')
        self.assertEqual((status, pending['state']), (200, 'RESERVED'))
        with self.connect() as db:
            db.execute("UPDATE hub.jobs SET updated_at=clock_timestamp()-interval '5 minutes' WHERE id=%s", (pending['id'],))
        self.assertIsNone(hub.claim('reservation-sweeper'))
        status, recovered = self.request(payload=GOAL, key='interrupted-reservation')
        self.assertEqual((status, recovered['id'], recovered['state'], recovered['error']),
                         (200, pending['id'], 'QUARANTINED', 'plan_interrupted'))
        self.assertFalse((hub.executor.root / pending['id']).exists())

    def test_13_admission_recovers_twenty_reservations_without_worker(self):
        hub = service.Hub()
        actor = 'other-qa'
        with patch.object(hub.executor, 'create', side_effect=SystemExit(87)):
            for i in range(20):
                with self.assertRaises(SystemExit):
                    hub.create('lab', actor, f'stranded-{i}', GOAL)
        with self.connect() as db:
            original = db.execute("SELECT id FROM hub.jobs WHERE actor=%s AND idem='stranded-0'", (actor,)).fetchone()['id']
            db.execute("""UPDATE hub.jobs SET updated_at=clock_timestamp()-interval '5 minutes'
                WHERE actor=%s AND idem LIKE 'stranded-%%'""", (actor,))
        def submit(i):
            return self.request(payload=GOAL, key='rescue-'+str(i), token=OTHER_TOKEN)
        with ThreadPoolExecutor(max_workers=4) as pool:
            results = list(pool.map(submit, range(4)))
        self.assertEqual([status for status, _ in results], [200]*4)
        replay_status, replay = self.request(payload=GOAL, key='stranded-0', token=OTHER_TOKEN)
        self.assertEqual((replay_status,replay['id'],replay['state']), (200,original,'QUARANTINED'))
        self.assertFalse((hub.executor.root/original).exists())
        with self.connect() as db:
            counts = db.execute("""SELECT count(*) AS total,count(DISTINCT j.id) AS distinct_jobs
                FROM hub.jobs j JOIN hub.audit a ON a.job_id=j.id AND a.revision=j.revision
                WHERE j.actor=%s AND j.idem LIKE 'stranded-%%' AND j.state='QUARANTINED'
                AND NOT j.claimed AND a.event='plan_interrupted'""", (actor,)).fetchone()
        self.assertEqual((counts['total'],counts['distinct_jobs']), (20,20))
        # Independent clients race on one key while another plan is still fresh.
        with patch.object(hub.executor, 'create', side_effect=SystemExit(87)):
            with self.assertRaises(SystemExit):
                hub.create('lab', actor, 'still-fresh', GOAL)
        client = """import json,sys,urllib.request
url,payload,token=sys.argv[1:]
req=urllib.request.Request(url,data=payload.encode(),headers={
 'Authorization':'Bearer '+token,'Content-Type':'application/json',
 'X-Hub-Intent':'1','Idempotency-Key':'process-replay'})
with urllib.request.urlopen(req,timeout=8) as response: print(json.load(response)['id'])
"""
        import sys
        def process_submit(_):
            return subprocess.check_output(
                [sys.executable, '-B', '-c', client, self.base_url+ROUTE, json.dumps(GOAL), OTHER_TOKEN],
                text=True, timeout=10).strip()
        with ThreadPoolExecutor(max_workers=3) as pool:
            ids = list(pool.map(process_submit, range(3)))
        self.assertEqual(len(set(ids)),1)
        with self.connect() as db:
            fresh = db.execute("SELECT state,revision FROM hub.jobs WHERE actor=%s AND idem='still-fresh'",(actor,)).fetchone()
            self.assertEqual((fresh['state'],fresh['revision']),('RESERVED',1))

    def test_14_reservation_expiry_and_audit_roll_back_together(self):
        actor = 'rollback-qa'
        hub = service.Hub()
        with patch.object(hub.executor,'create',side_effect=SystemExit(87)):
            with self.assertRaises(SystemExit):
                hub.create('lab',actor,'rollback-reservation',GOAL)
        with self.connect() as db:
            db.execute("""UPDATE hub.jobs SET updated_at=clock_timestamp()-interval '5 minutes'
                WHERE actor=%s""",(actor,))
        with self.connect() as db:
            service.expire_reservations(db,principal=('lab',actor))
            self.assertEqual(db.execute("SELECT state FROM hub.jobs WHERE actor=%s",(actor,)).fetchone()['state'],'QUARANTINED')
            db.rollback()
        with self.connect() as db:
            job = db.execute("SELECT id,state,revision FROM hub.jobs WHERE actor=%s",(actor,)).fetchone()
            self.assertEqual((job['state'],job['revision']),('RESERVED',1))
            self.assertIsNone(db.execute('SELECT seq FROM hub.audit WHERE job_id=%s',(job['id'],)).fetchone())

    def test_01_admission_boundary_and_replay(self):
        for i in range(19):
            self.create(f'capacity-{i}')
        barrier = threading.Barrier(2)

        def submit(key):
            barrier.wait(timeout=5)
            return key, self.request(payload=GOAL, key=key)

        with ThreadPoolExecutor(max_workers=2) as pool:
            responses = dict(pool.map(submit, ('capacity-a', 'capacity-b')))
        self.assertCountEqual([status for status, _ in responses.values()], [200, 400])
        for key, (status, job) in responses.items():
            if status == 200:
                retry_status, retry_job = self.request(payload=GOAL, key=key)
                self.assertEqual((retry_status, retry_job['id']), (200, job['id']))
                self.assertEqual(self.request(payload={**GOAL, 'goal': 'Other goal'}, key=key),
                                 (409, {'error': 'idempotency_conflict'}))
            else:
                self.assertEqual(job, {'error': 'pending_job_limit'})
        with self.connect() as db:
            self.assertEqual(db.execute("SELECT count(*) AS n FROM hub.jobs WHERE state='PLANNED'").fetchone()['n'], 20)
            rows = db.execute("SELECT id,revision FROM hub.jobs WHERE idem LIKE 'capacity-%'").fetchall()
        for row in rows:
            status, job = self.request(ROUTE + '/' + row['id'] + '/cancel', {'revision': row['revision']}, 'cancel-' + row['id'])
            self.assertEqual((status, job['state']), (200, 'CANCELLED'))

    def test_02_cancel_during_planning_preserves_cancellation(self):
        entered = threading.Event()
        proceed = threading.Event()
        original = service.LabExecutor.create

        def delay_result(executor, mid, goal):
            plan = original(executor, mid, goal)
            entered.set()
            if not proceed.wait(timeout=5):
                raise TimeoutError('test planner synchronization')
            return plan

        with patch.object(service.LabExecutor, 'create', delay_result), ThreadPoolExecutor(max_workers=1) as pool:
            started = pool.submit(self.request, ROUTE, GOAL, 'cancel-while-planning')
            try:
                self.assertTrue(entered.wait(timeout=5))
                status, reservation = self.request(payload=GOAL, key='cancel-while-planning')
                self.assertEqual((status, reservation['state']), (200, 'RESERVED'))
                path = ROUTE + '/' + reservation['id']
                status, cancelled = self.request(path + '/cancel', {'revision': reservation['revision']}, 'cancel-reservation')
                self.assertEqual((status, cancelled['state']), (200, 'CANCELLED'))
            finally:
                proceed.set()
            status, latest = started.result(timeout=10)
        self.assertEqual((status, latest['state']), (200, 'CANCELLED'))
        self.assertEqual(latest['revision'], cancelled['revision'])
        self.assertEqual(self.request(path), (200, cancelled))

    def test_03_mission_control_and_all_result_paths_reverify(self):
        mission = self.enqueue(self.create('engineering-mission'))
        hub = service.Hub()
        claimed = hub.claim('work-qa')
        self.assertEqual(claimed['id'], mission['id'])
        self.assertIsNone(hub.claim('second-worker'))
        path = ROUTE + '/' + mission['id']
        entered = threading.Event()
        proceed = threading.Event()
        original = service.LabExecutor.runtime

        def pause_at_checkpoint(executor, mid, hook=None):
            if hook is None:
                return original(executor, mid)

            def observe(event, state):
                hook(event, state)
                if event == 'tool_intent' and not entered.is_set():
                    entered.set()
                    if not proceed.wait(timeout=5):
                        raise TimeoutError('test worker checkpoint synchronization')

            return original(executor, mid, observe)

        def inspect_active_checkpoint():
            try:
                self.assertTrue(entered.wait(timeout=5))
                status, active = self.request(path)
                self.assertEqual((status, active['state']), (200, 'RUNNING'))
                self.assertIsNone(active['result'])
                self.assertEqual(active['progress']['current_step'], 'repository')
                self.assertEqual(active['progress']['completed_steps'], 0)
                return active
            finally:
                proceed.set()

        with patch.object(service.LabExecutor, 'runtime', pause_at_checkpoint), ThreadPoolExecutor(max_workers=1) as pool:
            probe = pool.submit(inspect_active_checkpoint)
            hub.execute(claimed)
            active = probe.result(timeout=10)
        status, completed = self.request(path)
        self.assertEqual(status, 200, completed)
        self.assertEqual(completed['state'], 'COMPLETED')
        self.assertEqual(completed['result']['verification'], 'VERIFIED')
        self.assertTrue(completed['result']['report'])
        self.assertTrue(completed['result']['evidence'])
        self.assertGreater(completed['progress']['checkpoint_revision'], active['progress']['checkpoint_revision'])
        self.assertGreater(completed['progress']['completed_steps'], active['progress']['completed_steps'])
        self.assertFalse(completed['protected_execution_ready'])
        self.assertEqual(completed['cost_microusd'], 0)
        self.assertEqual(self.request(payload=GOAL, key='engineering-mission'), (200, completed))

        status, receipt = self.request(path + '/cancel', {'revision': completed['revision']}, 'terminal-receipt')
        self.assertEqual(status, 200, receipt)
        self.assertEqual(self.request(path + '/cancel', {'revision': completed['revision']}, 'terminal-receipt'), (200, receipt))
        with self.connect() as db:
            db.execute('UPDATE hub.jobs SET result=%s WHERE id=%s', (Jsonb({'verification': 'VERIFIED', 'report': 'forged'}), mission['id']))
        expected = (409, {'error': 'evidence_integrity'})
        self.assertEqual(self.request(path), expected)
        self.assertEqual(self.request(payload=GOAL, key='engineering-mission'), expected)
        self.assertEqual(self.request(path + '/cancel', {'revision': receipt['revision']}, 'try-forged-cancel'), expected)
        with self.connect() as db:
            db.execute('UPDATE hub.jobs SET result=%s WHERE id=%s', (Jsonb(completed['result']), mission['id']))

        # The previously valid cached response must also fail if canonical evidence disappears.
        run = hub.executor.root / mission['id'] / 'run'
        report = next((run / 'reports').glob('*.json'))
        contents = report.read_bytes()
        try:
            report.unlink()
            self.assertEqual(self.request(path + '/cancel', {'revision': completed['revision']}, 'terminal-receipt'), expected)
        finally:
            report.write_bytes(contents)

    def test_04_restore_reverifies_evidence_and_fences_authority(self):
        hub = service.Hub()
        fixture = self.enqueue(self.create('restore-completed'))
        hub.execute(hub.claim('restore-fixture'))
        status, completed = self.request(ROUTE + '/' + fixture['id'])
        self.assertEqual((status, completed['state']), (200, 'COMPLETED'))
        claimed = self.enqueue(self.create('restore-spent'))
        self.assertEqual(hub.claim('lost-worker')['id'], claimed['id'])
        queued = self.enqueue(self.create('restore-queued'))
        target_name = self.admin['dbname'] + '_restore'
        if len(target_name.encode()) > 63:
            raise ValueError('QA database name is too long for the restore target')
        with psycopg.connect(**self.admin, autocommit=True) as db:
            db.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(target_name)))
        target_admin = {**self.admin, 'dbname': target_name}
        target_app = {**self.app, 'dbname': target_name}

        def connect_target():
            return psycopg.connect(**target_app, row_factory=dict_row)

        with tempfile.TemporaryDirectory() as directory:
            workspace = Path(directory)
            backup = workspace / 'backup'
            backup.mkdir()
            pg_cli(self.admin, 'pg_dump', '-Fc', '-f', backup / 'database.dump')
            with tarfile.open(backup / 'runtime.tar', 'w') as archive:
                archive.add(hub.executor.root, arcname='tasks')
            (backup / 'images.json').write_text('{}')
            hashes = {path.name: hashlib.sha256(path.read_bytes()).hexdigest() for path in backup.iterdir()}
            (backup / 'SHA256.json').write_text(json.dumps(hashes))
            restore.validate_archive(backup)
            staging = workspace / 'staging'
            shutil.copytree(backup, staging)
            restore.validate_archive(staging)
            (backup / 'database.dump').write_bytes(b'tampered source')
            with self.assertRaisesRegex(ValueError, 'backup_checksum'):
                restore.validate_archive(backup)
            pg_cli(target_admin, 'pg_restore', '--no-owner', '--no-acl', '--exit-on-error',
                   '-d', target_name, staging / 'database.dump')
            state = workspace / 'restored'
            state.mkdir()
            restore.extract(staging, state)
            with self.assertRaisesRegex(ValueError, 'restore_target_not_empty'):
                restore.extract(staging, state)
            with psycopg.connect(**target_admin) as db:
                grant_app(db)
            with patch.object(service, 'connect', connect_target), patch.object(recovery, 'connect', connect_target), \
                    patch.dict(os.environ, {'STATE_ROOT': str(state / 'tasks')}):
                recovery.invalidate_after_restore()
                restored = service.Hub()
                after = restored.get('lab', ACTOR, fixture['id'])
                self.assertEqual(after['result'], completed['result'])
                with connect_target() as db:
                    rows = db.execute('SELECT id,state,claimed,nonce,approval_until FROM hub.jobs WHERE id IN (%s,%s)',
                                      (claimed['id'], queued['id'])).fetchall()
                by_id = {row['id']: row for row in rows}
                self.assertEqual(by_id[claimed['id']]['state'], 'RECOVERY_REQUIRED')
                self.assertTrue(by_id[claimed['id']]['claimed'])
                self.assertEqual(by_id[queued['id']]['state'], 'BLOCKED')
                self.assertTrue(all(row['nonce'] is None and row['approval_until'] is None for row in rows))
                self.assertIsNone(restored.claim('after-restore'))
        path = ROUTE + '/' + queued['id']
        status, cancelled = self.request(path + '/cancel', {'revision': queued['revision']}, 'cancel-restore-source')
        self.assertEqual((status, cancelled['state']), (200, 'CANCELLED'))

    def test_05_expired_worker_cannot_clear_recovery_fence(self):
        hub = service.Hub()
        queued = self.enqueue(self.create('late-worker'))
        stale = hub.claim('old-worker')
        self.assertEqual(stale['id'], queued['id'])
        with self.connect() as db:
            db.execute("UPDATE hub.jobs SET lease_until=now()-interval '1 second' WHERE id=%s", (stale['id'],))
        self.assertIsNone(hub.claim('sweeper'))
        path = ROUTE + '/' + stale['id']
        status, fenced = self.request(path)
        self.assertEqual((status, fenced['state'], fenced['error']), (200, 'RECOVERY_REQUIRED', 'writer_lease_expired'))
        hub.execute(stale)
        self.assertEqual(self.request(path), (200, fenced))
        runtime = hub.executor.runtime(stale['id'])
        try:
            with runtime.store.lock():
                self.assertEqual(runtime.store.check()['state'], 'PLANNED')
        finally:
            runtime.close()

    def test_06_memory_is_scoped_bounded_and_reverifies_evidence(self):
        memory = '/v1/projects/lab/memory/search'
        query = {'query': 'canarytopic', 'limit': 8}
        payload = {**GOAL, 'goal': GOAL['goal'] + ' canarytopic'}
        status, plan = self.request(payload=payload, key='memory-completed')
        self.assertEqual((status, plan['state']), (200, 'PLANNED'))
        status, response = self.request(memory, query)
        self.assertEqual(status, 200)
        self.assertEqual([entry['status'] for entry in response['entries']], ['UNVERIFIED'])
        self.assertEqual(self.request(memory, query, token=OTHER_TOKEN), (200, {'entries': []}))
        self.assertEqual(self.request(memory.replace('/lab/', '/other/'), query), (403, {'error': 'project_forbidden'}))
        self.assertEqual(self.request(memory, {**query, 'limit': 9}), (400, {'error': 'memory_result_limit'}))
        self.assertEqual(self.request(memory, {**query, 'query': 'x' * 257}), (400, {'error': 'memory_query_limit'}))

        hub = service.Hub()
        queued = self.enqueue(plan)
        assigned = hub.claim('memory-worker')
        self.assertEqual(assigned['id'], queued['id'])
        hub.execute(assigned)
        status, blocked = self.request(payload={**payload, 'goal': 'Unsupported canarytopic'}, key='memory-blocked')
        self.assertEqual((status, blocked['state']), (200, 'BLOCKED'))
        status, response = self.request(memory, query)
        self.assertEqual(status, 200)
        entries = {entry['mission_id']: entry for entry in response['entries']}
        self.assertEqual((entries[plan['id']]['kind'], entries[plan['id']]['status']), ('EVIDENCE', 'VERIFIED'))
        self.assertEqual((entries[blocked['id']]['kind'], entries[blocked['id']]['status']), ('FAILURE', 'BLOCKED'))
        self.assertIn('evidence_hash', entries[plan['id']])
        self.assertNotIn('report', entries[plan['id']])
        status, limited = self.request(memory, {**query, 'limit': 1})
        self.assertEqual((status, len(limited['entries'])), (200, 1))
        with patch.object(service, 'adapter_pin', return_value='different-source-pin'):
            status, response = self.request(memory, query)
            self.assertEqual(status, 200)
            stale = next(item for item in response['entries'] if item['mission_id'] == plan['id'])
            self.assertEqual(stale['status'], 'STALE')
            self.assertNotIn('evidence_hash', stale)
        with self.connect() as db:
            db.execute('UPDATE hub.jobs SET result=%s WHERE id=%s', (Jsonb({'verification': 'VERIFIED'}), plan['id']))
        status, response = self.request(memory, query)
        self.assertEqual(status, 200)
        conflict = next(item for item in response['entries'] if item['mission_id'] == plan['id'])
        self.assertEqual(conflict['status'], 'CONFLICT')
        self.assertNotIn('evidence_hash', conflict)


if __name__ == '__main__':
    unittest.main(verbosity=2)
