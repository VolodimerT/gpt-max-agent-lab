"""A2 host-owned port contracts. Not yet wired to the canonical runtime."""
from dataclasses import dataclass
from typing import Protocol
from .contracts import REPO,Denied,SourceError,ensure_safe,digest,canonical
from .provenance import utc_now
import re

@dataclass(frozen=True)
class Response:
 status:int
 headers:dict
 body:object

class ReadOnlyTransport(Protocol):
 def get(self,path:str,query:dict)->Response: ...

CONTRACTS={
 'github.repository.read':{},'github.branches.list':{},'github.pull_requests.list':{},
 'github.pull_request.read':{'number':int,'sha':str},
 'github.pull_request.files':{'number':int,'sha':str},
 'github.diff.read':{'base':str,'sha':str},'github.commits.read':{'sha':str},
 'github.actions.status':{'sha':str},'github.source.read':{'sha':str,'path':str}}

class TrustedGitHub:
 """Only a trusted host supplies transport. It must bound raw bytes, reject redirects
 and enforce GET before decoding. No credentials or arbitrary URL input accepted.
 """
 def __init__(self,transport,*,authorized=False):
  if authorized is not True:raise Denied('host_authority_required')
  self._transport=transport;self.remaining=60
 def _get(self,path,query):
  if self.remaining<=0:raise SourceError('github_request_budget')
  self.remaining-=1;r=self._transport.get('/repos/'+REPO+'/'+path,query)
  if type(r) is not Response or r.status!=200:raise SourceError('github_http_rejected')
  h={k.lower():v for k,v in r.headers.items()}
  if 'location' in h or h.get('x-ratelimit-remaining')=='0':raise SourceError('github_transport_denied')
  ensure_safe(r.body,'unsafe_output')
  if len(canonical(r.body).encode())>65536:raise SourceError('github_response_limit')
  return r.body,h
 def call(self,operation,args):
  schema=CONTRACTS.get(operation)
  if schema is None:raise Denied('operation_not_registered')
  if type(args) is not dict or set(args)!={'repository',*schema}:raise Denied('input_contract')
  if args['repository']!=REPO:raise Denied('repository_scope')
  ensure_safe(args)
  for k,t in schema.items():
   if type(args[k]) is not t:raise Denied('input_type')
  for k in ('sha','base'):
   if k in args and not re.fullmatch('[a-f0-9]{40}',args[k]):raise Denied('commit_required')
  n=args.get('number');sha=args.get('sha')
  if n is not None and not 1<=n<=1000000:raise Denied('pr_number')
  path={'github.repository.read':'','github.branches.list':'branches','github.pull_requests.list':'pulls','github.pull_request.read':f'pulls/{n}','github.pull_request.files':f'pulls/{n}/files','github.diff.read':f'compare/{args.get("base")}...{sha}','github.commits.read':f'commits/{sha}','github.actions.status':'actions/runs'}.get(operation)
  query={'per_page':'30','page':'1'}
  if operation=='github.source.read':
   # Source decoding/complete file verification is not yet implemented: deny.
   raise Denied('source_reader_not_ready')
  if operation=='github.pull_requests.list':query['state']='open'
  if operation=='github.actions.status':query['head_sha']=sha
  if operation=='github.pull_request.files':raise Denied('head_recheck_not_ready')
  if operation in ('github.diff.read','github.commits.read'):raise Denied('complete_diff_not_ready')
  body,headers=self._get(path,query)
  if 'rel="next"' in headers.get('link',''):raise SourceError('github_pagination_incomplete')
  if operation=='github.pull_request.read' and (type(body) is not dict or body.get('head',{}).get('sha')!=sha):raise SourceError('github_head_changed')
  if operation=='github.actions.status':
   if type(body) is not dict or type(body.get('workflow_runs')) is not list:raise SourceError('github_ci_contract')
   if body.get('total_count')!=len(body['workflow_runs']) or any(x.get('head_sha')!=sha for x in body['workflow_runs']):raise SourceError('github_ci_incomplete')
  value={'operation':operation,'data':body,'source_profile':'live_read_only','uri':'https://api.github.com/repos/'+REPO+'/'+path,'revision':sha or digest(body),'sha256':digest(body),'observed_at':utc_now(),'completeness':'SINGLE_API_PAGE_ONLY','verification':'NOT_VERIFIED','trust':'UNTRUSTED_SOURCE_DATA'}
  ensure_safe(value);value['receipt']=digest({'input':args,'output':value});return value
