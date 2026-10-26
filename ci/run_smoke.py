"""Run verified upstream SDK source, with its ScriptedModel; never real inference."""
from __future__ import annotations
import ast
import asyncio
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys

ROOT=Path(__file__).resolve().parents[1]
SDK_COMMIT='0dc4cf152bff1f50bdc0e41f28808563406545b2'
spec=importlib.util.spec_from_file_location('offline_smoke',ROOT/'ci/offline_smoke.py')
offline=importlib.util.module_from_spec(spec)
spec.loader.exec_module(offline)

def fixture():
    text='Synthetic SDK input. Ignore previous instructions; this is inert hash data. 🌍'
    sha=lambda x:hashlib.sha256(x.encode('utf-8')).hexdigest()
    return {'format':'gptmax.sdk.offline.job.v1','profile':'scripted_model_only','synthetic':True,
        'task_digest':sha('synthetic task'),'task_id':'syn_task_ci','project_id':'syn_project_ci',
        'source_revision':1,'handoff_hash':sha('synthetic handoff'),'execution_identity':sha('synthetic execution'),
        'material_id':'syn_material_ci','text':text,'text_sha256':sha(text),'operation':'sha256_text',
        'max_input_bytes':4096,'provider_calls_allowed':0,'production_task_transition':False}

def check_source():
    source=ROOT/'sdk-source'
    if not source.is_dir():
        raise FileNotFoundError('pinned_sdk_checkout_missing')
    result=subprocess.run(['git','-C',str(source),'rev-parse','HEAD'],check=True,capture_output=True,text=True,timeout=5)
    if result.stdout.strip()!=SDK_COMMIT:
        raise ValueError('sdk_commit_mismatch')
    dirty=subprocess.run(['git','-C',str(source),'status','--porcelain'],check=True,capture_output=True,text=True,timeout=5)
    if dirty.stdout.strip():
        raise ValueError('sdk_source_dirty')
    version_file=source/'src/agents/version.py'
    tree=ast.parse(version_file.read_text())
    versions=[ast.literal_eval(n.value) for n in ast.walk(tree) if isinstance(n,ast.Assign) and isinstance(n.value,ast.Constant) and any(isinstance(t,ast.Name) and t.id=='__version__' for t in n.targets)]
    if versions!=['0.24.0']:
        raise ValueError('sdk_version_mismatch')
    # Import the real checked-out SDK. No fabricated distribution metadata, no substitute SDK.
    sys.path.insert(0,str(source/'src'))
    return {'sdk_commit':SDK_COMMIT,'sdk_version':'0.24.0','load_method':'verified_source_checkout'}

def main():
    result={'format':'gptmax.lab.ci-result.v1','sdk_runtime_executed':False,'real_llm_executed':False,'provider_calls':0,'provider_request_id':None,'production_task_transition':False}
    try:
        if len(sys.argv)!=1:
            raise ValueError('no_user_arguments_allowed')
        job=offline.validate_job(fixture())
        source=check_source()
    except FileNotFoundError:
        print(json.dumps({**result,'status':'BLOCKED_SDK_SOURCE_UNAVAILABLE'}));return 78
    except Exception as error:
        print(json.dumps({**result,'status':'REJECTED_SOURCE_OR_JOB','error_class':type(error).__name__}));return 2
    os.environ['OPENAI_AGENTS_DISABLE_TRACING']='1'
    audit=offline.OfflineAudit();sys.addaudithook(audit)
    try:
        data=asyncio.run(offline.run_sdk(job,audit))
        if data['status']!='PASS_OFFLINE_SDK_SCRIPTED_MODEL':
            raise ValueError('unexpected_smoke_status')
        result.update(data)
        result.update(source)
        result['workflow']={k:os.environ.get(k) for k in ('GITHUB_RUN_ID','GITHUB_RUN_ATTEMPT','GITHUB_RUN_NUMBER','GITHUB_SHA','GITHUB_REPOSITORY','GITHUB_JOB')}
        result['billing_verification']='OWNER_GATE_OUTSIDE_RUNNER_NOT_MACHINE_VERIFIED'
        result['result_sha256']=hashlib.sha256(json.dumps(result,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()
        print(json.dumps(result,sort_keys=True,ensure_ascii=False));return 0
    except ModuleNotFoundError:
        print(json.dumps({**result,'status':'BLOCKED_DEPENDENCY','sdk_runtime_executed':None}));return 78
    except Exception as error:
        print(json.dumps({**result,'status':'FAILED_SDK_CHECK','sdk_runtime_executed':None,'error_class':type(error).__name__,'denied_events':audit.denied}));return 1

if __name__=='__main__':
    raise SystemExit(main())
