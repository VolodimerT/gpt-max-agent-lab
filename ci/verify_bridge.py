"""Strict format/integrity verification; authoritative CI identity must be checked separately."""
import hashlib
import json
from pathlib import Path
import re
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'bridge'))
from broker import digest,exact,packet_check
from fixture import task

def verify(value):
    exact(value,['format','sdk_runtime_executed','real_llm_executed','provider_calls','production_task_transition','prerequisite_run_id','prerequisite_file_sha256','sdk_commit','sdk_version','load_method','status','network_attempts','bridge','workflow','result_sha256'])
    if value['format']!='gptmax.lab.bridge-result.v1'or value['status']!='PASS_SYNTHETIC_SDK_BRIDGE'or value['sdk_runtime_executed']is not True:raise ValueError('not_bridge_pass')
    if value['real_llm_executed']is not False or value['production_task_transition']is not False or type(value['provider_calls'])is not int or value['provider_calls']!=0 or type(value['network_attempts'])is not int or value['network_attempts']!=0:raise ValueError('scope')
    if value['prerequisite_run_id']!='40457743047'or value['prerequisite_file_sha256']!='29253987d08d635b1b005cb5be758d92b916d2f4914dba51e2dea6dc3eb7e8ce':raise ValueError('prior_identity')
    if value['sdk_commit']!='0dc4cf152bff1f50bdc0e41f28808563406545b2'or value['sdk_version']!='0.24.0'or value['load_method']!='verified_source_checkout':raise ValueError('sdk_identity')
    w=value['workflow'];exact(w,['GITHUB_REPOSITORY','GITHUB_RUN_ID','GITHUB_RUN_NUMBER','GITHUB_RUN_ATTEMPT','GITHUB_SHA','GITHUB_JOB'])
    if w['GITHUB_REPOSITORY']!='VolodimerT/gpt-max-agent-lab'or w['GITHUB_RUN_NUMBER']!='1'or w['GITHUB_RUN_ATTEMPT']!='1'or w['GITHUB_JOB']!='bridge-smoke'or not str(w['GITHUB_RUN_ID']).isdigit()or w['GITHUB_RUN_ID']in['40419365384','40457743047']or not re.fullmatch('[a-f0-9]{40}',w['GITHUB_SHA']):raise ValueError('workflow_identity')
    b=value['bridge'];exact(b,['packet_digest','candidate','receipt','events','sdk','broker_checkpoint_reopened','sdk_cross_process_resume_tested','grant_origin'])
    if b['broker_checkpoint_reopened']is not True or b['sdk_cross_process_resume_tested']is not False or b['grant_origin']!='synthetic_fixture_not_owner_approval':raise ValueError('restart_or_approval_claim')
    packet=task();packet_check(packet)
    if b['packet_digest']!=digest(packet):raise ValueError('packet_digest')
    c=b['candidate'];exact(c,['format','project_id','task_id','execution_identity','material_id','output_sha256','input_bytes','sdk_runtime_executed','provider_calls'])
    if c['format']!='gptmax.lab.bridge-candidate.v1'or any(c[n]!=packet[n]for n in ['project_id','task_id','execution_identity'])or c['material_id']!=packet['material']['material_id']or c['output_sha256']!=packet['material']['sha256']or type(c['input_bytes'])is not int or c['input_bytes']!=len(packet['material']['text'].encode())or c['sdk_runtime_executed']is not True or type(c['provider_calls'])is not int or c['provider_calls']!=0:raise ValueError('candidate_scope')
    r=b['receipt'];exact(r,['format','run_id','project_id','task_id','source_revision','handoff_revision','handoff_hash','execution_identity','candidate_hash','execution_claim','production_task_transition','record_hash'])
    if r['format']!='gptmax.lab.bridge-receipt.v1'or not re.fullmatch('syn_run_[a-f0-9]{24}',r['run_id'])or any(r[n]!=packet[n]for n in ['project_id','task_id','handoff_hash','execution_identity'])or type(r['source_revision'])is not int or r['source_revision']!=1 or type(r['handoff_revision'])is not int or r['handoff_revision']!=1 or r['candidate_hash']!=digest(c)or r['record_hash']!=digest({k:v for k,v in r.items()if k!='record_hash'})or r['production_task_transition']is not False or r['execution_claim']!='requires_matching_real_SDK_CI_proof':raise ValueError('receipt_integrity')
    if canonical_sdk(b['sdk'])!={'scripted_model_calls':2,'fixed_tool_effects':1,'real_llm_executed':False,'provider_calls':0}:raise ValueError('sdk_counts')
    events=b['events'];names=['accepted','checkpointed','executor_started','candidate_checked'];prior='0'*64
    if type(events)is not list or len(events)!=4:raise ValueError('event_coverage')
    for sequence,event in enumerate(events,1):
        exact(event,['run_id','sequence','event','previous_hash','event_hash'])
        if event['run_id']!=r['run_id']or type(event['sequence'])is not int or event['sequence']!=sequence or event['event']!=names[sequence-1]or event['previous_hash']!=prior or event['event_hash']!=digest({k:v for k,v in event.items()if k!='event_hash'}):raise ValueError('event_integrity')
        prior=event['event_hash']
    if value['result_sha256']!=digest({k:v for k,v in value.items()if k!='result_sha256'}):raise ValueError('result_digest')
    return True

def canonical_sdk(value):
    exact(value,['scripted_model_calls','fixed_tool_effects','real_llm_executed','provider_calls'])
    if any(type(value[n])is not int for n in ['scripted_model_calls','fixed_tool_effects','provider_calls'])or value['real_llm_executed']is not False:raise ValueError('sdk_count_types')
    return value

if __name__=='__main__':
    if len(sys.argv)!=2:raise SystemExit(2)
    verify(json.loads(Path(sys.argv[1]).read_text()));print('VERIFIED_BRIDGE_FORMAT_REQUIRES_REAL_CI_IDENTITY')
