"""Independent deterministic verifier. No model output is a verification authority."""
from __future__ import annotations
import json
import sqlite3
from pathlib import Path
from .contracts import BASE, REPO, SDK_COMMIT, IntegrityError, Denied, digest, sha, plan_from,engine_pin
from .planner import Planner, make_report
from .tools import SPECS, read_confined
from .provenance import payload,call_binding,source_summary,model_observation


def require(condition,reason):
    if not condition:raise IntegrityError(reason)


def verify(store,project:Path):
    checkpoint='CHECKPOINT_INVALID'
    try:
        state=store.check();checkpoint='CHECKPOINT_VALID';authority=state['authority']
        require(state['state'] in ('VERIFYING','COMPLETED'),'task_not_ready')
        plan=plan_from(state['plan']);plan.validate(SPECS)
        require(authority['goal_hash']==digest(state['goal']),'goal_policy_binding')
        require(authority['engine_source_pin']==engine_pin(),'engine_source_changed')
        require(state['inflight'] is None,'unfinished_call')
        require(plan.scope_hash==digest(authority),'plan_scope')
        require(authority['repository']==REPO,'repository_scope')
        require(authority['files']==['fixtures/project.txt'],'file_allowlist')
        require(set(authority['source_pins'])=={'fixtures/github.json','fixtures/project.txt'},'source_closure')
        for path,h in authority['source_pins'].items():require(sha(read_confined(project,path))==h,'source_pin_changed')
        fixture=json.loads(read_confined(project,'fixtures/github.json'))
        baseline=Planner().plan(state['goal'],authority)
        allowed_required=baseline.required[:]
        if any(s.id=='ci_alternative' for s in plan.steps):allowed_required=['ci_alternative' if x=='ci' else x for x in allowed_required]
        research=authority.get('workflow')=='a2_research'
        if not research:require(plan.required==allowed_required,'mandatory_coverage_changed')
        require(plan.version==len(state['plan_history']),'plan_history_version')
        require(state['plan_history'][0]==baseline.data(),'initial_plan_changed')
        bodies=[json.loads(x['body']) for x in store.events()]
        require(bodies[0]['event']=='created','genesis')
        intents={};observations={};errors=set();intent_seq={};observation_seq={}
        for body in bodies:
            d=body['data']
            if body['event']=='tool_intent':
                require(d['call_id'] not in intents,'duplicate_intent');intents[d['call_id']]=d;intent_seq[d['call_id']]=body['seq']
                require(d['operation'] in SPECS,'unregistered_call')
                SPECS[d['operation']].validate_input(d['inputs'])
                require(SPECS[d['operation']].permission in authority['permissions'],'call_permission')
                binding=d.get('binding',{});version=binding.get('plan_version',0)
                require(type(version) is int and 1<=version<=len(state['plan_history']),'call_plan_version')
                historical=plan_from(state['plan_history'][version-1]);original=next(s for s in historical.steps if s.id==d['step_id'])
                if original.operation not in ('tasks.set','evidence.write'):require(original.inputs==d['inputs'],'intent_input_changed')
                original.inputs=d['inputs']
                require(binding==call_binding(state,historical,original,d['call_id']),'intent_binding')
            elif body['event'] in ('tool_observation','manual_reconciliation'):
                require(d['call_id'] in intents,'observation_without_call')
                require(d['call_id'] not in observations,'duplicate_observation')
                require(d['operation']==intents[d['call_id']]['operation'],'observation_operation')
                require(d['step_id']==intents[d['call_id']]['step_id'],'observation_step')
                require(d['output_hash']==digest(d['output']),'observation_hash')
                SPECS[d['operation']].validate_output(d['output']);observations[d['call_id']]=d;observation_seq[d['call_id']]=body['seq']
                require(d['output']['binding']==intents[d['call_id']]['binding'],'receipt_intent_binding')
            elif body['event']=='tool_error':errors.add(d['call_id'])
        require(len(intents)==state['usage']['calls'],'actual_call_count')
        expected_plan=Planner().plan(state['goal'],authority)
        if 'ci_alternative' in plan.required:
            Planner().replan(expected_plan,next(s for s in expected_plan.steps if s.id=='ci'))
        if research:
            from .provenance import plan_contract
            for body in bodies:
                if body['event']!='tool_observation':continue
                observation=body['data']
                candidate=next((x for x in expected_plan.steps if x.id==observation['step_id']),None)
                require(candidate is not None,'research_unplanned_step')
                candidate.status='done';candidate.observation={'output':observation['output'],'output_hash':observation['output_hash']};candidate.call_id=observation['call_id']
                if Planner().expand(expected_plan):
                    require(plan_contract(expected_plan)==plan_contract(state['plan_history'][expected_plan.version-1]),'research_expansion_history')
            require(plan.required==expected_plan.required,'mandatory_coverage_changed')
            require(plan.version==expected_plan.version,'research_plan_version')
        require([s.id for s in plan.steps]==[s.id for s in expected_plan.steps],'plan_step_set')
        for actual,expected_step in zip(plan.steps,expected_plan.steps):
            for field in ('operation','depends_on','mandatory','evidence'):
                require(getattr(actual,field)==getattr(expected_step,field),'plan_contract_changed')
            if actual.operation not in ('evidence.write','tasks.set'):
                require(actual.inputs==expected_step.inputs,'plan_input_changed')
        for s in plan.steps:
            if s.status!='done':continue
            require(s.call_id in observations,'missing_actual_call')
            ob=observations[s.call_id];intent=intents[s.call_id]
            require(intent['inputs']==s.inputs and intent['operation']==s.operation,'call_input_changed')
            expected=digest({'task':state['task_id'],'intent_hash':state['intent_hash'],'step':s.id,'attempt':s.attempt,'inputs':s.inputs,'scope_hash':digest(authority)})[:32]
            require(s.call_id==expected,'call_identity')
            require(s.observation=={'output':ob['output'],'output_hash':ob['output_hash']},'checkpoint_output_changed')
            require(all(next(x for x in plan.steps if x.id==d).status=='done' for d in s.depends_on),'dependency_incomplete')
            for dep in s.depends_on:
                dep_step=next(x for x in plan.steps if x.id==dep)
                require(observation_seq[dep_step.call_id]<intent_seq[s.call_id],'dependency_execution_order')
            source=ob['output']['provenance'];output=payload(ob['output'])
            if s.operation.startswith('github.'):
                from .github_trusted import CONTRACTS,validate_receipt
                if s.operation in CONTRACTS:
                    require(len(output['items'])==1,'api_receipt_count')
                    validate_receipt(s.operation,s.inputs,output['items'][0])
                require(s.inputs['repository']==REPO,'tool_repository')
                require(output['profile']==authority['execution_profile'],'source_profile')
                require(source['profile']==output['profile'],'source_profile_substitution')
                prefix='fixture://' if output['profile'] in ('fixture_only','contract_fixture') else 'https://api.github.com/repos/'
                require(source['uri']==(output['items'][0]['uri'] if s.operation in CONTRACTS and output['profile']=='live_read_only' else prefix+REPO+'/'+s.operation.split('.')[1]),'source_uri_binding')
                if authority['execution_profile']=='fixture_only':require(output==fixture[s.operation.split('.')[1]],'fixture_source_mismatch')
            elif s.operation=='memory.read':
                require(output==fixture['memory'],'memory_source_mismatch')
                require(source['profile']=='fixture_only' and source['uri']=='fixture://permitted-memory','memory_source_profile')
            elif s.operation=='file.read':
                require(s.inputs['path'] in authority['files'],'tool_file_scope')
                raw=read_confined(project,s.inputs['path'])
                require(output=={'path':s.inputs['path'],'text':raw.decode(),'sha256':sha(raw)},'file_source_mismatch')
                require(source['profile']=='local_fixture_file' and source['uri']=='fixture://project/'+s.inputs['path'],'file_source_profile')
            elif s.operation=='evidence.write':
                raw=read_confined(store.root,output['path'])
                require(output['path']==f'reports/{s.call_id}.json','evidence_path')
                require(sha(raw)==output['sha256'],'evidence_hash')
                expected_report=make_report(state['goal'],plan.steps)
                require(s.inputs['report']==expected_report,'goal_result_derivation')
                require(json.loads(raw)=={'format':'gptmax.a1.report.v1','idempotency_key':s.call_id,'report':expected_report},'report_content')
            elif s.operation=='tasks.set':
                db=sqlite3.connect(f'file:{store.root / "effects.sqlite"}?mode=ro',uri=True)
                try:
                    receipt=db.execute('SELECT receipt FROM receipts WHERE idem=?',(s.call_id,)).fetchone()
                    current=db.execute('SELECT revision,status FROM task WHERE id=?',(state['task_id'],)).fetchone()
                finally:db.close()
                require(receipt is not None and json.loads(receipt[0])==ob['output'],'task_receipt')
                require(current==(output['revision'],output['status']),'task_version')
                require(output['status']=='analyzed' and output['task_id']==state['task_id'],'task_status')
        require(all(next(s for s in plan.steps if s.id==i).status=='done' for i in plan.required),'mandatory_steps_incomplete')
        for key,value in state['usage'].items():require(value<=authority['limits'][key],'budget_exceeded')
        if 'ci_alternative' in plan.required:
            ci=next(s for s in plan.steps if s.id=='ci')
            require(ci.status=='superseded' and ci.call_id in errors,'alternative_without_failed_source')
            require(any(b['event']=='replanned' for b in bodies),'missing_replan')
        report=make_report(state['goal'],plan.steps)
        sdk=state.get('sdk',{});sdk_runs=sdk.get('runs',[])
        if authority['engine_mode']=='sdk_scripted':
            from .sdk import SDK_MANIFEST_SHA,LOCK_SHA
            require(authority['sdk_profile']=={'sdk_commit':SDK_COMMIT,'sdk_version':'0.24.0','source_manifest_sha256':SDK_MANIFEST_SHA,'requirements_sha256':LOCK_SHA,'model_call_limit':60,'provider_calls':0},'sdk_policy_binding')
            require(len(sdk_runs)==len(intents),'sdk_run_coverage')
            require(sum(r['model_calls'] for r in sdk_runs)<=60,'sdk_model_budget')
            require({r['call_id'] for r in sdk_runs}==set(intents),'sdk_call_identity')
            for run in sdk_runs:
                require(run['provider_calls']==0 and run['sdk_commit']==SDK_COMMIT,'sdk_profile')
                require(run['source_manifest_sha256']==SDK_MANIFEST_SHA and run['requirements_sha256']==LOCK_SHA,'sdk_source_pins')
                require(run['status']=='SDK_RUN' if run['call_id'] in observations else run['status']=='SDK_TOOL_ERROR','sdk_observation_status')
                require(run['network_attempts']==[] and run['scripted_model'] is True and run['real_llm_executed'] is False,'sdk_offline_profile')
                require(run['runner_calls']==1,'sdk_runner_coverage')
                require(type(run['model_calls']) is int and 1<=run['model_calls']<=2,'sdk_model_count')
                require(len(run['model_inputs'])==run['model_calls'],'sdk_request_coverage')
                first=json.loads(run['model_inputs'][0][0]['content'])
                intent=intents[run['call_id']]
                require(first['goal']==state['goal'] and first['intent_hash']==state['intent_hash'],'sdk_goal_binding')
                require(first['current_step']=={'operation':intent['operation'],'inputs_hash':digest(intent['inputs']),'call_id':run['call_id']},'sdk_tool_binding')
                require(run['binding']==intent['binding'],'sdk_intent_binding')
                if run['status']=='SDK_RUN':
                    require(run['model_calls']==2 and run['function_tool_calls']==1 and run['output_hash']==observations[run['call_id']]['output_hash'],'sdk_result_evidence')
                    results=[x for x in run['model_inputs'][1] if isinstance(x,dict) and x.get('type')=='function_call_output']
                    require(len(results)==1 and json.loads(results[0]['output'])==model_observation(observations[run['call_id']]['output']),'sdk_actual_observation')
        return {'verdict':'VERIFIED','checkpoint_status':checkpoint,'result_status':'RESULT_VERIFIED',
                'meaning':'complete scoped laboratory execution and report integrity; live truth remains separately labelled',
                'actual_calls':len(intents),'completed_steps':sum(s.status=='done' for s in plan.steps),
                'profile':authority['execution_profile'],'unverified':report['unverified'],'source_pins':authority['source_pins'],
                'source_status':report['source_status'],'intent_hash':state['intent_hash'],
                'sdk_status':'SDK_RUN' if sdk_runs else 'SDK_NOT_RUN','provider_calls':0}
    except (ValueError,KeyError,TypeError,IndexError,AttributeError,StopIteration,OSError,sqlite3.Error) as e:
        reason=str(e) if isinstance(e,(IntegrityError,Denied)) else 'verification_contract_error'
        return {'verdict':'NOT_VERIFIED','checkpoint_status':checkpoint,'result_status':'RESULT_NOT_VERIFIED','reason':reason}
