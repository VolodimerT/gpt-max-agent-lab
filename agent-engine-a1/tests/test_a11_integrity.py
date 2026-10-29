import copy
import json
import tempfile
import unittest
from pathlib import Path
from a1.contracts import IntegrityError,Denied,Limits,canonical,digest
from a1.runtime import Runtime
from a1.verifier import verify
from a1.planner import Planner
from a1.tools import atomic_json
from a1.artifacts import export

PROJECT=Path(__file__).resolve().parents[1]
GOAL='Analyze GitHub repository PR and CI'

class IntentTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.root=Path(self.tmp.name)
  self.rt=Runtime(PROJECT,self.root/'run',self.root/'anchors')
 def tearDown(self):self.rt.close();self.tmp.cleanup()
 def test_checkpoint_valid_does_not_mean_result_verified(self):
  self.rt.create(GOAL);self.rt.store.check()
  result=verify(self.rt.store,PROJECT)
  self.assertEqual(result['checkpoint_status'],'CHECKPOINT_VALID')
  self.assertEqual(result['result_status'],'RESULT_NOT_VERIFIED')
  self.assertEqual(result['verdict'],'NOT_VERIFIED')
 def test_checkpoint_cli_checks_integrity_without_claiming_result_acceptance(self):
  from a1.__main__ import main
  from contextlib import redirect_stdout
  from io import StringIO
  self.rt.create(GOAL);output=StringIO()
  with redirect_stdout(output):code=main(['checkpoint','--run-dir',str(self.rt.store.root),'--anchors',str(self.rt.store.anchors)])
  value=json.loads(output.getvalue());self.assertEqual(code,0)
  self.assertEqual(value['checkpoint_status'],'CHECKPOINT_VALID');self.assertEqual(value['result_status'],'NOT_EVALUATED')
 def test_blocked_cancelled_and_partial_tasks_never_verify_result(self):
  self.rt.create(GOAL,limits=Limits(calls=1));self.rt.run()
  result=verify(self.rt.store,PROJECT)
  self.assertEqual(result['checkpoint_status'],'CHECKPOINT_VALID')
  self.assertEqual(result['result_status'],'RESULT_NOT_VERIFIED')
  self.rt.cancel();self.assertEqual(verify(self.rt.store,PROJECT)['verdict'],'NOT_VERIFIED')
 def test_host_save_cannot_rebind_goal_or_policy_and_advance_anchor(self):
  self.rt.create(GOAL);anchor=self.rt.store.anchor_path.read_bytes()
  state=self.rt.store.load();state['goal']='Review repository PR #12'
  with self.assertRaisesRegex(IntegrityError,'immutable_intent_changed'):self.rt.store.save(state,'forged_goal')
  self.assertEqual(self.rt.store.anchor_path.read_bytes(),anchor)
 def forge(self,also_replace_mutable_anchor):
  state=self.rt.store.load();state['goal']='Review repository PR #12';state['authority']['goal_hash']=digest(state['goal'])
  plan=Planner().plan(state['goal'],state['authority']).data();state['plan']=plan;state['plan_history']=[copy.deepcopy(plan)]
  self.rt.store.db.execute('UPDATE head SET snapshot=?',(canonical(state),))
  previous='0'*64;rows=self.rt.store.events()
  for row in rows:
   body=json.loads(row['body']);body['authority_hash']=digest(state['authority']);body['previous']=previous
   if row['seq']==len(rows):body['snapshot_hash']=digest(state)
   previous=digest(body);self.rt.store.db.execute('UPDATE events SET body=?,hash=? WHERE seq=?',(canonical(body),previous,row['seq']))
  if also_replace_mutable_anchor:atomic_json(self.rt.store.anchor_path,{'seq':len(rows),'head':previous,'snapshot_hash':digest(state),'authority_hash':digest(state['authority']),'intent_hash':state['intent_hash']})
 def test_db_goal_plan_and_local_hash_recomputation_is_rejected(self):
  self.rt.create(GOAL);self.forge(False)
  self.assertEqual(verify(self.rt.store,PROJECT)['verdict'],'NOT_VERIFIED')
 def test_immutable_intent_survives_replacement_of_mutable_latest_anchor(self):
  self.rt.create(GOAL);self.forge(True)
  self.assertEqual(verify(self.rt.store,PROJECT)['reason'],'immutable_intent_changed')
 def test_changed_plan_cannot_dispatch_even_with_host_save(self):
  state=self.rt.create(GOAL);state['plan']['steps'][0]['operation']='tasks.get';state['revision']+=1
  self.rt.store.save(state,'untrusted_plan_change')
  with self.assertRaisesRegex(IntegrityError,'plan_binding_changed'):self.rt.run()
  self.assertEqual(state['usage']['calls'],0)
 def test_missing_intent_does_not_get_recreated_on_resume(self):
  self.rt.create(GOAL);(self.rt.store.anchors/'intent.json').unlink()
  with self.assertRaisesRegex(IntegrityError,'external_intent_missing'):self.rt.run()
 def test_extra_report_file_never_gets_exported(self):
  self.rt.create(GOAL);self.rt.run()
  (self.rt.store.root/'reports/extra.json').write_text(json.dumps({'credential':'AKIA'+'X'*16}))
  target=self.root/'export'
  with self.assertRaises(Denied):export(self.rt,target)
  self.assertFalse(target.exists())
 def test_receipts_are_bound_to_goal_policy_plan_and_source_pins(self):
  self.rt.create(GOAL);state=self.rt.run()
  self.assertEqual(state['verification']['result_status'],'RESULT_VERIFIED')
  for step in state['plan']['steps']:
   if step['status']!='done':continue
   binding=step['observation']['output']['binding']
   self.assertEqual(binding['intent_hash'],state['intent_hash'])
   self.assertEqual(binding['goal_hash'],digest(state['goal']))
   self.assertEqual(binding['policy_hash'],digest(state['authority']))
   self.assertEqual(binding['source_pins_hash'],digest(state['authority']['source_pins']))
   self.assertTrue(binding['plan_hash']);self.assertEqual(binding['call_id'],step['call_id'])
 def test_identical_goal_and_task_id_have_distinct_execution_identities(self):
  self.rt.create(GOAL);first=self.rt.run()
  other=Runtime(PROJECT,self.root/'other-run',self.root/'other-anchors')
  try:
   other.create(GOAL);second=other.run()
   self.assertNotEqual(first['intent_hash'],second['intent_hash'])
   self.assertNotEqual(first['plan']['steps'][0]['call_id'],second['plan']['steps'][0]['call_id'])
  finally:other.close()
