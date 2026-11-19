"""Durable control/queue projection around the existing canonical Runtime."""
import os
import time
import uuid
from pathlib import Path
from psycopg.types.json import Jsonb
from a1.contracts import Denied, digest, engine_pin, ensure_safe, error_code
from lab_executor import LabExecutor
from .db import connect, audit
from .policy import admit_goal, bounded_id, binding, fresh, principal_enabled, adapter_pin

TERMINAL={'COMPLETED','CANCELLED','QUARANTINED','BLOCKED','RECOVERY_REQUIRED'}

def view(job):
    out={k:job[k] for k in ('id','project','actor','state','revision','plan','binding','source_pin','adapter_pin','cancel_requested','result','error')}
    out.update(profile='SYNTHETIC_LAB',cost_microusd=0,protected_execution_ready=False,progress=job.get('progress'))
    ensure_safe(out)
    return out

def owned(db,project,actor,mid):
    bounded_id(mid)
    job=db.execute('SELECT * FROM hub.jobs WHERE id=%s FOR UPDATE',(mid,)).fetchone()
    if not job or job['project']!=project or job['actor']!=actor: raise Denied('mission_forbidden')
    return job

def active_claim(db,job):
    current = db.execute("""SELECT * FROM hub.jobs WHERE id=%s AND worker_id=%s
        AND state IN ('RUNNING','CANCELLING')
        FOR UPDATE""", (job['id'],job['worker_id'])).fetchone()
    if current is None or current['lease_until'] is None:
        return None
    # A lease can expire while SELECT FOR UPDATE waits on an unchanged row.
    db_time = db.execute('SELECT clock_timestamp() AS current_time').fetchone()['current_time']
    return current if current['lease_until'] > db_time else None

def database_time(db):
    # Authority clocks must follow the same database as nonce/approval storage,
    # after row locks, not a potentially skewed API/worker host or txn start.
    return db.execute('SELECT clock_timestamp() AS current_time').fetchone()['current_time']

def expire_reservations(db, *, principal=None):
    """Fence expired planning attempts and audit the transition atomically."""
    scope = '' if principal is None else 'AND project=%s AND actor=%s'
    args = () if principal is None else principal
    db.execute(f"""WITH stale AS (
        SELECT id FROM hub.jobs
        WHERE state='RESERVED' AND NOT claimed
          AND updated_at < clock_timestamp()-interval '2 minutes' {scope}
        ORDER BY updated_at,id LIMIT 20 FOR UPDATE SKIP LOCKED
    ), fenced AS (
        UPDATE hub.jobs AS job SET state='QUARANTINED',error='plan_interrupted',
            revision=job.revision+1,updated_at=clock_timestamp()
        FROM stale WHERE job.id=stale.id RETURNING job.id,job.revision
    )
    INSERT INTO hub.audit(job_id,event,revision)
        SELECT id,'plan_interrupted',revision FROM fenced""", args)


class Hub:
    def __init__(self): self.executor=LabExecutor(os.environ['STATE_ROOT'])

    def _verify_result(self, mission):
        if mission['state'] != 'COMPLETED':
            return
        actual = self.executor.snapshot(mission['id'])
        if actual.get('state') != 'COMPLETED' or actual.get('verification') != 'VERIFIED' or digest(actual) != digest(mission['result']):
            raise Denied('evidence_integrity')

    def get(self,project,actor,mid):
        with connect() as db:
            job=owned(db,project,actor,mid)
            self._verify_result(job)
            return view(job)

    def search_memory(self, project, actor, data):
        if type(data) is not dict or set(data) != {'query', 'limit'}:
            raise Denied('contract_fields')
        query, limit = data['query'], data['limit']
        if type(query) is not str or not query.strip() or len(query) > 256:
            raise Denied('memory_query_limit')
        if type(limit) is not int or not 1 <= limit <= 8:
            raise Denied('memory_result_limit')
        ensure_safe(query)
        with connect() as db:
            jobs = db.execute("""SELECT id,goal,state,source_pin,adapter_pin,result,updated_at
                FROM hub.jobs WHERE project=%s AND actor=%s
                AND to_tsvector('simple',goal) @@ plainto_tsquery('simple',%s)
                ORDER BY updated_at DESC,id LIMIT %s""", (project, actor, query, limit)).fetchall()

        current_engine, current_adapter = engine_pin(), adapter_pin()
        entries = []
        for job in jobs:
            state = job['state']
            entry = {'mission_id': job['id'], 'goal': job['goal'], 'state': state,
                     'updated_at': job['updated_at'].isoformat(), 'profile': 'SYNTHETIC_LAB',
                     'kind': 'EVIDENCE' if state == 'COMPLETED' else 'TASK', 'status': 'UNVERIFIED'}
            if state in {'QUARANTINED', 'RECOVERY_REQUIRED', 'BLOCKED'}:
                entry.update(kind='FAILURE', status='BLOCKED')
            elif (job['source_pin'], job['adapter_pin']) != (current_engine, current_adapter):
                entry['status'] = 'STALE'
            elif state == 'COMPLETED':
                try:
                    self._verify_result(job)
                except Denied:
                    entry['status'] = 'CONFLICT'
                else:
                    entry.update(status='VERIFIED', evidence_hash=digest(job['result']))
            entries.append(entry)
        ensure_safe(entries)
        return {'entries': entries}

    def create(self,project,actor,idem,data):
        goal=admit_goal(data); bounded_id(idem)
        request_hash=digest(data)
        with connect() as db:
            # Locks duplicate creators across API replicas before checking existing ID.
            db.execute('SELECT pg_advisory_xact_lock(%s)',(int(digest([project,actor,idem])[:15],16),))
            old=db.execute('SELECT * FROM hub.jobs WHERE project=%s AND actor=%s AND idem=%s FOR UPDATE',(project,actor,idem)).fetchone()
            if old:
                if old['request_hash']!=request_hash: raise Denied('idempotency_conflict')
                self._verify_result(old)
                return view(old)
            # Different idempotency keys must share the same admission capacity.
            # Keep count + RESERVED insert in this principal/project transaction.
            db.execute('SELECT pg_advisory_xact_lock(%s)',(int(digest(['pending_capacity',project,actor])[:15],16),))
            expire_reservations(db, principal=(project, actor))
            pending=db.execute("SELECT count(*) AS n FROM hub.jobs WHERE project=%s AND actor=%s AND state IN ('RESERVED','PLANNED','QUEUED','RUNNING','CANCELLING')",(project,actor)).fetchone()['n']
            if pending>=20: raise Denied('pending_job_limit')
            mid=uuid.uuid4().hex
            db.execute("INSERT INTO hub.jobs(id,project,actor,idem,request_hash,goal,source_pin,adapter_pin,state) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,'RESERVED')",(mid,project,actor,idem,request_hash,goal,engine_pin(),adapter_pin()))
        # RESERVED is committed first. An interrupted create is never retried with a new identity.
        # DB/filesystem are not a distributed transaction: unresolved intent is quarantined.
        try:
            state=self.executor.create(mid,goal)
            ensure_safe(state)
            with connect() as db:
                job=owned(db,project,actor,mid)
                # A concurrent cancellation or recovery fence owns the terminal state.
                if job['state'] != 'RESERVED':
                    return view(job)
                job.update(plan=state['plan'],state=state['state'])
                job['binding']=binding(job)
                db.execute('UPDATE hub.jobs SET plan=%s,binding=%s,state=%s,error=%s,revision=revision+1,updated_at=now() WHERE id=%s',
                           (Jsonb(job['plan']),job['binding'],job['state'],state['reason'],mid))
                job=owned(db,project,actor,mid);audit(db,job,'planned')
                return view(job)
        except Exception:
            with connect() as db:
                job=owned(db,project,actor,mid)
                if job['state'] != 'RESERVED':
                    return view(job)
                db.execute("UPDATE hub.jobs SET state='QUARANTINED',error='plan_interrupted',revision=revision+1 WHERE id=%s",(mid,))
            raise Denied('plan_interrupted') from None

    def action(self,project,actor,mid,action,idem,data):
        bounded_id(idem)
        ensure_safe(data)
        expected={'approve':{'revision','binding','nonce','ttl_seconds','lab_confirmation'},'run':{'revision','binding','nonce'},'cancel':{'revision'}}
        if action not in expected or type(data) is not dict or set(data)!=expected[action]:raise Denied('contract_fields')
        if type(data['revision']) is not int:raise Denied('invalid_revision')
        req_hash=digest([mid,action,data])
        with connect() as db:
            # Action receipts share an idempotency scope across missions.
            # Take that lock before the mission row so contenders see the committed receipt.
            db.execute('SELECT pg_advisory_xact_lock(%s)',
                       (int(digest(['mission_action',project,actor,idem])[:15],16),))
            job=owned(db,project,actor,mid)
            previous=db.execute('SELECT * FROM hub.requests WHERE project=%s AND actor=%s AND idem=%s',(project,actor,idem)).fetchone()
            if previous:
                if previous['request_hash']!=req_hash:raise Denied('idempotency_conflict')
                self._verify_result(previous['response'])
                return previous['response']
            if job['revision']!=data['revision']:raise Denied('revision_conflict')
            self._verify_result(job)
            if action in {'approve','run'}:
                fresh(job)
                if data['binding']!=job['binding']:raise Denied('plan_binding_changed')
                bounded_id(data['nonce'])
            if action=='approve':
                if job['state']!='PLANNED' or job['cancel_requested']:raise Denied('approval_state')
                if data['lab_confirmation'] is not True:raise Denied('explicit_lab_confirmation_required')
                ttl=data['ttl_seconds']
                if type(ttl) is not int or not 1<=ttl<=300:raise Denied('expiry_limit')
                db.execute('UPDATE hub.jobs SET nonce=%s,approval_until=clock_timestamp()+(%s * interval \'1 second\') WHERE id=%s',(data['nonce'],ttl,mid))
            elif action=='run':
                if job['state']!='PLANNED' or job['cancel_requested'] or job['claimed']:raise Denied('run_state')
                if job['nonce']!=data['nonce'] or not job['approval_until'] or job['approval_until']<=database_time(db):raise Denied('approval_invalid_or_expired')
                db.execute("UPDATE hub.jobs SET state='QUEUED' WHERE id=%s",(mid,))
            else:
                # No source freshness or approval-expiry check for cancellation.
                # ACL, ownership, revision and durable idempotency still apply.
                if job['state']!='COMPLETED':
                    db.execute("UPDATE hub.jobs SET cancel_requested=true,approval_until=NULL,nonce=NULL,state=CASE WHEN state IN ('RUNNING','CANCELLING') THEN 'CANCELLING' WHEN state IN ('RECOVERY_REQUIRED','QUARANTINED') THEN state ELSE 'CANCELLED' END WHERE id=%s",(mid,))
            db.execute('UPDATE hub.jobs SET revision=revision+1,updated_at=now() WHERE id=%s',(mid,))
            job=owned(db,project,actor,mid);audit(db,job,action)
            response=view(job)
            db.execute('INSERT INTO hub.requests VALUES (%s,%s,%s,%s,%s,%s)',(project,actor,idem,req_hash,mid,Jsonb(response)))
        if action=='cancel':
            try:self.executor.cancel(mid)
            except Exception:pass # Durable flag remains; never claim canonical acknowledgement.
        if action=='run':
            from .wakeup import notify
            notify() # Optional hint only. Failure cannot lose or dequeue work.
        return response

    def claim(self,worker):
        with connect() as db:
            expire_reservations(db)
            # Lost workers are quarantined, never automatically requeued/replayed.
            db.execute("UPDATE hub.jobs SET state='RECOVERY_REQUIRED',error='writer_lease_expired',revision=revision+1 WHERE state IN ('RUNNING','CANCELLING') AND lease_until<clock_timestamp()")
            job=db.execute("SELECT * FROM hub.jobs WHERE state='QUEUED' ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1").fetchone()
            if not job:return None
            try:
                fresh(job)
                if not principal_enabled(os.environ['AUTH_FILE'],job['actor'],job['project']):raise Denied('actor_revoked')
                if job['cancel_requested'] or job['claimed'] or not job['approval_until'] or job['approval_until']<=database_time(db):raise Denied('approval_invalid_or_expired')
            except Denied as error:
                db.execute("UPDATE hub.jobs SET state='BLOCKED',error=%s,revision=revision+1 WHERE id=%s",(str(error),job['id']))
                return None
            db.execute("UPDATE hub.jobs SET state='RUNNING',claimed=true,worker_id=%s,lease_until=clock_timestamp()+interval '30 seconds',revision=revision+1 WHERE id=%s",(worker,job['id']))
            job=owned(db,job['project'],job['actor'],job['id']);audit(db,job,'claimed')
            return job

    def execute(self,job):
        mid=job['id']
        with connect() as db:
            if not active_claim(db,job):
                return

        def hook(event,state):
            ensure_safe(state)
            progress = None
            if event != 'effect_before_checkpoint':
                steps = state['plan']['steps']
                progress = {
                    'checkpoint_revision': state['revision'],
                    'plan_version': state['plan']['version'],
                    'current_step': state['inflight']['step_id'] if state['inflight'] else None,
                    'completed_steps': sum(step['status'] == 'done' for step in steps),
                    'total_steps': len(steps),
                }
            with connect() as db:
                current=active_claim(db,job)
                if not current:raise Denied('worker_fenced')
                # Revocation is polled at every canonical journal boundary.
                if current['cancel_requested'] or not principal_enabled(os.environ['AUTH_FILE'],job['actor'],job['project']):
                    from a1.tools import atomic_json
                    atomic_json(self.executor.root/mid/'run/cancel.request',{'origin':'H1_LAB_CANCEL'})
                db.execute("UPDATE hub.jobs SET lease_until=clock_timestamp()+interval '30 seconds',progress=COALESCE(%s,progress) WHERE id=%s",
                           (Jsonb(progress) if progress is not None else None,mid))
        runtime=self.executor.runtime(mid,hook)
        try:
            with runtime.store.lock():
                intent=runtime.store.check()
                if intent['state'] not in {'PLANNED','CANCELLED'} or digest(intent['goal'])!=digest(job['goal']) or digest(intent['plan'])!=digest(job['plan']) or intent['authority']['engine_source_pin']!=job['source_pin']:
                    raise Denied('canonical_intent_mismatch')
            if intent['state']!='CANCELLED':runtime.run()
        except Exception as error:
            with connect() as db:
                if active_claim(db,job):
                    db.execute("UPDATE hub.jobs SET state='QUARANTINED',error=%s,revision=revision+1 WHERE id=%s",(error_code(error),mid))
            return
        finally:runtime.close()
        snapshot=self.executor.snapshot(mid)
        ensure_safe(snapshot)
        terminal=snapshot['state']
        if terminal not in {'COMPLETED','CANCELLED','BLOCKED'}:terminal='QUARANTINED'
        with connect() as db:
            # A late/expired worker cannot clear a recovery fence.
            if not active_claim(db,job):return
            db.execute('UPDATE hub.jobs SET state=%s,result=%s,revision=revision+1,updated_at=now() WHERE id=%s',(terminal,Jsonb(snapshot),mid))
            current=owned(db,job['project'],job['actor'],mid);audit(db,current,'canonical_result')
