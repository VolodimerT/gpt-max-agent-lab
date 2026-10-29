"""Synthetic credentials only. No provider/SDK/account interaction."""
import base64
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from a1.contracts import Denied,SourceError,canonical,safe
from a1.runtime import Runtime
from a1.tools import atomic_json

PROJECT=Path(__file__).resolve().parents[1]
GOAL='Analyze GitHub repository PR and CI'
TOKENS={
 'aws':'AKIA'+'X'*16,'sts':'ASIA'+'Z'*16,'slack':'xoxb-'+'X'*30,
 'google':'AIza'+'Y'*35,'jwt':'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJzeW50aGV0aWMifQ.'+'A'*30,
 'pem':'-----BEGIN PRIVATE KEY-----\nsynthetic test only\n-----END PRIVATE KEY-----',
 'github':'ghp_'+'Z'*32,'openai':'sk-proj-'+'X'*32,'generic':'api_key='+'X'*25,
}
class SecurityTests(unittest.TestCase):
 def test_known_formats_are_redacted_and_goals_denied(self):
  with tempfile.TemporaryDirectory() as tmp:
   for name,token in TOKENS.items():
    with self.subTest(name=name):
     self.assertNotIn(token,canonical(safe({'text':token})))
     rt=Runtime(PROJECT,Path(tmp)/name,Path(tmp)/('anchors-'+name))
     try:
      with self.assertRaises(Denied):rt.create(GOAL+' '+token)
      self.assertIsNone(rt.store.load())
     finally:rt.close()
 def test_encoded_and_split_tokens_are_not_forwarded(self):
  token=TOKENS['aws'];b64=base64.b64encode(token.encode()).decode()
  for value in [b64,''.join('%'+format(ord(c),'02x') for c in b64),' '.join(token),base64.b64encode(b64.encode()).decode()]:
   self.assertNotEqual(safe(value),value)
 def test_unsafe_reports_and_receipts_are_rejected_before_file_creation(self):
  with tempfile.TemporaryDirectory() as tmp:
   path=Path(tmp)/'report.json'
   for token in TOKENS.values():
    with self.assertRaises(Denied):atomic_json(path,{'receipt':{'text':token}})
    self.assertFalse(path.exists())
 def test_unsafe_observation_never_enters_journal_or_report(self):
  with tempfile.TemporaryDirectory() as tmp:
   rt=Runtime(PROJECT,Path(tmp)/'run',Path(tmp)/'anchors')
   try:
    state=rt.create(GOAL);rt._tools(state).fixture['memory']['context']=TOKENS['aws']
    result=rt.run();self.assertEqual(result['state'],'BLOCKED')
    self.assertNotIn(TOKENS['aws'],'\n'.join(rt.store.db.iterdump()))
    self.assertFalse((rt.store.root/'reports').exists())
   finally:rt.close()
 def test_exception_bodies_are_never_journalled(self):
  with tempfile.TemporaryDirectory() as tmp:
   rt=Runtime(PROJECT,Path(tmp)/'run',Path(tmp)/'anchors')
   try:
    tools=rt._tools(rt.create(GOAL))
    with patch.object(tools,'invoke',side_effect=SourceError(TOKENS['aws'])):result=rt.run()
    self.assertEqual(result['reason'],'tool_error_redacted')
    self.assertNotIn(TOKENS['aws'],'\n'.join(rt.store.db.iterdump()))
   finally:rt.close()
 def test_large_and_cyclic_inputs_fail_with_fixed_codes(self):
  for value in ['public '*30000,{'nested':['x']*25000}]:
   with self.assertRaises(Denied):safe(value)
  value=[];value.append(value)
  with self.assertRaises(Denied):safe(value)
 def test_sensitive_task_id_never_enters_external_intent(self):
  with tempfile.TemporaryDirectory() as tmp:
   rt=Runtime(PROJECT,Path(tmp)/'run',Path(tmp)/'anchors')
   try:
    with self.assertRaises(Denied):rt.create(GOAL,task_id=TOKENS['aws'])
    self.assertFalse((rt.store.anchors/'intent.json').exists())
   finally:rt.close()
 def test_cli_parse_error_does_not_echo_sensitive_arguments(self):
  from a1.__main__ import main
  from contextlib import redirect_stdout,redirect_stderr
  from io import StringIO
  stdout,stderr=StringIO(),StringIO()
  with redirect_stdout(stdout),redirect_stderr(stderr):code=main([TOKENS['aws']])
  self.assertEqual(code,4);self.assertNotIn(TOKENS['aws'],stdout.getvalue()+stderr.getvalue())
