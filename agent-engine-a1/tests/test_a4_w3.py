import base64,json,tempfile,unittest
from pathlib import Path
from urllib.parse import quote
from a1.contracts import ensure_safe,Denied,SourceError,REPO
from a1.tools import atomic_json
from a1.github_trusted import TrustedGitHub,Response
from a1.research_demo import ContractTransport,BASE,HEADS
class W3Tests(unittest.TestCase):
 def test_wrapped_credentials(self):
  for prefix in ('id_','identifier','-','/','prefix_'):
   for suffix in ('','_suffix','abc','-'):
    for kind in ('AKIA','ASIA'):
     with self.subTest(prefix=prefix,suffix=suffix,kind=kind),self.assertRaises(Denied):ensure_safe(prefix+kind+'X'*16+suffix)
 def test_encoded_credentials(self):
  value='id_'+'AKIA'+'X'*16
  for x in (base64.b64encode(value.encode()).decode(),quote(value,safe='').replace('A','%41'),'id_'+'AK IA'+'X'*16):
   with self.subTest(encoded=True),self.assertRaises(Denied):ensure_safe(x)
 def test_no_persistent_json(self):
  with tempfile.TemporaryDirectory() as t:
   p=Path(t)/'receipt.json'
   with self.assertRaises(Denied):atomic_json(p,{'receipt':{'text':'id_'+'AKIA'+'X'*16}})
   self.assertFalse(p.exists())
 def test_safe_hashes(self):ensure_safe({'sha256':'a'*64,'id':'abc_id_safe'})
 def test_limits_not_secret(self):
  with self.assertRaisesRegex(Denied,'payload_limit'):ensure_safe('a'*131073)
 def compare(self,head=HEADS[1],base=BASE,missing=False):
  class Port:
   def get(self,path,query):return Response(200,{}, {'base_commit':{'sha':base},'files':[],**({} if missing else {'head_commit':{'sha':head}})})
  return TrustedGitHub(Port(),authorized=True,transport_kind='contract_fixture').call('github.diff.read',{'repository':REPO,'sha':HEADS[1],'base':BASE})
 def test_compare_correct(self):self.assertEqual(self.compare()['revision'],HEADS[1])
 def test_compare_wrong(self):
  with self.assertRaises(SourceError):self.compare(head='f'*40)
 def test_compare_missing(self):
  with self.assertRaises(SourceError):self.compare(missing=True)
 def test_compare_base(self):
  with self.assertRaises(SourceError):self.compare(base='f'*40)
 def test_goal_before_sqlite_or_anchor_persistence(self):
  from a1.runtime import Runtime
  root=Path(__file__).resolve().parents[1];secret='id_'+'AKIA'+'X'*16
  with tempfile.TemporaryDirectory() as t:
   r=Runtime(root,Path(t)/'run',Path(t)/'anchors')
   try:
    with self.assertRaises(Denied):r.create('Review GitHub repository '+REPO+' '+secret)
    self.assertIsNone(r.store.load())
   finally:r.close()
   self.assertTrue(all(secret.encode() not in f.read_bytes() for f in Path(t).rglob('*') if f.is_file()))
 def test_tool_sqlite_report_and_export_no_secret(self):
  from a1.runtime import Runtime
  from a1.artifacts import export
  secret='id_'+'ASIA'+'X'*16
  class Bad(ContractTransport):
   def get(self,path,query):
    response=super().get(path,query)
    if path.endswith('/'):response.body['description']=secret
    return response
  with tempfile.TemporaryDirectory() as t:
   r=Runtime(Path(__file__).resolve().parents[1],Path(t)/'run',Path(t)/'anchors',github=TrustedGitHub(Bad(),authorized=True,transport_kind='contract_fixture'))
   try:
    r.create('Review GitHub repository '+REPO);state=r.run();self.assertEqual(state['state'],'BLOCKED');export(r,Path(t)/'export')
   finally:r.close()
   self.assertTrue(all(secret.encode() not in f.read_bytes() for f in Path(t).rglob('*') if f.is_file()))
