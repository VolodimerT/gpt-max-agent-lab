"""Real container/TLS/SQL/worker fault tests, only a newly created disposable LAB stack.
Run: python -B tests/stack_qa.py /private/compose.env /private/evidence-dir
Never prints tokens, goals, DB bodies or source observations.
"""
import concurrent.futures
import hashlib
import json
import os
import ssl
import subprocess
import sys
import time
import unittest
import urllib.request
import urllib.error
import uuid
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
ENV=Path(sys.argv[1]).resolve()
OUT=Path(sys.argv[2]).resolve();OUT.mkdir(parents=True,exist_ok=True)
CONFIG=dict(line.split('=',1) for line in ENV.read_text().splitlines() if line and not line.startswith('#'))
PREFIX=['docker','compose','--env-file',str(ENV),'-f',str(ROOT/'compose.yaml')]
COMMANDS=[]

def compose(*args,allowed=(0,),input=None):
    started=time.time()
    result=subprocess.run(PREFIX+list(args),capture_output=True,input=input)
    n=len(COMMANDS)
    (OUT/f'command-{n:03d}.log').write_bytes(result.stdout+result.stderr)
    COMMANDS.append({'args':list(args),'exit_code':result.returncode,'duration_seconds':round(time.time()-started,3),'log':f'command-{n:03d}.log'})
    (OUT/'commands.json').write_text(json.dumps(COMMANDS,indent=2)+'\n')
    if result.returncode not in allowed:raise AssertionError(f'compose exit {result.returncode}; see command-{n:03d}.log')
    return result

def sql(query):
    # Test-only admin fault injection; passwords stay in the container secret mount.
    return compose('exec','-T','postgres','sh','-ec','PGPASSWORD="$(cat /run/secrets/db_admin)" psql -U postgres -d gptmax -At -v ON_ERROR_STOP=1 -c "$1"','qa',query).stdout.decode().strip()

class StackQA(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        token_file=Path(CONFIG['HUB_AUTH_FILE']).parent/'owner-token'
        cls.token=token_file.read_text()
        ca=compose('exec','-T','ingress','cat','/data/caddy/pki/authorities/local/root.crt').stdout
        cls.ssl=ssl.create_default_context(cadata=ca.decode())
        cls.http=urllib.request.build_opener(urllib.request.ProxyHandler({}),urllib.request.HTTPSHandler(context=cls.ssl))
        cls.base='https://localhost:'+CONFIG['HUB_PORT']
    def request(self,path,body=None,*,token=True,headers=None,key=None):
        hs={'Content-Type':'application/json','X-Hub-Intent':'1','Idempotency-Key':key or uuid.uuid4().hex}
        if token:hs['Authorization']='Bearer '+self.token
        hs.update(headers or {})
        req=urllib.request.Request(self.base+path,headers=hs,data=json.dumps(body).encode() if body is not None else None)
        try:
            with self.http.open(req,timeout=15) as response:return response.status,json.load(response)
        except urllib.error.HTTPError as error:return error.code,json.load(error)
    def create(self,key=None):
        code,job=self.request('/v1/projects/lab/missions',{'goal':'Review GitHub repository PR and CI','profile':'SYNTHETIC_LAB'},key=key)
        self.assertEqual(code,200,job)
        deadline=time.monotonic()+5
        while job['state']=='RESERVED' and time.monotonic()<deadline:
            time.sleep(.05);job=self.get(job)
        self.assertEqual(job['state'],'PLANNED');return job
    def action(self,job,action,data,key=None):
        return self.request('/v1/projects/lab/missions/'+job['id']+'/'+action,{'revision':job['revision'],**data},key=key)
    def approve(self,job,ttl=60):
        nonce=uuid.uuid4().hex
        code,value=self.action(job,'approve',{'binding':job['binding'],'nonce':nonce,'ttl_seconds':ttl,'lab_confirmation':True})
        self.assertEqual(code,200,value);return value,nonce
    def enqueue(self,job,nonce,key=None):
        code,value=self.action(job,'run',{'binding':job['binding'],'nonce':nonce},key)
        self.assertEqual(code,200,value);return value
    def get(self,job):
        code,value=self.request('/v1/projects/lab/missions/'+job['id']);self.assertEqual(code,200,value);return value
    def await_terminal(self,job,timeout=30):
        deadline=time.monotonic()+timeout
        while time.monotonic()<deadline:
            current=self.get(job)
            if current['state'] in {'COMPLETED','CANCELLED','QUARANTINED','RECOVERY_REQUIRED','BLOCKED'}:return current
            time.sleep(.2)
        self.fail('terminal timeout')
    def tearDown(self):
        compose('--profile','lab','stop','-t','3','worker')
        # The disposable worker has no state outside named volumes.
        compose('--profile','lab','rm','-f','worker')
    def test_01_tls_health_readiness_and_auth(self):
        self.assertEqual(self.request('/healthz')[0],200)
        untrusted=urllib.request.build_opener(urllib.request.ProxyHandler({}),
            urllib.request.HTTPSHandler(context=ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)))
        with self.assertRaises(urllib.error.URLError) as rejected:
            untrusted.open(self.base+'/healthz',timeout=5)
        self.assertIsInstance(rejected.exception.reason,ssl.SSLCertVerificationError)
        self.assertEqual(self.request('/readyz')[0],200)
        self.assertEqual(self.request('/metrics',token=False)[0],401)
        self.assertEqual(self.request('/v1/projects/lab/missions/'+'a'*32,token=False)[0],401)
        self.assertEqual(self.request('/v1/projects/other/missions',{})[0],403)
    def test_02_csrf_origin_and_default_off(self):
        body={'goal':'Review repository','profile':'SYNTHETIC_LAB'}
        self.assertEqual(self.request('/v1/projects/lab/missions',body,headers={'X-Hub-Intent':'0'})[0],403)
        self.assertEqual(self.request('/v1/projects/lab/missions',body,headers={'Origin':'https://attacker.invalid'})[0],403)
        for profile in ['production','live']:
            self.assertEqual(self.request('/v1/projects/lab/missions',{**body,'profile':profile})[0],403)
        job=self.create()
        self.assertEqual(self.action(job,'run',{'binding':job['binding'],'nonce':'not-approved'})[0],400)
    def test_03_duplicate_create_concurrent_and_conflict(self):
        key=uuid.uuid4().hex
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            jobs=list(pool.map(lambda _:self.create(key),range(4)))
        self.assertEqual(len({j['id'] for j in jobs}),1)
        code,_=self.request('/v1/projects/lab/missions',{'goal':'Review another repository','profile':'SYNTHETIC_LAB'},key=key)
        self.assertEqual(code,409)
    def test_04_end_to_end_and_duplicate_run(self):
        job,nonce=self.approve(self.create());key=uuid.uuid4().hex
        queued=self.enqueue(job,nonce,key)
        replay=self.enqueue(job,nonce,key);self.assertEqual(queued,replay)
        compose('--profile','lab','up','-d','worker')
        final=self.await_terminal(job);self.assertEqual(final['state'],'COMPLETED',final.get('error'))
        self.assertEqual(final['result']['verification'],'VERIFIED')
        self.assertGreater(len(final['result']['evidence']),3)
        self.assertEqual(final['result']['executor'],'SYNTHETIC_LAB')
        code,memory=self.request('/v1/projects/lab/memory/search',{'query':'repository PR','limit':8})
        self.assertEqual(code,200,memory)
        entry=next(entry for entry in memory['entries'] if entry['mission_id']==final['id'])
        self.assertEqual(entry['status'],'VERIFIED')
        receipt={'id':final['id'],'state':final['state'],'verification':final['result']['verification'],'source_pin':final['source_pin'],'result_sha256':hashlib.sha256(json.dumps(final['result'],sort_keys=True).encode()).hexdigest(),'calls':final['result']['usage']['calls'],'memory_evidence_hash':entry['evidence_hash']}
        (OUT/'lab-e2e-receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
        self.assertEqual(sql("SELECT count(*) FROM hub.audit WHERE job_id='"+job['id']+"' AND event='claimed'"),'1')
    def test_05_approval_expiry_and_stale_revision(self):
        original=self.create();job,nonce=self.approve(original,1)
        self.assertEqual(self.action(original,'cancel',{})[0],409)
        time.sleep(1.1)
        self.assertEqual(self.action(job,'run',{'binding':job['binding'],'nonce':nonce})[0],400)
        self.assertEqual(self.action(job,'cancel',{})[0],200)
    def test_06_cancel_source_drift_and_repeat(self):
        job=self.create()
        # Administrative fault injection: freshness changes, ownership/revision unchanged.
        sql("ALTER TABLE hub.jobs DISABLE TRIGGER job_identity; UPDATE hub.jobs SET source_pin='"+'0'*64+"' WHERE id='"+job['id']+"'; ALTER TABLE hub.jobs ENABLE TRIGGER job_identity")
        self.assertEqual(self.action(job,'approve',{'binding':job['binding'],'nonce':'nonce','ttl_seconds':60,'lab_confirmation':True})[0],409)
        key=uuid.uuid4().hex
        code,cancelled=self.action(job,'cancel',{},key);self.assertEqual(code,200)
        self.assertEqual(cancelled['state'],'CANCELLED')
        self.assertEqual(self.action(job,'cancel',{},key)[1],cancelled)
    def test_07_secret_rejected_before_database_write(self):
        before=sql('SELECT count(*) FROM hub.jobs')
        secret='id_'+'AKIA'+'X'*16
        code,_=self.request('/v1/projects/lab/missions',{'goal':'Review repository '+secret,'profile':'SYNTHETIC_LAB'})
        self.assertEqual(code,400);self.assertEqual(sql('SELECT count(*) FROM hub.jobs'),before)
    def test_08_redis_outage_does_not_lose_work(self):
        compose('stop','redis')
        try:
            job,nonce=self.approve(self.create());self.enqueue(job,nonce)
            compose('--profile','lab','up','-d','worker')
            self.assertEqual(self.await_terminal(job)['state'],'COMPLETED')
        finally:compose('up','-d','--wait','redis')
    def test_09_database_outage_readiness_and_writes_fail_closed(self):
        compose('stop','postgres')
        try:
            self.assertEqual(self.request('/readyz')[0],503)
            self.assertEqual(self.request('/healthz')[0],200)
            self.assertEqual(self.request('/v1/projects/lab/missions',{'goal':'Review repository','profile':'SYNTHETIC_LAB'})[0],503)
        finally:compose('up','-d','--wait','postgres')
    def test_10_crash_after_claim_never_replays(self):
        job,nonce=self.approve(self.create());self.enqueue(job,nonce)
        code='from hub.service import Hub; import os; j=Hub().claim("fault-process"); os._exit(87 if j else 88)'
        compose('run','--rm','--no-deps','-T','api','python','-B','-c',code,allowed=(87,))
        sql("UPDATE hub.jobs SET lease_until=now()-interval '1 second' WHERE id='"+job['id']+"'")
        compose('--profile','lab','up','-d','worker')
        final=self.await_terminal(job);self.assertEqual(final['state'],'RECOVERY_REQUIRED')
        self.assertIsNone(final['result'])
        self.assertEqual(sql("SELECT count(*) FROM hub.audit WHERE job_id='"+job['id']+"' AND event='claimed'"),'1')
    def test_11_cross_actor_and_cancellation_queue(self):
        job,nonce=self.approve(self.create());queued=self.enqueue(job,nonce)
        other=(Path(CONFIG['HUB_AUTH_FILE']).parent/'other-token').read_text()
        self.assertEqual(self.request('/v1/projects/other/missions/'+job['id'],headers={'Authorization':'Bearer '+other})[0],403)
        code,cancelled=self.action(queued,'cancel',{});self.assertEqual(code,200)
        self.assertEqual(cancelled['state'],'CANCELLED')
        compose('--profile','lab','up','-d','worker');time.sleep(.5)
        self.assertEqual(self.get(job)['state'],'CANCELLED')
        self.assertEqual(sql("SELECT count(*) FROM hub.audit WHERE job_id='"+job['id']+"' AND event='claimed'"),'0')
    def test_12_database_role_cannot_modify_audit(self):
        command='from hub.db import connect; d=connect(); d.execute("DELETE FROM hub.audit")'
        result=compose('run','--rm','--no-deps','-T','api','python','-B','-c',command,allowed=(1,))
        self.assertIn(b'permission denied',result.stderr)
    def test_13_expired_queued_approval_denied_by_worker(self):
        job,nonce=self.approve(self.create(),1);self.enqueue(job,nonce)
        time.sleep(1.1);compose('--profile','lab','up','-d','worker')
        final=self.await_terminal(job)
        self.assertEqual(final['state'],'BLOCKED');self.assertEqual(final['error'],'approval_invalid_or_expired')
    def test_14_revoked_actor_before_claim(self):
        job,nonce=self.approve(self.create());self.enqueue(job,nonce)
        auth=Path(CONFIG['HUB_AUTH_FILE']);original=auth.read_text();auth.chmod(0o644)
        try:
            data=json.loads(original);data['principals']=[p for p in data['principals'] if p['actor']!='lab-owner']
            # Deliberately in-place: Compose file secrets are fixed-inode bind mounts.
            auth.write_text(json.dumps(data))
            compose('--profile','lab','up','-d','worker')
            for _ in range(50):
                if sql("SELECT state FROM hub.jobs WHERE id='"+job['id']+"'")=='BLOCKED':break
                time.sleep(.1)
        finally:auth.write_text(original);auth.chmod(0o444)
        final=self.get(job);self.assertEqual(final['state'],'BLOCKED');self.assertEqual(final['error'],'actor_revoked')
    def test_15_refresh_after_api_recreation(self):
        job=self.create()
        compose('restart','api');compose('up','-d','--wait','api')
        current=self.get(job)
        self.assertEqual((current['id'],current['binding'],current['state']),(job['id'],job['binding'],'PLANNED'))
    def test_16_provider_disconnect_and_zero_cost_budget(self):
        code='from hub.policy import provider_call; from a1.contracts import Denied\nfor p in ("openai","anthropic"):\n try: provider_call(p)\n except Denied as e: print(str(e))\n try: provider_call(p,cost_microusd=1)\n except Denied as e: print(str(e))'
        result=compose('run','--rm','--no-deps','-T','api','python','-B','-c',code)
        self.assertEqual(result.stdout.count(b'provider_not_connected_security_hold'),2)
        self.assertEqual(result.stdout.count(b'budget_exceeded'),2)
    def test_17_app_cannot_rewrite_intent(self):
        job=self.create()
        code='from hub.db import connect\nwith connect() as d: d.execute("UPDATE hub.jobs SET goal=%s WHERE id=%s",("Review changed repository","'+job['id']+'"))'
        result=compose('run','--rm','--no-deps','-T','api','python','-B','-c',code,allowed=(1,))
        self.assertIn(b'immutable_job_identity',result.stderr)
    def test_18_cancel_between_claim_and_first_runtime_step(self):
        job,nonce=self.approve(self.create());self.enqueue(job,nonce)
        compose('run','--rm','--no-deps','-T','api','python','-B','-c','from hub.service import Hub; h=Hub(); j=h.claim("cancel-window"); exit(0 if j else 1)')
        current=self.get(job)
        code,requested=self.action(current,'cancel',{});self.assertEqual(code,200)
        self.assertEqual(requested['state'],'CANCELLING')
        execute='from hub.service import Hub; from hub.db import connect\nwith connect() as d: j=d.execute("SELECT * FROM hub.jobs WHERE id=%s",("'+job['id']+'",)).fetchone()\nHub().execute(j)'
        compose('run','--rm','--no-deps','-T','api','python','-B','-c',execute)
        final=self.get(job);self.assertEqual(final['state'],'CANCELLED')
        self.assertEqual(final['result']['usage']['calls'],0)
    def test_19_cancel_recovery_fences_unknown_execution(self):
        job,nonce=self.approve(self.create());self.enqueue(job,nonce)
        compose('run','--rm','--no-deps','-T','api','python','-B','-c','from hub.service import Hub; import os; j=Hub().claim("cancel-recovery-fault"); os._exit(87 if j else 88)',allowed=(87,))
        sql("UPDATE hub.jobs SET lease_until=now()-interval '1 second' WHERE id='"+job['id']+"'")
        compose('--profile','lab','up','-d','worker');current=self.await_terminal(job)
        self.assertEqual(current['state'],'RECOVERY_REQUIRED')
        code,cancelled=self.action(current,'cancel',{});self.assertEqual(code,200)
        self.assertTrue(cancelled['cancel_requested']);self.assertEqual(cancelled['state'],'RECOVERY_REQUIRED')
        self.assertEqual(self.action(cancelled,'run',{'binding':cancelled['binding'],'nonce':'old'})[0],409)
    def test_20_adapter_drift_blocks_approval_but_not_cancel(self):
        job=self.create()
        sql("ALTER TABLE hub.jobs DISABLE TRIGGER job_identity; UPDATE hub.jobs SET adapter_pin='"+'0'*64+"' WHERE id='"+job['id']+"'; ALTER TABLE hub.jobs ENABLE TRIGGER job_identity")
        code,error=self.action(job,'approve',{'binding':job['binding'],'nonce':'nonce','ttl_seconds':60,'lab_confirmation':True})
        self.assertEqual(code,409);self.assertEqual(error['error'],'adapter_source_drift')
        self.assertEqual(self.action(job,'cancel',{})[0],200)
    def test_21_forged_database_result_is_not_verified_evidence(self):
        mid=sql("SELECT id FROM hub.jobs WHERE state='COMPLETED' ORDER BY created_at LIMIT 1")
        self.assertEqual(len(mid),32)
        sql("UPDATE hub.jobs SET result='{\"state\":\"COMPLETED\",\"verification\":\"VERIFIED\"}'::jsonb WHERE id='"+mid+"'")
        try:
            code,data=self.request('/v1/projects/lab/missions/'+mid)
            self.assertEqual(code,409);self.assertEqual(data['error'],'evidence_integrity')
        finally:
            repair='from hub.service import Hub; from hub.db import connect; from psycopg.types.json import Jsonb; s=Hub().executor.snapshot("'+mid+'")\nwith connect() as d:d.execute("UPDATE hub.jobs SET result=%s WHERE id=%s",(Jsonb(s),"'+mid+'"))'
            compose('run','--rm','--no-deps','-T','api','python','-B','-c',repair)
    def test_22_metrics_do_not_leak_other_projects(self):
        code,before=self.request('/metrics');self.assertEqual(code,200)
        other=(Path(CONFIG['HUB_AUTH_FILE']).parent/'other-token').read_text()
        code,result=self.request('/v1/projects/other/missions',{'goal':'Review GitHub repository','profile':'SYNTHETIC_LAB'},headers={'Authorization':'Bearer '+other})
        self.assertEqual(code,200,result)
        code,after=self.request('/metrics');self.assertEqual(code,200)
        self.assertEqual(before,after)

if __name__=='__main__':
    unittest.main(argv=[sys.argv[0]],verbosity=2)
