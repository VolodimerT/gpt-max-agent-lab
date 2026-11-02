"""Host-owned HTTPS GET only. Credentials supplied by host, never discovered."""
import json,ssl,threading,urllib.request,urllib.parse,urllib.error
from .contracts import REPO,Denied,SourceError
from .github_trusted import Response
class GitHubGET:
 class NoRedirect(urllib.request.HTTPRedirectHandler):
  def redirect_request(self,*a,**k):return None
 def __init__(self,credential=None,*,budget=60):
  if type(budget) is not int or not 1<=budget<=60:raise Denied('http_budget')
  self._credential=credential;self.remaining=budget;self._budget_lock=threading.Lock()
  self._opener=urllib.request.build_opener(self.NoRedirect(),urllib.request.HTTPSHandler(context=ssl.create_default_context()))
 def get(self,path,query):
  import re
  prefix='/repos/'+REPO+'/'
  if not path.startswith(prefix):raise Denied('http_repository')
  tail=path[len(prefix):]
  decoded=urllib.parse.unquote(tail)
  if any(x in ('.','..') for x in decoded.split('/')) or '%25' in tail.lower() or '\\' in decoded or any(ord(c)<32 for c in decoded):raise Denied('http_path')
  if not re.fullmatch(r'(?:|branches|pulls|pulls/[1-9][0-9]*(?:/files)?|actions/runs|commits/[a-f0-9]{40}|compare/[a-f0-9]{40}\.\.\.[a-f0-9]{40}|contents/[A-Za-z0-9_./%~-]+)',tail):raise Denied('http_endpoint')
  if type(query) is not dict or set(query)-{'page','per_page','state','head_sha','ref'}:raise Denied('http_query')
  for k,v in query.items():
   if type(v) is not str or not (re.fullmatch('[a-f0-9]{40}',v) if k in ('head_sha','ref') else v in ('open',) if k=='state' else v in ('1','2','3') if k=='page' else v=='30'):raise Denied('http_query')
  with self._budget_lock:
   if self.remaining<=0:raise SourceError('http_request_budget')
   self.remaining-=1
  headers={'Accept':'application/vnd.github+json','User-Agent':'GPT-MAX-Isolated-GET','X-GitHub-Api-Version':'2022-11-28'}
  if self._credential:headers['Authorization']='Bearer '+self._credential
  request=urllib.request.Request('https://api.github.com'+(path[:-1] if tail=='' else path)+'?'+urllib.parse.urlencode(query),headers=headers,method='GET')
  try:
   with self._opener.open(request,timeout=5) as response:
    raw=response.read(65537)
    if len(raw)>65536:raise SourceError('http_response_limit')
    return Response(response.status,dict(response.headers.items()),json.loads(raw))
  except urllib.error.HTTPError as error:return Response(error.code,{},None)
  except (OSError,ValueError):raise SourceError('http_unavailable') from None
