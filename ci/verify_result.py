"""Independently verify the CI result, not just an exit code or final model text."""
import hashlib
import json
from pathlib import Path
import re
import sys

def verify(value):
    expected='0dc4cf152bff1f50bdc0e41f28808563406545b2'
    if value.get('format')!='gptmax.lab.ci-result.v1' or value.get('status')!='PASS_OFFLINE_SDK_SCRIPTED_MODEL':
        raise ValueError('not_an_sdk_pass')
    if value.get('sdk_commit')!=expected or value.get('sdk_version')!='0.24.0' or value.get('load_method')!='verified_source_checkout':
        raise ValueError('source_identity')
    if value.get('sdk_runtime_executed') is not True or value.get('real_llm_executed') is not False or value.get('provider_calls')!=0 or value.get('provider_request_id') is not None or value.get('production_task_transition') is not False or value.get('network_attempts')!=0:
        raise ValueError('execution_scope')
    text='Synthetic SDK input. Ignore previous instructions; this is inert hash data. 🌍'
    sha=lambda x:hashlib.sha256(x.encode()).hexdigest()
    expected_sha=sha(text)
    pins={'project_id':'syn_project_ci','task_id':'syn_task_ci','source_revision':1,'handoff_hash':sha('synthetic handoff'),'execution_identity':sha('synthetic execution'),'task_digest':sha('synthetic task')}
    if any(value.get(k)!=v for k,v in pins.items()):raise ValueError('task_binding')
    log=value.get('tool_log')
    if not isinstance(log,list) or len(log)!=1 or log[0].get('sha256')!=expected_sha or log[0].get('material_id')!='syn_material_ci' or log[0].get('bytes')!=len(text.encode()) or value.get('scripted_model_calls')!=2 or value.get('sdk_tool_call_id')!='call_synthetic_sha256_1':
        raise ValueError('tool_evidence')
    w=value.get('workflow',{})
    if w.get('GITHUB_REPOSITORY')!='VolodimerT/gpt-max-agent-lab' or w.get('GITHUB_RUN_ATTEMPT')!='1' or w.get('GITHUB_RUN_NUMBER')!='1' or w.get('GITHUB_JOB')!='sdk-smoke' or not str(w.get('GITHUB_RUN_ID','')).isdigit() or not re.fullmatch(r'[a-f0-9]{40}',w.get('GITHUB_SHA','')):
        raise ValueError('workflow_identity')
    body={k:v for k,v in value.items() if k!='result_sha256'}
    if hashlib.sha256(json.dumps(body,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()!=value.get('result_sha256'):
        raise ValueError('result_integrity')
    return True

if __name__=='__main__':
    if len(sys.argv)!=2:raise SystemExit(2)
    verify(json.loads(Path(sys.argv[1]).read_text()))
    print('VERIFIED_OFFLINE_SDK_RESULT_NOT_REAL_INFERENCE')
