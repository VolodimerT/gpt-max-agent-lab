"""Explicit empty-target restore fence. Never reset anchors or spent identities."""
from .db import connect

def invalidate_after_restore():
    with connect() as db:
        db.execute("""UPDATE hub.jobs SET
          approval_until=NULL, nonce=NULL, revision=revision+1,
          error=CASE WHEN state IN ('RUNNING','CANCELLING') THEN 'restore_uncertain_execution'
                     WHEN state='QUEUED' THEN 'restore_approval_invalidated'
                     WHEN state='RESERVED' THEN 'restore_incomplete_plan' ELSE error END,
          state=CASE WHEN state IN ('RUNNING','CANCELLING') THEN 'RECOVERY_REQUIRED'
                     WHEN state='QUEUED' THEN 'BLOCKED'
                     WHEN state='RESERVED' THEN 'QUARANTINED' ELSE state END""")
        db.execute("INSERT INTO hub.audit(job_id,event,revision) SELECT id,'restore_authority_invalidated',revision FROM hub.jobs")

if __name__=='__main__':invalidate_after_restore()
