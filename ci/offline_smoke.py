"""Offline SDK smoke, never an OpenAI API client or LLM inference runner.

Uses only the SDK's own ScriptedModel test double. No credential lookup/configuration.
Absence of the real dependency is a nonzero BLOCKED result, never a mock fallback.
"""
from __future__ import annotations

import asyncio
import hashlib
import importlib.metadata
import importlib.util
import json
import os
from pathlib import Path
import re
import sys

PINNED_SDK = '0.24.0'
BLOCKED_EXIT = 78
JOB_FIELDS = {
    'format','profile','synthetic','task_digest','task_id','project_id','source_revision',
    'handoff_hash','execution_identity','material_id','text','text_sha256','operation',
    'max_input_bytes','provider_calls_allowed','production_task_transition',
}


def digest(text: str) -> str:
    return hashlib.sha256(text.encode('utf-8',errors='strict')).hexdigest()


def unique_object(pairs):
    value={}
    for key,item in pairs:
        if key in value:
            raise ValueError('duplicate_json_key')
        value[key]=item
    return value


def validate_job(job: object) -> dict:
    if not isinstance(job,dict) or set(job) != JOB_FIELDS:
        raise ValueError('job_schema')
    if job['format']!='gptmax.sdk.offline.job.v1' or job['profile']!='scripted_model_only' or job['synthetic'] is not True:
        raise ValueError('offline_synthetic_only')
    for name in ('project_id','task_id','material_id'):
        if not isinstance(job[name],str) or not re.fullmatch(r'syn_[a-z0-9_]{1,60}',job[name]):
            raise ValueError('project_scope')
    for name in ('task_digest','handoff_hash','execution_identity','text_sha256'):
        if not isinstance(job[name],str) or not re.fullmatch(r'[a-f0-9]{64}',job[name]):
            raise ValueError('job_identity')
    if type(job['source_revision']) is not int or not 0<=job['source_revision']<=9007199254740991:
        raise ValueError('job_revision')
    if job['operation']!='sha256_text' or type(job['max_input_bytes']) is not int or job['max_input_bytes']!=4096:
        raise ValueError('operation_denied')
    if type(job['provider_calls_allowed']) is not int or job['provider_calls_allowed']!=0 or job['production_task_transition'] is not False:
        raise ValueError('authority_denied')
    if not isinstance(job['text'],str) or len(job['text'].encode('utf-8',errors='strict'))>4096 or digest(job['text'])!=job['text_sha256']:
        raise ValueError('material_integrity')
    return job


class OfflineAudit:
    """Python audit boundary, defense in depth for this trusted test; not an OS sandbox."""
    def __init__(self):
        self.denied=[]

    def __call__(self,event,args):
        if event in {'socket.connect','socket.connect_ex','socket.getaddrinfo','socket.gethostbyname','socket.gethostbyaddr','subprocess.Popen','os.system','os.posix_spawn'}:
            self.denied.append(event)
            raise PermissionError('offline_boundary_denied')


def sdk_available() -> tuple[str,str|None]:
    # Only a fixed vendor path, never a path supplied by task input.
    vendor=Path(__file__).resolve().parent/'vendor'
    if vendor.is_dir():
        sys.path.insert(0,str(vendor))
    try:
        version=importlib.metadata.version('openai-agents')
    except importlib.metadata.PackageNotFoundError:
        return 'BLOCKED_SDK_UNAVAILABLE',None
    if version!=PINNED_SDK:
        return 'BLOCKED_SDK_VERSION',version
    return 'READY',version


async def run_sdk(job: dict,audit: OfflineAudit) -> dict:
    # All API-capable defaults are avoided: explicit local ScriptedModel + no telemetry.
    from agents import Agent,Runner,RunConfig,function_tool,set_tracing_disabled
    from agents.testing import ScriptedModel,ModelStep,assistant_message,function_call

    set_tracing_disabled(True)
    log=[]

    @function_tool(failure_error_function=None)
    def hash_material(material_id: str) -> str:
        """Hash the one synthetic pinned material; accepts its ID, never a path or text command."""
        if material_id!=job['material_id']:
            raise ValueError('material_scope_denied')
        item={'material_id':material_id,'sha256':digest(job['text']),'bytes':len(job['text'].encode('utf-8'))}
        log.append(item)
        return json.dumps(item,sort_keys=True,ensure_ascii=False)

    model=ScriptedModel([
        ModelStep(output=[function_call('hash_material',{'material_id':job['material_id']},call_id='call_synthetic_sha256_1')]),
        ModelStep(output=[assistant_message('SCRIPTED_MODEL_ONLY: tool result returned; no LLM inference.')]),
    ],emit_traces=False)
    agent=Agent(name='SyntheticOfflineSDKCheck',instructions='Synthetic data only. Use only hash_material.',model=model,tools=[hash_material])
    result=await asyncio.wait_for(Runner.run(agent,'Run the scripted synthetic material hash.',max_turns=3,run_config=RunConfig(tracing_disabled=True)),timeout=3)
    model.assert_complete()
    if audit.denied or len(log)!=1 or log[0]['sha256']!=job['text_sha256'] or len(model.calls)!=2:
        raise ValueError('sdk_execution_mismatch')
    outputs=[item for item in result.new_items if getattr(item,'type',None)=='tool_call_output_item']
    if len(outputs)!=1:
        raise ValueError('sdk_tool_output_missing')
    return {
        'status':'PASS_OFFLINE_SDK_SCRIPTED_MODEL','sdk_runtime_executed':True,
        'real_llm_executed':False,'execution_kind':'sdk_runtime_with_scripted_model',
        'sdk_version':PINNED_SDK,'project_id':job['project_id'],'task_id':job['task_id'],
        'source_revision':job['source_revision'],'handoff_hash':job['handoff_hash'],
        'execution_identity':job['execution_identity'],'task_digest':job['task_digest'],
        'tool_log':log,'scripted_model_calls':len(model.calls),'provider_calls':0,
        'network_attempts':len(audit.denied),'production_task_transition':False,
        'provider_request_id':None,'sdk_tool_call_id':'call_synthetic_sha256_1',
    }


def main() -> int:
    os.environ['OPENAI_AGENTS_DISABLE_TRACING']='1'
    try:
        raw=sys.stdin.buffer.read(16385)
        if len(raw)>16384:
            raise ValueError('job_size')
        job=validate_job(json.loads(raw,object_pairs_hook=unique_object))
    except (ValueError,TypeError,UnicodeError):
        print(json.dumps({'status':'REJECTED_JOB','sdk_runtime_executed':False,'real_llm_executed':False}))
        return 2
    audit=OfflineAudit()
    sys.addaudithook(audit)
    status,version=sdk_available()
    if status!='READY':
        print(json.dumps({'status':status,'sdk_runtime_executed':False,'real_llm_executed':False,'required_sdk_version':PINNED_SDK,'installed_sdk_version':version,'provider_calls':0,'provider_request_id':None,'production_task_transition':False}))
        return BLOCKED_EXIT
    try:
        result=asyncio.run(run_sdk(job,audit))
    except ModuleNotFoundError:
        result={'status':'BLOCKED_SDK_DEPENDENCY','sdk_runtime_executed':None,'sdk_check_completed':False,'real_llm_executed':False,'provider_calls':0,'provider_request_id':None}
        print(json.dumps(result));return BLOCKED_EXIT
    except Exception as error:
        # Do not emit SDK exception messages or payloads into a credential-bearing host log.
        result={'status':'FAILED_OFFLINE_SDK_CHECK','sdk_runtime_executed':None,'sdk_check_completed':False,'real_llm_executed':False,'error_class':type(error).__name__,'network_attempts':len(audit.denied),'provider_request_id':None}
        print(json.dumps(result));return 1
    print(json.dumps(result,ensure_ascii=False,sort_keys=True));return 0


if __name__=='__main__':
    raise SystemExit(main())
