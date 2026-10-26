"""Verify a future lifecycle result's shape/integrity; CI execution needs separate proof."""
import hashlib
import json
from pathlib import Path
import re
import sys

NAMES={'cancel_immediate','timeout_wait_for','approval_resume_roundtrip','approval_reject_resume','cross_project_tool_denied','unknown_tool_denied','checkpoint_scope_binding'}
def verify(value):
    fields={'format','sdk_runtime_executed','real_llm_executed','provider_calls','production_task_transition','project_id','task_id','source_revision','prerequisite_run_id','prerequisite_result_file_sha256','sdk_commit','sdk_version','load_method','status','network_attempts','cases','workflow','result_sha256'}
    if not isinstance(value,dict) or set(value)!=fields:raise ValueError('result_schema')
    if value.get('format')!='gptmax.lab.lifecycle-result.v1' or value.get('status')!='PASS_SDK_LIFECYCLE_SCRIPTED_MODEL' or value.get('sdk_runtime_executed')is not True:raise ValueError('not_lifecycle_pass')
    if value.get('real_llm_executed')is not False or value.get('provider_calls')!=0 or value.get('network_attempts')!=0 or value.get('production_task_transition')is not False:raise ValueError('execution_scope')
    if value.get('project_id')!='syn_project_lifecycle' or value.get('task_id')!='syn_task_lifecycle' or value.get('source_revision')!=1:raise ValueError('task_scope')
    if type(value['source_revision'])is not int or type(value['provider_calls'])is not int or type(value['network_attempts'])is not int:raise ValueError('numeric_types')
    if value.get('sdk_commit')!='0dc4cf152bff1f50bdc0e41f28808563406545b2' or value.get('sdk_version')!='0.24.0' or value.get('load_method')!='verified_source_checkout':raise ValueError('sdk_identity')
    if value.get('prerequisite_run_id')!='40419365384' or value.get('prerequisite_result_file_sha256')!='1ad118a0d563b9178ddfe6a055fbd4e44e4094811e3d47808dbcfcb67c5356ac':raise ValueError('prerequisite_binding')
    cases=value.get('cases',{})
    if not isinstance(cases,dict)or set(cases)!=NAMES or any(not isinstance(c,dict)or c.get('status')!='PASS'for c in cases.values()):raise ValueError('case_coverage')
    if any(cases[n].get('sdk_path')is not True for n in NAMES-{'checkpoint_scope_binding'}) or cases['checkpoint_scope_binding'].get('sdk_path')is not False:raise ValueError('sdk_attribution')
    for n in ['approval_resume_roundtrip','approval_reject_resume']:
        if cases[n].get('serialized_roundtrip')is not True or cases[n].get('cross_process_restart_tested')is not False:raise ValueError('resume_scope')
    if cases['approval_resume_roundtrip'].get('effect_count')!=1 or cases['approval_reject_resume'].get('effect_count')!=0:raise ValueError('approval_effects')
    if cases['cancel_immediate'].get('cancel_idempotent')is not True or cases['timeout_wait_for'].get('cleanup_observed')is not True:raise ValueError('cancel_timeout')
    if cases['cross_project_tool_denied'].get('scope_denials')!=1 or cases['unknown_tool_denied'].get('unregistered_tool')is not True:raise ValueError('tool_scope')
    if any(cases[n].get('side_effects')!=0 for n in ['cancel_immediate','timeout_wait_for','cross_project_tool_denied','unknown_tool_denied']):raise ValueError('forbidden_effects')
    w=value.get('workflow',{})
    if w.get('GITHUB_REPOSITORY')!='VolodimerT/gpt-max-agent-lab' or w.get('GITHUB_RUN_NUMBER')!='2' or w.get('GITHUB_RUN_ATTEMPT')!='1' or w.get('GITHUB_JOB')!='sdk-smoke' or not str(w.get('GITHUB_RUN_ID','')).isdigit() or w['GITHUB_RUN_ID']=='40419365384' or not re.fullmatch('[a-f0-9]{40}',w.get('GITHUB_SHA','')):raise ValueError('workflow_identity')
    body={k:v for k,v in value.items()if k!='result_sha256'}
    actual=hashlib.sha256(json.dumps(body,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()
    if actual!=value.get('result_sha256'):raise ValueError('result_integrity')
    return True

if __name__=='__main__':
    if len(sys.argv)!=2:raise SystemExit(2)
    verify(json.loads(Path(sys.argv[1]).read_text()));print('VERIFIED_LIFECYCLE_RESULT_FORMAT_REQUIRES_MATCHING_GITHUB_RUN')
