import tempfile,time,unittest
from pathlib import Path
from control import Control,HEAD
from lab_executor import LabExecutor
class LabTests(unittest.TestCase):
 def test_full_cycle_restart_and_no_duplicate(self):
  with tempfile.TemporaryDirectory() as t:
   root=Path(t);lab=LabExecutor(root/'lab');c=Control(root/'db',lab_executor=lab)
   m=c.call('agent.plan',{'project_id':'lab-project','goal':'Review GitHub repository VolodimerT/gpt-max-agent-lab','idempotency_key':'plan-c5-key'})
   def args(m,key):return {'project_id':'lab-project','mission_id':m['id'],'revision':m['revision'],'head':HEAD,'plan_hash':m['plan_hash'],'idempotency_key':key}
   m=c.call('agent.request_approval',{**args(m,'approve-key'),'confirmed':True});request={**args(m,'run-key-c5'),'nonce':m['approval']['nonce']}
   started=c.call('agent.run',request);self.assertEqual(started['state'],'RUNNING');self.assertEqual(c.call('agent.run',request)['worker_pid'],started['worker_pid'])
   c.db.close();c=Control(root/'db',lab_executor=lab)
   for _ in range(100):
    result=c.call('agent.status',{'project_id':'lab-project','mission_id':m['id']})
    if result['state'] in ('COMPLETED','QUARANTINED','FAILED'):break
    time.sleep(.05)
   self.assertEqual(result['state'],'COMPLETED',result);self.assertEqual(result['verification'],'VERIFIED');self.assertTrue(result['report']);self.assertTrue(result['evidence']);c.db.close()
 def test_cancel_during_execution(self):
  with tempfile.TemporaryDirectory() as t:
   lab=LabExecutor(Path(t)/'lab');state=lab.create('a'*32,'Review GitHub repository VolodimerT/gpt-max-agent-lab');lab.start('a'*32)
   for _ in range(60):
    active=lab.snapshot('a'*32)
    if active.get('usage',{}).get('calls',0)>0:break
    time.sleep(.02)
   self.assertEqual(active['state'],'RUNNING');lab.cancel('a'*32)
   for _ in range(60):
    result=lab.snapshot('a'*32)
    if result['state']=='CANCELLED':break
    time.sleep(.05)
   self.assertEqual(result['state'],'CANCELLED')
 def test_explicit_resume_after_process_crash(self):
  import subprocess,sys
  from unittest.mock import patch
  with tempfile.TemporaryDirectory() as t:
   root=Path(t);lab=LabExecutor(root/'lab');c=Control(root/'db',lab_executor=lab)
   m=c.call('agent.plan',{'project_id':'lab-project','goal':'Review GitHub repository VolodimerT/gpt-max-agent-lab','idempotency_key':'plan-crash-key'})
   def args(m,key):return {'project_id':'lab-project','mission_id':m['id'],'revision':m['revision'],'head':HEAD,'plan_hash':m['plan_hash'],'idempotency_key':key}
   m=c.call('agent.request_approval',{**args(m,'approve-crash'),'confirmed':True});children=[]
   def start(mid):
    code="import os,sys;from pathlib import Path;from lab_executor import LabExecutor;lab=LabExecutor(sys.argv[1]);r=lab.runtime(sys.argv[2],lambda event,state:os._exit(87) if event=='tool_observation' else None);r.run()"
    child=subprocess.Popen([sys.executable,'-B','-c',code,str(lab.root),mid],cwd=Path(__file__).parent);children.append(child);return child.pid
   with patch.object(lab,'start',side_effect=start):c.call('agent.run',{**args(m,'run-crash-key'),'nonce':m['approval']['nonce']})
   self.assertEqual(children[0].wait(timeout=10),87)
   state=c.call('agent.status',{'project_id':'lab-project','mission_id':m['id']});self.assertEqual(state['state'],'RECOVERY_REQUIRED')
   m=c.call('agent.request_approval',{**args(m,'approve-resume'),'confirmed':True});c.call('agent.run',{**args(m,'run-resume-key'),'nonce':m['approval']['nonce']})
   for _ in range(100):
    state=c.call('agent.status',{'project_id':'lab-project','mission_id':m['id']})
    if state['state']=='COMPLETED':break
    time.sleep(.05)
   self.assertEqual(state['state'],'COMPLETED');self.assertEqual(state['usage']['calls'],16);c.db.close()

 def test_stopped_lab_can_cancel_without_source_freshness(self):
  from unittest.mock import patch
  with tempfile.TemporaryDirectory() as t:
   lab=LabExecutor(Path(t)/'lab');lab.create('b'*32,'Review GitHub repository VolodimerT/gpt-max-agent-lab')
   with patch('a1.runtime.engine_pin',return_value='changed'):lab.cancel('b'*32)
   self.assertEqual(lab.snapshot('b'*32)['state'],'CANCELLED')
 def test_missing_worker_requires_explicit_reapproval(self):
  from unittest.mock import patch
  with tempfile.TemporaryDirectory() as t:
   lab=LabExecutor(Path(t)/'lab');c=Control(Path(t)/'db',lab_executor=lab)
   m=c.call('agent.plan',{'project_id':'lab-project','goal':'Review GitHub repository VolodimerT/gpt-max-agent-lab','idempotency_key':'plan-missing'})
   def args(m,key):return {'project_id':'lab-project','mission_id':m['id'],'revision':m['revision'],'head':HEAD,'plan_hash':m['plan_hash'],'idempotency_key':key}
   m=c.call('agent.request_approval',{**args(m,'approve-missing'),'confirmed':True})
   with patch.object(lab,'start',return_value=99999999) as start:
    c.call('agent.run',{**args(m,'run-missing'),'nonce':m['approval']['nonce']})
    self.assertEqual(c.call('agent.status',{'project_id':'lab-project','mission_id':m['id']})['state'],'RECOVERY_REQUIRED')
    self.assertEqual(start.call_count,1)
    m=c.call('agent.request_approval',{**args(m,'approve-recovery'),'confirmed':True});c.call('agent.run',{**args(m,'run-recovery'),'nonce':m['approval']['nonce']});self.assertEqual(start.call_count,2)
   c.db.close()
 def test_default_mission_cannot_be_promoted_by_host_profile_switch(self):
  from unittest.mock import patch
  from control import Refused
  with tempfile.TemporaryDirectory() as t:
   path=Path(t)/'db';c=Control(path);m=c.call('agent.plan',{'project_id':'lab-project','goal':'Review GitHub repository VolodimerT/gpt-max-agent-lab','idempotency_key':'plan-switch'})
   args={'project_id':'lab-project','mission_id':m['id'],'revision':m['revision'],'head':HEAD,'plan_hash':m['plan_hash'],'idempotency_key':'approve-switch','confirmed':True};m=c.call('agent.request_approval',args);c.db.close();lab=LabExecutor(Path(t)/'lab');c=Control(path,lab_executor=lab)
   with patch.object(lab,'start',return_value=99999999) as start:
    with self.assertRaises(Refused):c.call('agent.run',{**args,'revision':m['revision'],'idempotency_key':'run-switch','nonce':m['approval']['nonce']})
    start.assert_not_called()
   c.db.close()
 def test_default_mission_cancel_after_host_enables_lab(self):
  with tempfile.TemporaryDirectory() as t:
   path=Path(t)/'db';c=Control(path);m=c.call('agent.plan',{'project_id':'lab-project','goal':'Review GitHub repository VolodimerT/gpt-max-agent-lab','idempotency_key':'plan-switch'});c.db.close();c=Control(path,lab_executor=LabExecutor(Path(t)/'lab'))
   m=c.call('agent.cancel',{'project_id':'lab-project','mission_id':m['id'],'revision':m['revision'],'head':HEAD,'plan_hash':m['plan_hash'],'idempotency_key':'cancel-switch'});self.assertEqual(m['state'],'CANCELLED');c.db.close()
 def test_monitor_can_cancel_after_dispatch_disabled(self):
  from unittest.mock import patch
  with tempfile.TemporaryDirectory() as t:
   path=Path(t)/'db';lab=LabExecutor(Path(t)/'lab');c=Control(path,lab_executor=lab)
   m=c.call('agent.plan',{'project_id':'lab-project','goal':'Review GitHub repository VolodimerT/gpt-max-agent-lab','idempotency_key':'plan-monitor'})
   args={'project_id':'lab-project','mission_id':m['id'],'revision':m['revision'],'head':HEAD,'plan_hash':m['plan_hash'],'idempotency_key':'approve-monitor','confirmed':True};m=c.call('agent.request_approval',args);c.db.close()
   c=Control(path,lab_monitor=lab)
   with patch.object(lab,'start') as start:
    result=c.call('agent.run',{**args,'revision':m['revision'],'idempotency_key':'run-monitor','nonce':m['approval']['nonce']});self.assertEqual(result['state'],'BLOCKED');start.assert_not_called()
   c.call('agent.cancel',{**args,'revision':m['revision'],'idempotency_key':'cancel-monitor'})
   self.assertEqual(lab.snapshot(m['id'])['state'],'CANCELLED');c.db.close()
 def test_cancel_does_not_claim_stopped_for_uncertain_effect(self):
  from unittest.mock import patch
  with tempfile.TemporaryDirectory() as t:
   lab=LabExecutor(Path(t)/'lab');c=Control(Path(t)/'db',lab_executor=lab);m=c.call('agent.plan',{'project_id':'lab-project','goal':'Review GitHub repository VolodimerT/gpt-max-agent-lab','idempotency_key':'plan-uncertain'})
   with patch.object(lab,'cancel'),patch.object(lab,'snapshot',return_value={'state':'INDETERMINATE','reason':'unknown_effect_no_auto_retry'}):
    r=c.call('agent.cancel',{'project_id':'lab-project','mission_id':m['id'],'revision':m['revision'],'head':HEAD,'plan_hash':m['plan_hash'],'idempotency_key':'cancel-uncertain'})
   self.assertEqual(r['state'],'INDETERMINATE');self.assertIsNone(r['approval']);c.db.close()
 def test_cancel_revocation_persists_when_anchor_untrusted(self):
  from unittest.mock import patch
  from a1.contracts import IntegrityError
  with tempfile.TemporaryDirectory() as t:
   lab=LabExecutor(Path(t)/'lab');c=Control(Path(t)/'db',lab_executor=lab);m=c.call('agent.plan',{'project_id':'lab-project','goal':'Review GitHub repository VolodimerT/gpt-max-agent-lab','idempotency_key':'plan-quarantine'})
   with patch.object(lab,'cancel',side_effect=IntegrityError('external_anchor_mismatch')):
    r=c.call('agent.cancel',{'project_id':'lab-project','mission_id':m['id'],'revision':m['revision'],'head':HEAD,'plan_hash':m['plan_hash'],'idempotency_key':'cancel-quarantine'})
   self.assertEqual(r['state'],'QUARANTINED');self.assertIsNone(r['approval']);self.assertEqual(r['revision'],2);c.db.close()
