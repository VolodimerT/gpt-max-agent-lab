"""Independent deterministic verifier. No model output is a verification authority."""
from __future__ import annotations
import json
import sqlite3
from pathlib import Path
from .contracts import BASE, REPO, IntegrityError, Denied, digest, sha, plan_from
from .planner import Planner, make_report
from .tools import SPECS, read_confined


def require(condition,reason):
    if not condition:raise IntegrityError(reason)


def verify(store,project:Path):
    try:
        state=store.check();authority=state['authority'];plan=plan_from(state['plan']);plan.validate(SPECS)
        require(state['state'] in ('VERIFYING','COMPLETED'),'task_not_ready')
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
        require(plan.required==allowed_required,'mandatory_coverage_changed')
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
            elif body['event'] in ('tool_observation','manual_reconciliation'):
                require(d['call_id'] in intents,'observation_without_call')
                require(d['call_id'] not in observations,'duplicate_observation')
                require(d['operation']==intents[d['call_id']]['operation'],'observation_operation')
                require(d['step_id']==intents[d['call_id']]['step_id'],'observation_step')
                require(d['output_hash']==digest(d['output']),'observation_hash')
                SPECS[d['operation']].validate_output(d['output']);observations[d['call_id']]=d;observation_seq[d['call_id']]=body['seq']
            elif body['event']=='tool_error':errors.add(d['call_id'])
        require(len(intents)==state['usage']['calls'],'actual_call_count')
        expected_plan=Planner().plan(state['goal'],authority)
        if 'ci_alternative' in plan.required:
            Planner().replan(expected_plan,next(s for s in expected_plan.steps if s.id=='ci'))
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
            expected=digest({'task':state['task_id'],'step':s.id,'attempt':s.attempt,'inputs':s.inputs,'scope_hash':digest(authority)})[:32]
            require(s.call_id==expected,'call_identity')
            require(s.observation=={'output':ob['output'],'output_hash':ob['output_hash']},'checkpoint_output_changed')
            require(all(next(x for x in plan.steps if x.id==d).status=='done' for d in s.depends_on),'dependency_incomplete')
            for dep in s.depends_on:
                dep_step=next(x for x in plan.steps if x.id==dep)
                require(observation_seq[dep_step.call_id]<intent_seq[s.call_id],'dependency_execution_order')
            output=ob['output']
            if s.operation.startswith('github.'):
                require(s.inputs['repository']==REPO,'tool_repository')
                require(output['profile']==authority['execution_profile'],'source_profile')
                if authority['execution_profile']=='fixture_only':require(output==fixture[s.operation.split('.')[1]],'fixture_source_mismatch')
            elif s.operation=='memory.read':require(output==fixture['memory'],'memory_source_mismatch')
            elif s.operation=='file.read':
                require(s.inputs['path'] in authority['files'],'tool_file_scope')
                raw=read_confined(project,s.inputs['path'])
                require(output=={'path':s.inputs['path'],'text':raw.decode(),'sha256':sha(raw)},'file_source_mismatch')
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
                require(receipt is not None and json.loads(receipt[0])==output,'task_receipt')
                require(current==(output['revision'],output['status']),'task_version')
                require(output['status']=='analyzed' and output['task_id']==state['task_id'],'task_status')
        require(all(next(s for s in plan.steps if s.id==i).status=='done' for i in plan.required),'mandatory_steps_incomplete')
        for key,value in state['usage'].items():require(value<=authority['limits'][key],'budget_exceeded')
        if 'ci_alternative' in plan.required:
            ci=next(s for s in plan.steps if s.id=='ci')
            require(ci.status=='superseded' and ci.call_id in errors,'alternative_without_failed_source')
            require(any(b['event']=='replanned' for b in bodies),'missing_replan')
        report=make_report(state['goal'],plan.steps)
        return {'verdict':'VERIFIED','meaning':'local execution and report integrity; not Core acceptance or live truth of fixtures',
                'actual_calls':len(intents),'completed_steps':sum(s.status=='done' for s in plan.steps),
                'profile':authority['execution_profile'],'unverified':report['unverified'],'source_pins':authority['source_pins'],
                'sdk_status':'SDK_NOT_RUN','provider_calls':0}
    except (ValueError,KeyError,TypeError,StopIteration,OSError,sqlite3.Error) as e:
        reason=str(e) if isinstance(e,(IntegrityError,Denied)) else 'verification_contract_error'
        return {'verdict':'NOT_VERIFIED','reason':reason}
