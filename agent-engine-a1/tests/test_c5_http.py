import io,unittest
from a1.github_http import GitHubGET
from a1.contracts import REPO,Denied,SourceError
class HTTPTests(unittest.TestCase):
 def test_wrong_endpoint_and_query_before_network(self):
  h=GitHubGET()
  for path,query in [('/repos/other/repo/',{}),('/repos/'+REPO+'/dispatches',{}),('/repos/'+REPO+'/',{'url':'https://evil'})]:
   with self.assertRaises(Denied):h.get(path,query)
  self.assertEqual(h.remaining,60)
 def test_bounded_read(self):
  class Reply(io.BytesIO):status=200;headers={}
  class Open:
   def open(self,request,timeout):return Reply(b'x'*65537)
  h=GitHubGET();h._opener=Open()
  with self.assertRaises(SourceError):h.get('/repos/'+REPO+'/',{})
 def test_get_only(self):
  class Reply(io.BytesIO):status=200;headers={}
  class Open:
   def open(self,request,timeout):
    if request.method!='GET' or timeout!=5 or request.full_url!='https://api.github.com/repos/'+REPO+'?':raise RuntimeError()
    return Reply(b'{"ok":true}')
  h=GitHubGET('synthetic-host-token');h._opener=Open();self.assertEqual(h.get('/repos/'+REPO+'/',{}).body,{'ok':True})
 def test_redirect_never_followed(self):self.assertIsNone(GitHubGET.NoRedirect().redirect_request(None,None,302,'',{},'https://evil'))
 def test_budget(self):
  h=GitHubGET();h.remaining=0
  with self.assertRaises(SourceError):h.get('/repos/'+REPO+'/',{})

 def test_encoded_traversal(self):
  h=GitHubGET()
  for name in ('../other','%2e%2e/other','%252e%252e/other'):
   with self.assertRaises(Denied):h.get('/repos/'+REPO+'/contents/'+name,{'ref':'a'*40})
  self.assertEqual(h.remaining,60)

 def test_raw_metadata_query_url_dropped_without_false_secret_denial(self):
  from a1.github_trusted import TrustedGitHub,Response
  class Port:
   def get(self,path,query):return Response(200,{}, {'full_name':REPO,'owner':{'avatar_url':'https://avatars.githubusercontent.com/u/1?v=4'}})
  r=TrustedGitHub(Port(),authorized=True).call('github.repository.read',{'repository':REPO});self.assertEqual(r['data'],{'full_name':REPO})
 def test_secret_in_dropped_metadata_still_denied(self):
  from a1.github_trusted import TrustedGitHub,Response
  class Port:
   def get(self,path,query):return Response(200,{}, {'full_name':REPO,'owner':{'description':'id_'+'AKIA'+'X'*16}})
  with self.assertRaises(Denied):TrustedGitHub(Port(),authorized=True).call('github.repository.read',{'repository':REPO})
