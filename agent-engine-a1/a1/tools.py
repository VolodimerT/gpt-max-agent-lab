"""Host-owned typed allowlist. Tools cannot add tools or acquire permissions."""
from __future__ import annotations
import json
import os
import re
import sqlite3
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Callable
from .contracts import BASE, REPO, Denied, SourceError, canonical, digest, safe, sha

@dataclass(frozen=True)
class ToolSpec:
    operation: str
    permission: str
    inputs: dict[str, type]
    output_fields: frozenset[str]
    effect: str = 'read'
    cost_microusd: int = 0

    def validate_input(self, args):
        if type(args) is not dict or set(args)!=set(self.inputs): raise Denied('input_contract')
        if any(type(args[k]) is not t for k,t in self.inputs.items()): raise Denied('input_type')
        if safe(args)!=args: raise Denied('unsafe_input')

    def validate_output(self, value):
        if type(value) is not dict or not self.output_fields<=set(value): raise Denied('output_contract')
        if safe(value)!=value: raise Denied('unsafe_output')

SPECS = {
    s.operation:s for s in [
        ToolSpec('memory.read','memory:read',{},frozenset({'context','revision'})),
        ToolSpec('file.read','files:read',{'path':str},frozenset({'path','text','sha256'})),
        *[ToolSpec('github.'+op,'github:'+op,{'repository':str},frozenset({'items','source','revision','profile'})) for op in ('branches','prs','commits','ci','statuses')],
        ToolSpec('evidence.write','evidence:write',{'report':dict},frozenset({'path','sha256','idempotency_key'}),'local_write'),
        ToolSpec('tasks.get','tasks:read',{},frozenset({'task_id','revision','status'})),
        ToolSpec('tasks.set','tasks:write',{'status':str,'expected_revision':int},frozenset({'task_id','revision','status','idempotency_key'}),'local_write'),
    ]
}


def read_confined(root: Path, relative: str, limit=65536) -> bytes:
    """Use dirfd + NOFOLLOW at each component; reject symlink races and special files."""
    import stat
    parts=Path(relative).parts
    if not parts or Path(relative).is_absolute() or any(p in ('.','..') for p in parts): raise Denied('path_scope')
    fd=os.open(root, os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
    try:
        for part in parts[:-1]:
            nxt=os.open(part,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=fd)
            os.close(fd);fd=nxt
        file_fd=os.open(parts[-1],os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=fd)
        try:
            if not stat.S_ISREG(os.fstat(file_fd).st_mode): raise Denied('regular_file_required')
            data=os.read(file_fd,limit+1)
            if len(data)>limit: raise Denied('file_limit')
            return data
        finally: os.close(file_fd)
    except OSError: raise Denied('file_unavailable') from None
    finally: os.close(fd)


def atomic_json(path: Path, value):
    path.parent.mkdir(parents=True,exist_ok=True)
    temp=path.with_name(path.name+'.tmp')
    fd=os.open(temp,os.O_WRONLY|os.O_CREAT|os.O_TRUNC|os.O_NOFOLLOW,0o600)
    try:
        with os.fdopen(fd,'w') as f:
            f.write(canonical(value)+'\n');f.flush();os.fsync(f.fileno())
        os.replace(temp,path)
        d=os.open(path.parent,os.O_RDONLY|os.O_DIRECTORY)
        try: os.fsync(d)
        finally: os.close(d)
    finally:
        if temp.exists(): temp.unlink()

class GitHubReadOnly:
    """Opt-in API adapter: fixed host/repo, GET only, no redirects, bounded pagination.

    Host supplies a separate read-only credential, never the agent or evidence.
    No credential discovery; fixture runs never instantiate this adapter.
    """
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self,*args,**kwargs): return None

    def __init__(self, repository: str, credential: str, *, confirmed_read_only=False):
        if repository!=REPO or not confirmed_read_only or not credential: raise Denied('github_setup_unconfirmed')
        self.repository=repository;self._credential=credential
        self.opener=urllib.request.build_opener(self.NoRedirect())

    def get(self, path: str):
        if not re.fullmatch(r'(?:branches|pulls|commits|actions/runs|commits/[a-f0-9]{40}/status)',path): raise Denied('github_endpoint')
        values=[]
        for page in range(1,4):
            url=f'https://api.github.com/repos/{self.repository}/{path}?per_page=30&page={page}'
            request=urllib.request.Request(url,headers={'Authorization':'Bearer '+self._credential,'Accept':'application/vnd.github+json'},method='GET')
            try:
                with self.opener.open(request,timeout=5) as response:
                    raw=response.read(65537)
                    if len(raw)>65536: raise SourceError('github_response_limit')
                    data=json.loads(raw); link=response.headers.get('Link','')
            except (OSError,ValueError,urllib.error.HTTPError): raise SourceError('github_read_unavailable') from None
            if isinstance(data,list): values.extend(data)
            elif path=='actions/runs': values.extend(data['workflow_runs'])
            else: values.append(data)
            if 'rel="next"' not in link: return values
        raise SourceError('github_pagination_incomplete')

    def read(self, operation: str):
        path={'branches':'branches','prs':'pulls','commits':'commits','ci':'actions/runs'}.get(operation)
        if operation=='statuses':
            branches=self.get('branches');heads=[b['commit']['sha'] for b in branches if b['name']=='main']
            if len(heads)!=1: raise SourceError('main_head_missing')
            path=f'commits/{heads[0]}/status'
        items=self.get(path)
        # Never persist API response wholesale (bodies, actor details, URLs with queries).
        if operation=='branches': out=[{'name':x['name'],'sha':x['commit']['sha']} for x in items]
        elif operation=='prs': out=[{'number':x['number'],'title':x['title'],'state':x['state'],'draft':x['draft'],'head':x['head']['sha'],'url':x['html_url']} for x in items]
        elif operation=='commits': out=[{'sha':x['sha'],'url':x['html_url']} for x in items]
        elif operation=='ci': out=[{'id':x['id'],'head_sha':x['head_sha'],'status':x['status'],'conclusion':x['conclusion'],'url':x['html_url']} for x in items]
        else: out=[{'sha':x['sha'],'state':x['state'],'total_count':x['total_count']} for x in items]
        return {'items':out,'source':f'https://github.com/{REPO}','revision':digest(out),'profile':'live_read_only'}

class Tools:
    def __init__(self, project: Path, run_dir: Path, fixture: dict, task_id: str, *, github=None, faults=()):
        self.project=project.resolve();self.run_dir=run_dir.resolve();self.fixture=fixture
        self.task_id=task_id;self.github=github;self.faults=set(faults)
        self.calls=[]
        self.effects=sqlite3.connect(self.run_dir/'effects.sqlite',isolation_level=None)
        self.effects.execute('CREATE TABLE IF NOT EXISTS task(id TEXT PRIMARY KEY, revision INTEGER, status TEXT)')
        self.effects.execute('CREATE TABLE IF NOT EXISTS receipts(idem TEXT PRIMARY KEY, receipt TEXT)')
        self.effects.execute('INSERT OR IGNORE INTO task VALUES(?,1,?)',(task_id,'created'))

    def close(self): self.effects.close()

    def invoke(self, operation, args, call_id):
        spec=SPECS.get(operation)
        if not spec: raise Denied('operation_not_registered')
        spec.validate_input(args)
        self.calls.append({'operation':operation,'call_id':call_id,'inputs':args})
        if operation in self.faults: raise SourceError('injected_source_unavailable')
        if operation.startswith('github.'):
            if args['repository']!=REPO: raise Denied('repository_scope')
            op=operation.split('.')[1]
            if self.github: value=self.github.read(op)
            else: value=self.fixture[op]
        elif operation=='memory.read': value=self.fixture['memory']
        elif operation=='file.read':
            data=read_confined(self.project,args['path'])
            value={'path':args['path'],'text':data.decode(),'sha256':sha(data)}
        elif operation=='tasks.get':
            row=self.effects.execute('SELECT revision,status FROM task WHERE id=?',(self.task_id,)).fetchone()
            value={'task_id':self.task_id,'revision':row[0],'status':row[1]}
        elif operation=='tasks.set': value=self._task_write(args,call_id)
        elif operation=='evidence.write':
            value=self.reconcile(operation,call_id)
            content={'format':'gptmax.a1.report.v1','idempotency_key':call_id,'report':args['report']}
            if value:
                actual=json.loads((self.run_dir/value['path']).read_text())
                if actual!=content: raise Denied('evidence_idempotency_conflict')
            else:
                target=self.run_dir/'reports'/f'{call_id}.json'
                atomic_json(target,content)
                value={'path':f'reports/{call_id}.json','sha256':sha(target.read_bytes()),'idempotency_key':call_id}
        else: raise Denied('operation_not_registered')
        spec.validate_output(value)
        return value

    def _task_write(self,args,idem):
        self.effects.execute('BEGIN IMMEDIATE')
        try:
            old=self.effects.execute('SELECT receipt FROM receipts WHERE idem=?',(idem,)).fetchone()
            if old:
                receipt=json.loads(old[0])
                if receipt['status']!=args['status'] or receipt['revision']!=args['expected_revision']+1: raise Denied('task_idempotency_conflict')
            else:
                if args['status']!='analyzed': raise Denied('task_status_scope')
                cursor=self.effects.execute('UPDATE task SET revision=revision+1,status=? WHERE id=? AND revision=?',(args['status'],self.task_id,args['expected_revision']))
                if cursor.rowcount!=1: raise Denied('task_version_conflict')
                receipt={'task_id':self.task_id,'revision':args['expected_revision']+1,'status':args['status'],'idempotency_key':idem}
                self.effects.execute('INSERT INTO receipts VALUES(?,?)',(idem,canonical(receipt)))
            self.effects.execute('COMMIT');return receipt
        except BaseException:
            self.effects.execute('ROLLBACK');raise

    def reconcile(self,operation,idem):
        if operation=='evidence.write':
            path=self.run_dir/'reports'/f'{idem}.json'
            if path.is_file():
                data=json.loads(path.read_text())
                if data.get('idempotency_key')!=idem: raise Denied('receipt_identity')
                return {'path':f'reports/{idem}.json','sha256':sha(path.read_bytes()),'idempotency_key':idem}
        if operation=='tasks.set':
            row=self.effects.execute('SELECT receipt FROM receipts WHERE idem=?',(idem,)).fetchone()
            if row:return json.loads(row[0])
        return None
