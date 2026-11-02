import tempfile,unittest
from pathlib import Path
from control import Control,Refused,HEAD
class Tests(unittest.TestCase):
 def setUp(self):self.temp=tempfile.TemporaryDirectory();self.now=1000;self.c=Control(Path(self.temp.name)/'state.sqlite',clock=lambda:self.now);self.m=self.c.call('agent.plan',{'project_id':'lab-project','goal':'Review GitHub repository VolodimerT/gpt-max-agent-lab','idempotency_key':'plan-key-123'})
 def tearDown(self):self.c.db.close();self.temp.cleanup()
 def args(self,key='request-123',**extra):return {'project_id':'lab-project','mission_id':self.m['id'],'revision':self.m['revision'],'head':HEAD,'plan_hash':self.m['plan_hash'],'idempotency_key':key,**extra}
 def approve(self):self.m=self.c.call('agent.request_approval',self.args(confirmed=True));return self.m
 def test_canonical_plan(self):self.assertEqual(self.m['plan']['steps'][0]['operation'],'github.repository.read')
 def test_explicit(self):
  with self.assertRaises(Refused):self.c.call('agent.request_approval',self.args(confirmed=False))
 def test_run_off(self):
  self.approve();m=self.c.call('agent.run',self.args('run-key-123',nonce=self.m['approval']['nonce']));self.assertEqual(m['state'],'BLOCKED');self.assertEqual(m['usage']['calls'],0)
 def test_double_run(self):
  self.approve();args=self.args('run-key-123',nonce=self.m['approval']['nonce']);a=self.c.call('agent.run',args);b=self.c.call('agent.run',args);self.assertEqual(a,b)
 def test_expiry(self):
  self.approve();self.now+=61
  with self.assertRaises(Refused):self.c.call('agent.run',self.args('run-key-123',nonce=self.m['approval']['nonce']))
 def test_wrong_approval(self):
  self.approve()
  with self.assertRaises(Refused):self.c.call('agent.run',self.args('run-key-123',nonce='bad'))
 def test_cancel_revokes(self):
  self.approve();self.m=self.c.call('agent.cancel',self.args('cancel-key'))
  self.assertIsNone(self.m['approval']);self.assertEqual(self.m['state'],'CANCELLED')
  with self.assertRaises(Refused):self.c.call('agent.run',self.args('run-key-123',nonce='bad'))
 def test_head(self):
  with self.assertRaises(Refused):self.c.call('agent.request_approval',self.args(head='0'*40,confirmed=True))
 def test_revision(self):
  with self.assertRaises(Refused):self.c.call('agent.request_approval',self.args(revision=0,confirmed=True))
 def test_project_acl(self):
  with self.assertRaises(Refused):self.c.call('agent.status',self.args(project_id='foreign'))
 def test_actor_acl(self):
  with self.assertRaises(Refused):self.c.call('agent.status',self.args(),actor='other-owner')
 def test_csrf(self):
  with self.assertRaises(Refused):self.c.call('agent.cancel',self.args(),csrf_valid=False)
 def test_restart(self):
  path=Path(self.temp.name)/'state.sqlite';self.c.db.close();self.c=Control(path);self.assertEqual(self.c.call('agent.status',self.args())['id'],self.m['id'])
 def test_idempotency_conflict(self):
  with self.assertRaises(Refused):self.c.call('agent.plan',{'project_id':'lab-project','goal':'Different goal','idempotency_key':'plan-key-123'})
 def test_no_result(self):self.assertIsNone(self.c.call('agent.results',self.args())['report'])
 def test_no_approval(self):
  with self.assertRaises(Refused):self.c.call('agent.run',self.args())

 def test_client_flag_cannot_enable_executor(self):
  self.approve();m=self.c.call('agent.run',self.args('run-key-123',nonce=self.m['approval']['nonce'],executor=True))
  self.assertEqual(m['executor'],'NOT_CONNECTED');self.assertEqual(m['state'],'BLOCKED')

 def test_invalid_body(self):
  with self.assertRaises(Refused):self.c.call('agent.plan',[])
 def test_boolean_revision(self):
  with self.assertRaises(Refused):self.c.call('agent.request_approval',self.args(revision=True,confirmed=True))

 def test_replayed_run_after_cancel_is_not_stale_snapshot(self):
  self.approve();args=self.args('run-key-123',nonce=self.m['approval']['nonce']);self.c.call('agent.run',args)
  self.c.call('agent.cancel',self.args('cancel-key'))
  with self.assertRaisesRegex(Refused,'stale_idempotent_response'):self.c.call('agent.run',args)
 def test_engine_drift_invalidates_confirmation(self):
  from unittest.mock import patch
  self.approve()
  with patch('control.engine_pin',return_value='changed'):
   with self.assertRaisesRegex(Refused,'engine_source_drift'):self.c.call('agent.run',self.args('run-key-123',nonce=self.m['approval']['nonce']))
 def test_wrapped_credential_goal_admission(self):
  from a1.contracts import Denied
  with self.assertRaises(Denied):self.c.call('agent.plan',{'project_id':'lab-project','goal':'Review GitHub repository '+ 'id_'+'AKIA'+'X'*16,'idempotency_key':'unsafe-plan-key'})
  self.assertEqual(self.c.db.execute('SELECT count(*) FROM missions').fetchone()[0],1)
 def test_w4_cancel_after_drift_expiry_restart_and_replay(self):
  from unittest.mock import patch
  self.approve();self.now+=61;path=Path(self.temp.name)/'state.sqlite';self.c.db.close();self.c=Control(path,clock=lambda:self.now)
  args=self.args('cancel-drift-key')
  with patch('control.engine_pin',return_value='changed'):
   self.m=self.c.call('agent.cancel',args);self.assertEqual(self.m['state'],'CANCELLED');self.assertIsNone(self.m['approval'])
   self.assertEqual(self.c.call('agent.cancel',args),self.m)
   with self.assertRaises(Refused):self.c.call('agent.run',self.args('run-drift-key',nonce='bad'))
 def test_w4_cancel_exception_retains_guards(self):
  from unittest.mock import patch
  with patch('control.engine_pin',return_value='changed'):
   for extra in ({'revision':0},{'head':'wrong'},{'plan_hash':'wrong'},{'project_id':'foreign'}):
    with self.subTest(extra=extra),self.assertRaises(Refused):self.c.call('agent.cancel',self.args('cancel-key',**extra))
   with self.assertRaises(Refused):self.c.call('agent.cancel',self.args('cancel-key'),csrf_valid=False)
   with self.assertRaises(Refused):self.c.call('agent.cancel',self.args('cancel-key'),actor='other')
   with self.assertRaisesRegex(Refused,'engine_source_drift'):self.c.call('agent.request_approval',self.args('approval-key',confirmed=True))
   self.assertEqual(self.c.call('agent.cancel',self.args('cancel-key'))['state'],'CANCELLED')
