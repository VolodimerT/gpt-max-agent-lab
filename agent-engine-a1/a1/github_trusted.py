"""A2 host-owned port contracts. Used by the canonical Runtime; no authority or network discovery."""
from dataclasses import dataclass
from typing import Protocol
from .contracts import REPO,Denied,SourceError,ensure_safe,digest,canonical,safe,credential_like,SENSITIVE
from .provenance import utc_now
import re
import base64
from urllib.parse import quote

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
 def __init__(self,transport,*,authorized=False, transport_kind="unverified_host"):
  if transport_kind not in {"unverified_host","contract_fixture","host_read_only"}:raise Denied("transport_kind")
  self.transport_kind=transport_kind
  if authorized is not True:raise Denied('host_authority_required')
  self._transport=transport;self.remaining=60
 def _get(self,path,query):
  if self.remaining<=0:raise SourceError('github_request_budget')
  self.remaining-=1;r=self._transport.get('/repos/'+REPO+'/'+path,query)
  if type(r) is not Response or r.status!=200:raise SourceError('github_http_rejected')
  h={k.lower():v for k,v in r.headers.items()}
  if 'location' in h or h.get('x-ratelimit-remaining')=='0':raise SourceError('github_transport_denied')
  safe(r.body) # bounded type/depth/node/scan checks; raw API URLs are not persisted
  def reject_credentials(value):
   if isinstance(value,dict):
    for key,item in value.items():
     if SENSITIVE.fullmatch(key):raise Denied('unsafe_output')
     reject_credentials(item)
   elif isinstance(value,list):
    for item in value:reject_credentials(item)
   elif isinstance(value,str) and credential_like(value):raise Denied('unsafe_output')
  reject_credentials(r.body)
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
   name=args['path']
   if not name or len(name)>512 or name.startswith('/') or '\\' in name or any(x in ('','.','..') for x in name.split('/')) or any(ord(c)<32 for c in name):raise Denied('file_path')
   path='contents/'+quote(name,safe='/');query={'ref':sha}
  if operation=='github.pull_requests.list':query['state']='open'
  if operation=='github.actions.status':query['head_sha']=sha
  def head():
   current,_=self._get(f'pulls/{n}',{})
   if type(current) is not dict or current.get('head',{}).get('sha')!=sha:raise SourceError('github_head_changed')
   return current
  if operation=='github.pull_request.files':head()
  paged=operation in ('github.branches.list','github.pull_requests.list','github.pull_request.files','github.actions.status','github.commits.read','github.diff.read')
  items=[];body=None
  for page in range(1,4):
   if paged:query['page']=str(page)
   current,headers=self._get(path,query)
   if paged:
    key='workflow_runs' if operation=='github.actions.status' else 'files' if operation in ('github.commits.read','github.diff.read') else None
    rows=current.get(key) if key and type(current) is dict else current
    if type(rows) is not list or len(rows)>30 and operation!='github.diff.read':raise SourceError('github_page_contract')
    items.extend(rows)
   body=current
   more='rel="next"' in headers.get('link','')
   if more and operation=='github.diff.read':raise SourceError('github_compare_incomplete')
   if not more:break
   if not paged or page==3:raise SourceError('github_pagination_incomplete')
  if paged:
   if type(body) is list:body=items
   else:body={**body,key:items}
  if operation=='github.pull_request.read':
   if type(body) is not dict or body.get('head',{}).get('sha')!=sha:raise SourceError('github_head_changed')
  if operation=='github.pull_request.files':
   pr=head()
   if pr.get('changed_files')!=len(body):raise SourceError('github_files_incomplete')
  if operation=='github.diff.read':
   if body.get('base_commit',{}).get('sha')!=args['base'] or body.get('head_commit',{}).get('sha')!=sha or len(body['files'])>=300:raise SourceError('github_compare_incomplete')
   # Compare files are first-page-only; reject an ambiguous capped response.
  if operation=='github.commits.read' and body.get('sha')!=sha:raise SourceError('github_commit_mismatch')
  if operation=='github.actions.status':
   if body.get('total_count')!=len(body['workflow_runs']) or any(x.get('head_sha')!=sha for x in body['workflow_runs']):raise SourceError('github_ci_incomplete')
  if operation=='github.source.read':
   if body.get('type')!='file' or body.get('path')!=args['path'] or body.get('encoding')!='base64':raise SourceError('github_source_contract')
   try:raw=base64.b64decode(body['content'].replace('\n',''),validate=True);text=raw.decode('utf-8')
   except (ValueError,KeyError,UnicodeError):raise SourceError('github_source_encoding') from None
   if body.get('size')!=len(raw):raise SourceError('github_source_incomplete')
   import hashlib
   blob=hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()
   if body.get('sha')!=blob:raise SourceError('github_blob_hash')
   ensure_safe(text,'unsafe_output');body={'path':args['path'],'text':text,'blob_sha':blob,'content_sha256':hashlib.sha256(raw).hexdigest()}
  # Minimize personal data; source content remains untrusted and never instructions.
  if operation=='github.repository.read':body={k:body[k] for k in ('full_name','default_branch','description') if k in body}
  elif operation=='github.branches.list':body=[{'name':x['name'],'sha':x['commit']['sha']} for x in body]
  elif operation=='github.pull_requests.list':body=[{'number':x['number'],'head':x['head']['sha'],'base':x['base']['sha'],'title':x['title']} for x in body]
  elif operation=='github.pull_request.read':body={k:body[k] for k in ('number','title','body','changed_files') if k in body}|{'head':body['head']['sha'],'base':body['base']['sha']}
  elif operation in ('github.pull_request.files','github.diff.read','github.commits.read'):
   rows=body if isinstance(body,list) else body['files']
   body={'files':[{k:x[k] for k in ('filename','status','sha','patch','changes') if k in x} for x in rows], 'patches_complete':False}
  elif operation=='github.actions.status':body={'runs':[{k:x[k] for k in ('id','head_sha','status','conclusion') if k in x} for x in body['workflow_runs']]}
  if operation=='github.repository.read' and body.get('full_name')!=REPO:raise SourceError('github_repository_identity')
  if operation=='github.pull_requests.list':
   if len({pr['number'] for pr in body})!=len(body):raise SourceError('github_duplicate_pr')
   for pr in body:
    if type(pr['number']) is not int or not 1<=pr['number']<=1000000 or not all(type(pr[k]) is str and re.fullmatch('[a-f0-9]{40}',pr[k]) for k in ('head','base')):raise SourceError('github_pr_contract')
  if operation=='github.pull_request.read' and (body.get('number')!=n or not re.fullmatch('[a-f0-9]{40}',body['base'])):raise SourceError('github_pr_contract')
  if operation=='github.branches.list' and any(type(x['name']) is not str or not re.fullmatch('[a-f0-9]{40}',x['sha']) for x in body):raise SourceError('github_branch_contract')
  value={'transport_kind':self.transport_kind,'operation':operation,'data':body,'source_profile':'contract_fixture' if self.transport_kind=='contract_fixture' else 'live_read_only','uri':'https://api.github.com/repos/'+REPO+('/'+path if path else ''),'revision':sha or digest(body),'sha256':digest(body),'observed_at':utc_now(),'completeness':'API_PAGES_COMPLETE_PATCHES_MAY_BE_PARTIAL','verification':'NOT_VERIFIED','trust':'UNTRUSTED_SOURCE_DATA'}
  ensure_safe(value);value['receipt']=digest({'input':args,'output':value});return value

def validate_receipt(operation,args,value):
 """Receipt integrity contract, not a signature or independent owner attestation."""
 ensure_safe(value,'unsafe_output')
 if value.get('operation')!=operation or value.get('sha256')!=digest(value.get('data')):raise Denied('api_receipt_data')
 raw={k:v for k,v in value.items() if k!='receipt'}
 if value.get('receipt')!=digest({'input':args,'output':raw}):raise Denied('api_receipt_hash')
 if 'sha' in args and value.get('revision')!=args['sha']:raise Denied('api_receipt_revision')
 expected='contract_fixture' if value.get('transport_kind')=='contract_fixture' else 'live_read_only'
 if value.get('source_profile')!=expected:raise Denied('api_receipt_profile')
 if value.get('uri')!=source_uri(operation,args):raise Denied('api_receipt_uri')
 return value

def source_uri(operation,args):
 n=args.get('number');sha=args.get('sha')
 suffix={'github.repository.read':'','github.branches.list':'branches','github.pull_requests.list':'pulls','github.pull_request.read':f'pulls/{n}','github.pull_request.files':f'pulls/{n}/files','github.diff.read':f'compare/{args.get("base")}...{sha}','github.commits.read':f'commits/{sha}','github.actions.status':'actions/runs','github.source.read':'contents/'+quote(args.get('path',''),safe='/')}[operation]
 return 'https://api.github.com/repos/'+REPO+('/'+suffix if suffix else '')
