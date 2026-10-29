"""Transport contract tests only; these are not live GitHub requests."""
import json
import unittest
from a1.contracts import Denied, SourceError, REPO
from a1.tools import GitHubReadOnly

class Response:
    def __init__(self,data,headers=None):self.data=data;self.headers=headers or {}
    def __enter__(self):return self
    def __exit__(self,*args):pass
    def read(self,limit):return self.data[:limit]

class Transport:
    def __init__(self,responses):self.responses=iter(responses);self.requests=[]
    def open(self,request,timeout):self.requests.append((request,timeout));return next(self.responses)

class AdapterTests(unittest.TestCase):
    def adapter(self,responses):
        adapter=GitHubReadOnly(REPO,'synthetic_test_only',confirmed_read_only=True);transport=Transport(responses);adapter.opener=transport;return adapter,transport
    def test_get_fixed_repo_host_and_bounded_timeout(self):
        adapter,transport=self.adapter([Response(b'[]')]);self.assertEqual(adapter.get('pulls'),[])
        request,timeout=transport.requests[0]
        self.assertEqual(request.method,'GET');self.assertTrue(request.full_url.startswith('https://api.github.com/repos/'+REPO+'/pulls?'))
        self.assertEqual(timeout,5)
    def test_truncated_response_not_accepted(self):
        adapter,_=self.adapter([Response(b'x'*65537)])
        with self.assertRaises(SourceError):adapter.get('pulls')
    def test_incomplete_pagination_not_accepted(self):
        adapter,transport=self.adapter([Response(b'[]',{'Link':'<https://api.github.com/next>; rel="next"'}) for _ in range(3)])
        with self.assertRaises(SourceError):adapter.get('branches')
        self.assertEqual(len(transport.requests),3)
    def test_arbitrary_endpoints_denied(self):
        adapter,_=self.adapter([])
        for path in ('../../users','actions/workflows/1/dispatches','https://evil.example/','pulls/1/merge','issues'):
            with self.subTest(path=path),self.assertRaises(Denied):adapter.get(path)
    def test_redirects_never_forward_authorization(self):
        self.assertIsNone(GitHubReadOnly.NoRedirect().redirect_request(None,None,302,'',{},'https://evil.example'))
    def test_normalization_drops_body_and_credentials(self):
        value={'number':11,'title':'review','state':'open','draft':True,'head':{'sha':'a'*40},'html_url':'https://github.com/'+REPO+'/pull/11','body':'untrusted body','token':'synthetic'}
        adapter,_=self.adapter([Response(json.dumps([value]).encode())]);result=adapter.read('prs')
        self.assertNotIn('body',result['items'][0]);self.assertNotIn('token',result['items'][0]);self.assertEqual(result['profile'],'live_read_only')
