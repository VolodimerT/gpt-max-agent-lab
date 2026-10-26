"""Dormant stage-two candidate. No actual execution is implied by compilation."""
import asyncio
import hashlib
import json
import os
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from run_smoke import check_source, offline
from verify_result import verify as verify_first
from lifecycle_cases import execute_cases, digest, PROJECT, TASK

ROOT=Path(__file__).resolve().parents[1]
FIRST_RESULT_SHA='1ad118a0d563b9178ddfe6a055fbd4e44e4094811e3d47808dbcfcb67c5356ac'
FIRST_RUN='40419365384'

def prerequisite():
    raw=(ROOT/'evidence/first-sdk-smoke.json').read_bytes()
    if hashlib.sha256(raw).hexdigest()!=FIRST_RESULT_SHA:raise ValueError('first_smoke_hash')
    result=json.loads(raw);verify_first(result)
    if result['workflow']['GITHUB_RUN_ID']!=FIRST_RUN or result['workflow']['GITHUB_SHA']!='a4dba88a135df6ce0c6b4d8e87d3b3eda20e1072':raise ValueError('first_smoke_binding')

def main():
    base={'format':'gptmax.lab.lifecycle-result.v1','sdk_runtime_executed':False,'real_llm_executed':False,'provider_calls':0,'production_task_transition':False,'project_id':PROJECT,'task_id':TASK,'source_revision':1,'prerequisite_run_id':FIRST_RUN,'prerequisite_result_file_sha256':FIRST_RESULT_SHA}
    try:
        if len(sys.argv)!=1:raise ValueError('no_user_inputs')
        prerequisite();identity=check_source()
    except FileNotFoundError:
        print(json.dumps({**base,'status':'BLOCKED_SDK_SOURCE_UNAVAILABLE'}));return 78
    except Exception as error:
        print(json.dumps({**base,'status':'REJECTED_PREREQUISITE','error_class':type(error).__name__}));return 2
    os.environ['OPENAI_AGENTS_DISABLE_TRACING']='1';audit=offline.OfflineAudit();sys.addaudithook(audit)
    try:
        cases=asyncio.run(asyncio.wait_for(execute_cases(),20))
        if audit.denied:raise ValueError('network_or_process_attempt')
        result={**base,**identity,'sdk_runtime_executed':True,'status':'PASS_SDK_LIFECYCLE_SCRIPTED_MODEL','network_attempts':0,'cases':cases,'workflow':{k:os.environ.get(k)for k in ['GITHUB_REPOSITORY','GITHUB_RUN_ID','GITHUB_RUN_NUMBER','GITHUB_RUN_ATTEMPT','GITHUB_SHA','GITHUB_JOB']}}
        result['result_sha256']=digest(result);print(json.dumps(result,sort_keys=True,ensure_ascii=False));return 0
    except Exception as error:
        print(json.dumps({**base,'status':'FAILED_LIFECYCLE_CHECK','sdk_runtime_executed':None,'error_class':type(error).__name__,'denied_events':audit.denied}));return 1

if __name__=='__main__':raise SystemExit(main())
