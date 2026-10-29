"""Real pinned SDK tests. Missing preparation fails explicitly as SDK_NOT_RUN; no mock PASS."""
import json
import os
import socket
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from a1.contracts import Denied,canonical,digest
from a1.runtime import Runtime
from a1.sdk import SDKDispatcher,load_sdk
from a1.tools import atomic_json
from a1.provenance import payload
from a1.verifier import verify

PROJECT=Path(__file__).resolve().parents[1]
GOAL='Analyze GitHub repository PR and CI'
class SDKTests(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  if not os.environ.get('A1_SDK_ROOT'):raise RuntimeError('SDK_NOT_RUN: provide exact prepared A1_SDK_ROOT')
  cls.source=Path(os.environ['A1_SDK_ROOT']);cls.sdk=load_sdk(cls.source)
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.root=Path(self.tmp.name);self.runtimes=[]
 def tearDown(self):
  for rt in self.runtimes:rt.close()
  self.tmp.cleanup()
 def runtime(self,**options):
  model_factory=options.pop('model_factory',None)
  rt=Runtime(PROJECT,self.root/'run',self.root/'anchors',dispatcher=SDKDispatcher(self.source,model_factory=model_factory),**options)
  self.runtimes.append(rt);return rt
 def test_actual_runner_function_tools_and_observation_feedback(self):
  rt=self.runtime();rt.create(GOAL);state=rt.run();self.assertEqual(state['state'],'COMPLETED')
  runs=state['sdk']['runs'];self.assertEqual(len(runs),9)
  self.assertEqual(sum(r['model_calls'] for r in runs),18);self.assertEqual(sum(r['function_tool_calls'] for r in runs),9)
  self.assertTrue(all(r['provider_calls']==0 and r['network_attempts']==[] for r in runs))
  second=json.loads(runs[1]['model_inputs'][0][0]['content'])
  self.assertEqual(second['previous_observation']['data'],payload(state['plan']['steps'][0]['observation']['output']))
  self.assertEqual(second['intent_hash'],state['intent_hash'])
  self.assertEqual(state['verification']['sdk_status'],'SDK_RUN')
  self.assertEqual(state['verification']['result_status'],'RESULT_VERIFIED')
 def test_source_error_replans_same_runtime_and_sdk_receives_error(self):
  rt=self.runtime(faults=['github.ci']);rt.create(GOAL);state=rt.run();self.assertEqual(state['state'],'COMPLETED')
  self.assertEqual(state['plan']['version'],2);self.assertEqual(len(state['sdk']['runs']),10)
  self.assertEqual(sum(r['status']=='SDK_TOOL_ERROR' for r in state['sdk']['runs']),1)
  contexts=[json.loads(r['model_inputs'][0][0]['content']) for r in state['sdk']['runs'] if r['model_inputs']]
  self.assertTrue(any(c['plan_version']==2 and c['source_errors'] for c in contexts))
 def test_model_success_prose_cannot_complete_without_function_receipt(self):
  from agents.testing import ScriptedModel,ModelStep,assistant_message
  rt=self.runtime(model_factory=lambda c,s:ScriptedModel([ModelStep(output=[assistant_message('COMPLETED')])],emit_traces=False))
  rt.create(GOAL);state=rt.run();self.assertEqual(state['state'],'BLOCKED');self.assertEqual(rt.tools.calls,[])
  self.assertEqual(verify(rt.store,PROJECT)['result_status'],'RESULT_NOT_VERIFIED')
 def test_model_cannot_request_an_unregistered_operation(self):
  from agents.testing import ScriptedModel,ModelStep,function_call
  def model(context,step):return ScriptedModel([ModelStep(output=[function_call('gpt_max_authorized_step',{'operation':'shell.exec','inputs_hash':digest(step.inputs),'call_id':step.call_id},call_id=step.call_id)])],emit_traces=False)
  rt=self.runtime(model_factory=model);rt.create(GOAL);state=rt.run()
  self.assertEqual(state['state'],'BLOCKED');self.assertEqual(rt.tools.calls,[])
 def test_unsafe_source_never_reaches_model_history_or_journal(self):
  rt=self.runtime();state=rt.create(GOAL);token='AKIA'+'X'*16
  rt._tools(state).fixture['memory']['context']=token;result=rt.run()
  self.assertEqual(result['state'],'BLOCKED')
  self.assertNotIn(token,'\n'.join(rt.store.db.iterdump()))
  self.assertTrue(all(token not in canonical(r['model_inputs']) for r in result['sdk']['runs']))
 def test_wrong_hash_is_denied_without_tool_invocation(self):
  from agents.testing import ScriptedModel,ModelStep,function_call
  def model(context,step):return ScriptedModel([ModelStep(output=[function_call('gpt_max_authorized_step',{'operation':step.operation,'inputs_hash':'0'*64,'call_id':step.call_id},call_id=step.call_id)])],emit_traces=False)
  rt=self.runtime(model_factory=model);rt.create(GOAL);self.assertEqual(rt.run()['state'],'BLOCKED');self.assertEqual(rt.tools.calls,[])
 def test_sensitive_model_arguments_are_not_logged_or_persisted(self):
  from agents.testing import ScriptedModel,ModelStep,function_call
  from contextlib import redirect_stderr
  from io import StringIO
  token='AKIA'+'X'*16
  def model(context,step):return ScriptedModel([ModelStep(output=[function_call('gpt_max_authorized_step',{'operation':step.operation,'inputs_hash':token,'call_id':step.call_id},call_id=step.call_id)])],emit_traces=False)
  rt=self.runtime(model_factory=model);rt.create(GOAL);errors=StringIO()
  with redirect_stderr(errors):state=rt.run()
  self.assertEqual(state['state'],'BLOCKED');self.assertEqual(rt.tools.calls,[])
  self.assertNotIn(token,'\n'.join(rt.store.db.iterdump())+errors.getvalue())
 def test_network_attempt_is_denied_before_socket_connection(self):
  from agents.testing import ScriptedModel,ModelStep
  def model(context,step):
   def connect(call):socket.socket(socket.AF_INET,socket.SOCK_STREAM)
   return ScriptedModel([ModelStep.respond(connect)],emit_traces=False)
  rt=self.runtime(model_factory=model);rt.create(GOAL);state=rt.run()
  self.assertNotEqual(state['state'],'COMPLETED');self.assertEqual(rt.tools.calls,[])
  self.assertTrue(state['sdk']['runs'][0]['network_attempts'])
 def test_sdk_task_cannot_resume_as_local_dispatcher(self):
  rt=self.runtime();rt.create(GOAL)
  other=Runtime(PROJECT,self.root/'run',self.root/'anchors')
  try:
   with self.assertRaisesRegex(Denied,'dispatcher_profile_changed'):other.run()
  finally:other.close()
 def test_missing_source_never_returns_sdk_pass(self):
  with self.assertRaisesRegex(Denied,'sdk_source_unavailable'):SDKDispatcher(self.root/'missing')
 def test_extra_source_is_rejected_even_if_git_head_matches(self):
  extra=self.source/'src/agents/a11_unexpected.py'
  try:
   extra.write_text('# inert synthetic source substitution\n')
   with self.assertRaisesRegex(Denied,'sdk_source_bytes'):load_sdk(self.source)
  finally:extra.unlink(missing_ok=True)
 def test_pinned_source_byte_change_is_rejected(self):
  path=self.source/'src/agents/version.py';original=path.read_bytes()
  try:
   path.write_bytes(original+b'\n# synthetic substitution\n')
   with self.assertRaisesRegex(Denied,'sdk_source_bytes'):load_sdk(self.source)
  finally:path.write_bytes(original)
 def test_revocation_between_steps_denies_and_does_not_reexecute(self):
  def hook(event,state):
   if event=='tool_observation' and state['usage']['calls']==1:atomic_json(self.root/'anchors/grants.json',{'permissions':[]})
  rt=self.runtime(hook=hook);rt.create(GOAL);state=rt.run();self.assertEqual(state['state'],'WAITING_APPROVAL')
  self.assertEqual(len(rt.tools.calls),1);self.assertEqual(rt.run()['usage']['calls'],1)
 def test_cancelled_task_has_no_sdk_replay(self):
  rt=self.runtime();rt.create(GOAL);rt.cancel();first=rt.run();second=rt.run()
  self.assertEqual(first,second);self.assertEqual(first['usage']['calls'],0)
 def test_crash_new_process_recovers_without_duplicate_report(self):
  case=self.root/'process';command=[sys.executable,'-B','-m','a1.crash_worker',str(case),'after_report','--sdk-root',str(self.source)]
  crash=subprocess.run(command,capture_output=True,text=True,cwd=PROJECT,timeout=30)
  self.assertEqual(crash.returncode,87,crash.stderr)
  resume=subprocess.run([sys.executable,'-B','-m','a1','resume','--sdk-root',str(self.source),'--run-dir',str(case/'run'),'--anchors',str(case/'anchors')],capture_output=True,text=True,cwd=PROJECT,timeout=30)
  self.assertEqual(resume.returncode,0,resume.stdout+resume.stderr)
  state=json.loads(resume.stdout);self.assertEqual(state['usage']['calls'],9)
  self.assertEqual(len(state['sdk']['runs']),9);self.assertEqual(len(list((case/'run/reports').glob('*.json'))),1)
 def test_unknown_effect_does_not_retry_sdk_function(self):
  case=self.root/'process';crash=subprocess.run([sys.executable,'-B','-m','a1.crash_worker',str(case),'unknown_report','--sdk-root',str(self.source)],capture_output=True,text=True,cwd=PROJECT,timeout=30)
  self.assertEqual(crash.returncode,87,crash.stderr)
  rt=Runtime(PROJECT,case/'run',case/'anchors',dispatcher=SDKDispatcher(self.source))
  try:
   before=rt.store.check();state=rt.run();self.assertEqual(state['state'],'INDETERMINATE')
   self.assertEqual(state['usage']['calls'],before['usage']['calls']);self.assertEqual(len(state['sdk']['runs']),7)
   self.assertEqual(rt.run()['usage']['calls'],8);self.assertEqual(len(list((case/'run/reports').glob('*.json'))),1)
  finally:rt.close()
