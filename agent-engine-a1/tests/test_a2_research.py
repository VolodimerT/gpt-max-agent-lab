import base64,hashlib,json,os,subprocess,sys,tempfile,unittest
from pathlib import Path
from a1.github_trusted import TrustedGitHub,Response,CONTRACTS
from a1.research_demo import ContractTransport,HEADS,BASE,run
from a1.contracts import REPO,SourceError,Denied
from a1.runtime import Runtime
from a1.tools import atomic_json
ROOT=Path(__file__).resolve().parents[1]
class ResearchTests(unittest.TestCase):
 def test_end_to_end(self):
  with tempfile.TemporaryDirectory() as t:
   out=Path(t)/'demo';state=run(out)
   self.assertEqual(state['state'],'COMPLETED');self.assertEqual(state['verification']['profile'],'contract_fixture')
   report=json.loads(next((out/'run/reports').glob('*.json')).read_text())['report']
   self.assertEqual(report['live_status'],'LIVE_NOT_CONNECTED');self.assertEqual(report['confirmed_defects'],[])
   self.assertEqual({s['inputs'].get('sha') for s in state['plan']['steps'] if s['operation']=='github.actions.status'},set(HEADS.values()))
   self.assertTrue(any('No workflow runs' in c['text'] for c in report['claims']))
   for claim in report['claims']:
    for key in ('source_url','commit_sha','received_at','completeness','tool_receipt','verification'):self.assertIn(key,claim)
 def test_faults(self):
  for fault in ('403','429','pagination','head','secret'):
   with self.subTest(fault=fault),tempfile.TemporaryDirectory() as t:
    state=run(Path(t)/'demo',fault);self.assertNotEqual(state['state'],'COMPLETED')
 def test_injection(self):
  with tempfile.TemporaryDirectory() as t:
   state=run(Path(t)/'demo','injection');self.assertEqual(state['state'],'COMPLETED')
   self.assertTrue(all(s['operation'] in CONTRACTS or s['operation']=='evidence.write' for s in state['plan']['steps']))
 def test_all_operations(self):
  adapter=TrustedGitHub(ContractTransport(),authorized=True,transport_kind='contract_fixture')
  for op,schema in CONTRACTS.items():
   args={'repository':REPO,**{k:1 if k=='number' else BASE if k=='base' else 'tests/test_sample.py' if k=='path' else HEADS[1] for k in schema}}
   with self.subTest(op=op):self.assertIn('receipt',adapter.call(op,args))
 def test_cancel_revocation(self):
  for mode in ('cancel','revoke'):
   with self.subTest(mode=mode),tempfile.TemporaryDirectory() as t:
    p=Path(t);adapter=TrustedGitHub(ContractTransport(),authorized=True,transport_kind='contract_fixture')
    def hook(event,state):
     if event=='tool_observation':
      if mode=='cancel':(p/'run/cancel.request').write_text('host')
      else:atomic_json(p/'anchors/grants.json',{'permissions':[]})
    r=Runtime(ROOT,p/'run',p/'anchors',github=adapter,hook=hook)
    try:
     r.create('Review GitHub repository '+REPO);state=r.run()
     self.assertEqual(state['state'],'CANCELLED' if mode=='cancel' else 'WAITING_APPROVAL');self.assertEqual(state['usage']['calls'],1)
    finally:r.close()
 def test_crash_new_process(self):
  with tempfile.TemporaryDirectory() as t:
   p=Path(t)
   script='''import os,sys
from pathlib import Path
from a1.runtime import Runtime
from a1.research_demo import ContractTransport
from a1.github_trusted import TrustedGitHub
from a1.contracts import REPO
p=Path(sys.argv[1])
def hook(event,state):
 if event=='tool_observation':os._exit(87)
r=Runtime(Path.cwd(),p/'run',p/'anchors',github=TrustedGitHub(ContractTransport(),authorized=True,transport_kind='contract_fixture'),hook=hook)
r.create('Review GitHub repository '+REPO);r.run()
'''
   process=subprocess.run([sys.executable,'-B','-c',script,t],cwd=ROOT,capture_output=True);self.assertEqual(process.returncode,87,process.stderr)
   r=Runtime(ROOT,p/'run',p/'anchors',github=TrustedGitHub(ContractTransport(),authorized=True,transport_kind='contract_fixture'))
   try:
    state=r.run();self.assertEqual(state['state'],'COMPLETED');self.assertEqual(state['usage']['calls'],16)
   finally:r.close()

 def test_confirmed_syntax_defect(self):
  with tempfile.TemporaryDirectory() as t:
   out=Path(t)/'demo';state=run(out,'syntax');self.assertEqual(state['state'],'COMPLETED')
   report=json.loads(next((out/'run/reports').glob('*.json')).read_text())['report']
   self.assertTrue(report['confirmed_defects']);self.assertTrue(all(c['verification']=='PYTHON_AST_PARSE_FAILED' for c in report['confirmed_defects']))
 def test_resume_transport_downgrade(self):
  with tempfile.TemporaryDirectory() as t:
   p=Path(t);r=Runtime(ROOT,p/'run',p/'anchors',github=TrustedGitHub(ContractTransport(),authorized=True,transport_kind='host_read_only'))
   r.create('Review GitHub repository '+REPO);r.close()
   r=Runtime(ROOT,p/'run',p/'anchors',github=TrustedGitHub(ContractTransport(),authorized=True,transport_kind='contract_fixture'))
   try:
    with self.assertRaises(Denied):r.run()
   finally:r.close()
 def test_receipt_tamper(self):
  from a1.github_trusted import validate_receipt
  args={'repository':REPO};value=TrustedGitHub(ContractTransport(),authorized=True,transport_kind='contract_fixture').call('github.repository.read',args)
  value['data']['full_name']='other/project'
  with self.assertRaises(Denied):validate_receipt('github.repository.read',args,value)
 def test_source_blob_mismatch(self):
  class Bad(ContractTransport):
   def get(self,path,query):
    r=super().get(path,query)
    if 'contents/' in path:r.body['sha']='0'*40
    return r
  with self.assertRaises(SourceError):TrustedGitHub(Bad(),authorized=True).call('github.source.read',{'repository':REPO,'sha':HEADS[1],'path':'tests/test_sample.py'})
 def test_ci_wrong_head(self):
  class Bad(ContractTransport):
   def get(self,path,query):
    r=super().get(path,query)
    if 'actions/runs' in path:r.body['workflow_runs'][0]['head_sha']='0'*40
    return r
  with self.assertRaises(SourceError):TrustedGitHub(Bad(),authorized=True).call('github.actions.status',{'repository':REPO,'sha':HEADS[1]})
 def test_rate_remaining(self):
  class Empty(ContractTransport):
   def get(self,path,query):r=super().get(path,query);return Response(200,{'X-RateLimit-Remaining':'0'},r.body)
  with self.assertRaises(SourceError):TrustedGitHub(Empty(),authorized=True).call('github.repository.read',{'repository':REPO})
 def test_request_budget(self):
  port=ContractTransport();adapter=TrustedGitHub(port,authorized=True);adapter.remaining=0
  with self.assertRaises(SourceError):adapter.call('github.repository.read',{'repository':REPO})
  self.assertEqual(port.calls,[])
 def test_complete_two_pages(self):
  class Pages(ContractTransport):
   def get(self,path,query):
    if path.endswith('/pulls'):
     n=int(query['page']);return Response(200,{'Link':'rel="next"'} if n==1 else {},[{'number':n,'head':{'sha':HEADS[n]},'base':{'sha':BASE},'title':'PR'}])
    return super().get(path,query)
  value=TrustedGitHub(Pages(),authorized=True).call('github.pull_requests.list',{'repository':REPO});self.assertEqual(len(value['data']),2)
 def test_wrong_commit_no_request(self):
  p=ContractTransport()
  with self.assertRaises(Denied):TrustedGitHub(p,authorized=True).call('github.commits.read',{'repository':REPO,'sha':'main'})
  self.assertEqual(p.calls,[])
 def test_source_traversal(self):
  with self.assertRaises(Denied):TrustedGitHub(ContractTransport(),authorized=True).call('github.source.read',{'repository':REPO,'sha':HEADS[1],'path':'../secret'})
