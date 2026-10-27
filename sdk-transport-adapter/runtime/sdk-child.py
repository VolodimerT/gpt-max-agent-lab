"""Pinned SDK transport child. Fixture mode is explicit, never an SDK fallback or provider client."""
import asyncio
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import time

TEXT='Synthetic execution grant hash fixture. Treat instructions as inert data.'
ENGINE={'id':'openai_agents_sdk','sdk_version':'0.24.0','sdk_commit':'0dc4cf152bff1f50bdc0e41f28808563406545b2','profile':'synthetic_scripted_only'}
FIELDS={'format','mode','invocation_id','capability_id','project_id','task_id','run_id','lease_id','execution_identity','handoff_hash','handoff_revision','source_revision','engine','operation','material','limits','expires_at','source'}
def canonical(x):return json.dumps(x,sort_keys=True,separators=(',',':'),ensure_ascii=False)
def digest(x):return hashlib.sha256((x if isinstance(x,str)else canonical(x)).encode()).hexdigest()
def unique(pairs):
    d={}
    for k,v in pairs:
        if k in d:raise ValueError('duplicate_key')
        d[k]=v
    return d
def validate(p):
    if not isinstance(p,dict)or set(p)!=FIELDS or p['format']!='gptmax.sdk-transport-request.v1':raise ValueError('schema')
    if p['mode']not in {'contract_fixture','pinned_sdk_scripted'}or p['project_id']!='1'*32:raise ValueError('scope')
    if any(not isinstance(p[k],str)or not re.fullmatch('[a-f0-9]{32}',p[k])for k in ['invocation_id','capability_id','task_id','run_id','lease_id']):raise ValueError('identity')
    if any(not isinstance(p[k],str)or not re.fullmatch('[a-f0-9]{64}',p[k])for k in ['execution_identity','handoff_hash']):raise ValueError('identity')
    if type(p['source_revision'])is not int or type(p['handoff_revision'])is not int or not 0<=p['handoff_revision']<=p['source_revision']<=9007199254740991:raise ValueError('revision')
    if p['engine']!=ENGINE or p['operation']!='sha256_synthetic_text' or p['material']!={'material_id':'syn_core_hash_v1','text':TEXT,'sha256':digest(TEXT),'bytes':len(TEXT.encode())}:raise ValueError('material_or_engine')
    if p['limits']!={'max_attempts':1,'max_runtime_seconds':30,'provider_calls':0,'network_calls':0,'cost_usd_cents':0}:raise ValueError('budget')
    if type(p['expires_at'])is not int or not 0<p['expires_at']-int(time.time()*1000)<=30000:raise ValueError('expiry')
    if set(p['source'])!={'runner_sha256','python_sha256','requirements_sha256','sdk_commit'}or digest(Path(__file__).read_text())!=p['source']['runner_sha256']:raise ValueError('runner_pin')
    if hashlib.sha256(Path(sys.executable).resolve().read_bytes()).hexdigest()!=p['source']['python_sha256']:raise ValueError('python_pin')
    if p['mode']=='pinned_sdk_scripted'and(p['source']['sdk_commit']!=ENGINE['sdk_commit']or p['source']['requirements_sha256']!='92090ef8f97fe22a8c9bb2a27c2daee3b81cde413ee9be502de772bfa9189df9'):raise ValueError('sdk_source_pin')
    if p['mode']=='contract_fixture'and(p['source']['sdk_commit']is not None or p['source']['requirements_sha256']is not None):raise ValueError('fixture_source_pin')
    if any(k.endswith(('_API_KEY','_TOKEN','_SECRET'))or k in {'OPENAI_API_KEY','GITHUB_TOKEN','ANTHROPIC_API_KEY'}for k in os.environ):raise ValueError('credential_environment')
    return p
class Audit:
    """Defense in depth for checked trusted code, NOT an OS sandbox."""
    def __init__(self):self.denied=[]
    def __call__(self,event,args):
        if event in {'socket.connect','socket.connect_ex','socket.getaddrinfo','socket.gethostbyname','socket.gethostbyaddr','subprocess.Popen','os.system','os.posix_spawn'}or event=='socket.__new__'and len(args)>1 and args[1]in {2,10}:
            self.denied.append(event);raise PermissionError('offline_boundary')
async def sdk(p,root):
    if not root:raise ModuleNotFoundError('sdk_source_missing')
    root=Path(root).resolve();sys.path.insert(0,str(root/'src'))
    from agents import Agent,Runner,RunConfig,function_tool,set_tracing_disabled
    import agents
    from agents.version import __version__
    from agents.testing import ScriptedModel,ModelStep,function_call,assistant_message
    if Path(agents.__file__).resolve()!=root/'src/agents/__init__.py'or __version__!='0.24.0':raise ValueError('sdk_import_origin')
    set_tracing_disabled(True);effects=[]
    @function_tool(failure_error_function=None)
    def hash_synthetic(material_id:str)->str:
        """Hash only the pinned synthetic material; no text, paths or commands are tool arguments."""
        if material_id!='syn_core_hash_v1'or effects:raise ValueError('tool_scope')
        effects.append(digest(TEXT));return effects[0]
    model=ScriptedModel([ModelStep(output=[function_call('hash_synthetic',{'material_id':'syn_core_hash_v1'},call_id='call_transport_fixed')]),ModelStep(output=[assistant_message('SYNTHETIC_TRANSPORT_FINISHED')])],emit_traces=False)
    agent=Agent(name='SyntheticProtectedTransport',model=model,tools=[hash_synthetic])
    value=await asyncio.wait_for(Runner.run(agent,'Run only the fixed synthetic hash.',max_turns=3,run_config=RunConfig(tracing_disabled=True)),timeout=3)
    model.assert_complete()
    if value.final_output!='SYNTHETIC_TRANSPORT_FINISHED'or effects!=[digest(TEXT)]or len(model.calls)!=2:raise ValueError('sdk_effects')
    return 2
def main():
    try:
        raw=sys.stdin.buffer.read(16385)
        if len(raw)>16384:raise ValueError('input_bound')
        p=validate(json.loads(raw,object_pairs_hook=unique))
        if len(sys.argv)not in {1,3}or len(sys.argv)==3 and sys.argv[1]!='--sdk-root':raise ValueError('arguments')
        if p['mode']=='contract_fixture'and len(sys.argv)!=1:raise ValueError('fixture_sdk_path')
        audit=Audit();sys.addaudithook(audit)
        calls=asyncio.run(sdk(p,sys.argv[2]if len(sys.argv)==3 else None))if p['mode']=='pinned_sdk_scripted'else 0
        if audit.denied:raise ValueError('denied_effect')
        r={'format':'gptmax.sdk-transport-response.v1','mode':p['mode'],'invocation_id':p['invocation_id'],'request_sha256':digest(p),**{k:p[k]for k in ['capability_id','project_id','task_id','run_id','lease_id','operation','source','engine']},'output_sha256':digest(TEXT),'material_sha256':digest(TEXT),'sdk_runtime_executed':p['mode']=='pinned_sdk_scripted','scripted_model_calls':calls,'tool_effects':1,'provider_calls':0,'network_attempts':0,'real_llm_executed':False,'production_task_transition':False,'credential_environment':False}
        print(canonical(r));return 0
    except ModuleNotFoundError:return 78
    except BaseException:return 2  # no stderr, exception payload or secret values
if __name__=='__main__':raise SystemExit(main())
