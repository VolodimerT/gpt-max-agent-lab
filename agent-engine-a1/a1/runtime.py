"""Policy-owned orchestration. Tools and planner have no authority to mark VERIFIED."""
from __future__ import annotations
import json
import signal
import time
from pathlib import Path
from .contracts import FORMAT, REPO, State, Limits, Denied, SourceError, IntegrityError, canonical, digest, sha, safe, plan_from, error_code,engine_pin
from .tools import SPECS, Tools, atomic_json, read_confined
from .planner import Planner, make_report, goal_spec
from .storage import Store
from .provenance import call_binding,plan_contract

TERMINAL={'COMPLETED','FAILED','CANCELLED','BLOCKED','INDETERMINATE'}

class Runtime:
    def __init__(self,project:Path,run_dir:Path,anchors:Path,*,faults=(),github=None,hook=None,dispatcher=None):
        self.project=project.resolve();self.store=Store(run_dir,anchors)
        self.faults=faults;self.github=github;self.hook=hook;self.tools=None;self.planner=Planner();self.dispatcher=dispatcher

    def close(self):
        if self.tools:self.tools.close()
        self.store.close()

    def _save(self,state,event,data=None):
        previous=self.store.load()
        transitions={
            'CREATED':{'CREATED','PLANNED','BLOCKED'},
            'PLANNED':{'PLANNED','RUNNING','BLOCKED','CANCELLED'},
            'RUNNING':{'RUNNING','WAITING_APPROVAL','VERIFYING','BLOCKED','FAILED','CANCELLED','INDETERMINATE'},
            'WAITING_APPROVAL':{'WAITING_APPROVAL','RUNNING','BLOCKED','CANCELLED'},
            'VERIFYING':{'COMPLETED','FAILED'},
            'INDETERMINATE':{'INDETERMINATE','PLANNED'},
            'BLOCKED':{'CANCELLED'},'FAILED':{'CANCELLED'},'CANCELLED':{'CANCELLED'},'COMPLETED':set(),
        }
        if previous and state['state'] not in transitions[previous['state']]:raise Denied('state_transition')
        state['revision']+=1
        self.store.save(state,event,data)
        if self.hook:self.hook(event,state)
        return state

    def create(self,goal,*,limits=None,permissions=None,task_id='lab_a1_task'):
        with self.store.lock():
            if self.store.load() is not None: raise Denied('task_exists')
            if self.store.anchor_path.exists() or (self.store.anchors/'intent.json').exists():raise IntegrityError('journal_rollback')
            if not isinstance(goal,str) or safe(goal)!=goal: raise Denied('unsafe_goal')
            if not isinstance(task_id,str) or not __import__('re').fullmatch('[a-zA-Z0-9_-]{1,64}',task_id) or safe(task_id)!=task_id: raise Denied('task_id')
            limits=limits or Limits();limits.validate()
            allowed=sorted({x.permission for x in SPECS.values()} if permissions is None else permissions)
            if not set(allowed)<={x.permission for x in SPECS.values()}: raise Denied('unknown_permission')
            pins={p:sha(read_confined(self.project,p)) for p in ('fixtures/github.json','fixtures/project.txt')}
            authority={'format':FORMAT,'repository':REPO,'permissions':allowed,'files':['fixtures/project.txt'],
                       'source_pins':pins,'limits':limits.__dict__,'task_id':task_id,
                       'execution_profile':('contract_fixture' if getattr(self.github,'transport_kind',None)=='contract_fixture' else 'live_read_only') if self.github is not None else 'fixture_only',
                       'transport_kind':getattr(self.github,'transport_kind',None),'workflow':'a2_research' if self.github is not None and hasattr(self.github,'call') else 'a1','goal_hash':digest(goal),'engine_mode':'sdk_scripted' if self.dispatcher is not None else 'local',
                       'sdk_profile':self.dispatcher.profile if self.dispatcher is not None else None,'engine_source_pin':engine_pin()}
            state={'format':FORMAT,'task_id':task_id,'revision':1,'goal':goal,'authority':authority,
                   'state':State.CREATED.value,'plan':None,'plan_history':[],
                   'usage':{'calls':0,'seconds':0.0,'context_bytes':len(goal.encode()),'cost_microusd':0},
                   'verification':None,'reason':None,'inflight':None}
            plan=None;planning_error=None
            try:plan=self.planner.plan(goal,authority)
            except Denied as e:planning_error=e
            self.store.seal_intent(state,plan)
            atomic_json(self.store.anchors/'grants.json',{'permissions':allowed})
            self._save(state,'created',{'planner':'local_policy','provider_calls':0})
            try:
                if planning_error:raise planning_error
                state['plan']=plan.data();state['plan_history']=[plan.data()]
                state['state']=State.PLANNED.value;self._save(state,'planned',{'version':1,'plan_hash':digest(plan.data())})
            except Denied as e:
                state['state']=State.BLOCKED.value;state['reason']=str(e);self._save(state,'blocked',{'reason':str(e)})
            return state

    def _check_sources(self,state):
        self.store.check_intent(state)
        if state['authority']['engine_source_pin']!=engine_pin():raise IntegrityError('engine_source_changed')
        if state['plan'] and (not state['plan_history'] or digest(plan_contract(state['plan']))!=digest(plan_contract(state['plan_history'][-1]))):raise IntegrityError('plan_binding_changed')
        for p,h in state['authority']['source_pins'].items():
            if sha(read_confined(self.project,p))!=h: raise IntegrityError('source_pin_changed')
        if getattr(self.github,'transport_kind',None)!=state['authority'].get('transport_kind'):raise Denied('transport_kind_changed')
        if (self.github is not None)!=(state['authority']['execution_profile'] in ('live_read_only','contract_fixture')): raise Denied('execution_profile_changed')
        if (self.dispatcher is not None)!=(state['authority']['engine_mode']=='sdk_scripted'):raise Denied('dispatcher_profile_changed')
        if self.dispatcher is not None and self.dispatcher.profile!=state['authority']['sdk_profile']:raise Denied('sdk_profile_changed')

    def _authorize(self,state,step):
        self.store.check_intent(state)
        spec=SPECS.get(step.operation)
        if not spec: raise Denied('operation_not_registered')
        spec.validate_input(step.inputs)
        if state['plan']['scope_hash']!=digest(state['authority']): raise Denied('scope_changed')
        if spec.permission not in state['authority']['permissions']: raise Denied('permission_outside_scope')
        grants=json.loads(read_confined(self.store.anchors,'grants.json',16384))['permissions']
        if spec.permission not in grants: raise SourceError('approval_required_or_revoked')
        if step.operation.startswith('github.') and step.inputs['repository']!=state['authority']['repository']: raise Denied('repository_scope')
        if step.operation=='file.read' and step.inputs['path'] not in state['authority']['files']: raise Denied('file_scope')
        return spec

    def _tools(self,state):
        if self.tools is None:
            fixture=json.loads(read_confined(self.project,'fixtures/github.json'))
            self.tools=Tools(self.project,self.store.root,fixture,state['task_id'],github=self.github,faults=self.faults)
        return self.tools

    def run(self):
        with self.store.lock():
            state=self.store.check();self._check_sources(state)
            if state['state'] in TERMINAL:return state
            if state['state']=='WAITING_APPROVAL':state['state']='RUNNING'
            plan=plan_from(state['plan']);plan.validate(SPECS)
            tools=self._tools(state)
            if state['inflight']:
                step=next(s for s in plan.steps if s.id==state['inflight']['step_id'])
                if SPECS[step.operation].effect!='read':
                    state['state']='INDETERMINATE';state['reason']='unknown_effect_no_auto_retry'
                    return self._save(state,'indeterminate',{'call_id':step.call_id})
                step.status='pending';state['inflight']=None;state['plan']=plan.data()
                self._save(state,'read_recovery',{'step_id':step.id,'prior_call_id':step.call_id})
            state['state']='RUNNING';self._save(state,'running')
            while True:
                self._check_sources(state)
                ready=[s for s in plan.steps if s.status=='pending' and all(next(x for x in plan.steps if x.id==d).status=='done' for d in s.depends_on)]
                if not ready:break
                if (self.store.root/'cancel.request').exists():
                    state['state']='CANCELLED';return self._save(state,'cancelled',{'origin':'host_request'})
                step=ready[0]
                if step.operation=='evidence.write':
                    requested=[] if state['authority'].get('workflow')=='a2_research' else goal_spec(state['goal'])['requested_prs']
                    observed=next((s.observation['output']['items'] for s in plan.steps if s.operation=='github.prs' and s.status=='done'),[])
                    if not set(requested)<={p['number'] for p in observed}:
                        state['state']='BLOCKED';state['reason']='requested_pr_data_missing';state['plan']=plan.data()
                        return self._save(state,'blocked',{'requested_prs':requested})
                    step.inputs={'report':make_report(state['goal'],plan.steps)}
                if step.operation=='tasks.set':
                    task=next(x for x in plan.steps if x.id=='task').observation['output']
                    step.inputs['expected_revision']=task['revision']
                try: spec=self._authorize(state,step)
                except SourceError as e:
                    state['state']='WAITING_APPROVAL';state['reason']=str(e);state['plan']=plan.data()
                    return self._save(state,'waiting_approval',{'step_id':step.id})
                except Denied as e:
                    state['state']='BLOCKED';state['reason']=str(e);state['plan']=plan.data()
                    return self._save(state,'denied',{'operation':step.operation,'reason':str(e)})
                usage=state['usage'];limits=state['authority']['limits']
                reason=next((name for name,used,limit in [('calls',usage['calls'],limits['calls']),('seconds',usage['seconds'],limits['seconds']),('context_bytes',usage['context_bytes'],limits['context_bytes'])] if used>=limit),None)
                if usage['context_bytes']+len(canonical(step.inputs).encode())>limits['context_bytes']:reason='context_bytes'
                if spec.cost_microusd+usage['cost_microusd']>limits['cost_microusd']:reason='cost_microusd'
                if reason:
                    state['state']='BLOCKED';state['reason']='budget_'+reason;state['plan']=plan.data()
                    return self._save(state,'budget_exhausted',{'dimension':reason})
                step.attempt+=1;step.call_id=digest({'task':state['task_id'],'intent_hash':state['intent_hash'],'step':step.id,'attempt':step.attempt,'inputs':step.inputs,'scope_hash':digest(state['authority'])})[:32]
                step.status='running';reserve=min(15.0,limits['seconds']-usage['seconds'])
                usage['context_bytes']+=len(canonical(step.inputs).encode())
                usage['calls']+=1;usage['seconds']+=reserve;usage['cost_microusd']+=spec.cost_microusd
                state['inflight']={'step_id':step.id,'call_id':step.call_id};state['plan']=plan.data()
                binding=call_binding(state,plan,step,step.call_id)
                self._save(state,'tool_intent',{'step_id':step.id,'call_id':step.call_id,'operation':step.operation,'inputs':step.inputs,'binding':binding})
                tools.set_binding(binding)
                started=time.monotonic();error=None;output=None;dispatch_started=False
                def timeout(signum,frame):raise TimeoutError('tool_timeout')
                old_handler=signal.signal(signal.SIGALRM,timeout);signal.setitimer(signal.ITIMER_REAL,reserve)
                try:
                    self._authorize(state,step)
                    self._check_sources(state)
                    if (self.store.root/'cancel.request').exists():raise Denied('cancel_requested')
                    dispatch_started=True
                    output=tools.invoke(step.operation,step.inputs,step.call_id) if self.dispatcher is None else self.dispatcher.invoke(self,state,plan,step,tools)
                    self._check_sources(state)
                    self._authorize(state,step)
                    if (self.store.root/'cancel.request').exists():raise Denied('cancel_requested')
                    if self.hook:self.hook('effect_before_checkpoint',state)
                except (SourceError,Denied,TimeoutError,IntegrityError) as e: error=type(e)(error_code(e))
                except Exception: error=SourceError('tool_internal_error')
                finally:
                    signal.setitimer(signal.ITIMER_REAL,0);signal.signal(signal.SIGALRM,old_handler)
                usage['seconds']=max(0.0,usage['seconds']-reserve)+min(reserve,time.monotonic()-started)
                if self.dispatcher is not None and self.dispatcher.last_evidence is not None:
                    state.setdefault('sdk',{'runs':[],'provider_calls':0})['runs'].append(self.dispatcher.last_evidence)
                    self._save(state,'sdk_turn',self.dispatcher.last_evidence)
                if error:
                    known_denial=isinstance(error,Denied) and str(error) in {
                        'task_version_conflict','task_idempotency_conflict','task_status_scope',
                        'evidence_idempotency_conflict','write_directory_symlink','input_contract','input_type','unsafe_input','sdk_pre_dispatch_denied'}
                    unknown_effect=spec.effect!='read' and dispatch_started and not known_denial
                    step.status='failed';state['inflight']=state['inflight'] if unknown_effect else None
                    step.observation={'error':str(error),'output':None,'output_hash':digest(None)}
                    if unknown_effect:
                        state['state']='INDETERMINATE';state['reason']='unknown_effect_no_auto_retry'
                    elif isinstance(error,SourceError) and self.planner.replan(plan,step):
                        state['plan_history'].append(plan.data());state['plan']=plan.data()
                        self._save(state,'tool_error',{'step_id':step.id,'call_id':step.call_id,'error':str(error)})
                        self._save(state,'replanned',{'version':plan.version,'reason':plan.reason,'plan_hash':digest(plan.data())});continue
                    else:state['state']='CANCELLED' if str(error)=='cancel_requested' else 'BLOCKED' if isinstance(error,Denied) else 'FAILED';state['reason']=str(error)
                    state['plan']=plan.data()
                    return self._save(state,'tool_error',{'step_id':step.id,'call_id':step.call_id,'error':str(error)})
                step.status='done';step.observation={'output':output,'output_hash':digest(output)}
                usage['context_bytes']+=len(canonical(output).encode());state['inflight']=None;state['plan']=plan.data()
                self._save(state,'tool_observation',{'step_id':step.id,'call_id':step.call_id,'operation':step.operation,'output':output,'output_hash':digest(output)})
                if state['authority'].get('workflow')=='a2_research' and self.planner.expand(plan):
                    history=plan.data()
                    for entry in history['steps']:
                        entry.update(observation=None,call_id=None,status='pending',attempt=0)
                    state['plan_history'].append(history);state['plan']=plan.data()
                    self._save(state,'replanned',{'version':plan.version,'reason':plan.reason,'plan_hash':digest(plan.data())})
                if usage['context_bytes']>limits['context_bytes']:
                    state['state']='BLOCKED';state['reason']='budget_context_bytes'
                    return self._save(state,'budget_exhausted',{'dimension':'context_bytes'})
            if not all(next(s for s in plan.steps if s.id==i).status=='done' for i in plan.required):
                state['state']='BLOCKED';state['reason']='mandatory_steps_incomplete';return self._save(state,'blocked')
            state['state']='VERIFYING';self._save(state,'verifying')
            from .verifier import verify
            result=verify(self.store,self.project)
            state['verification']=result;state['state']='COMPLETED' if result['verdict']=='VERIFIED' else 'FAILED'
            return self._save(state,'result',result)

    def cancel(self):
        with self.store.lock():
            state=self.store.check()
            if state['state']=='COMPLETED':raise Denied('already_completed')
            if state['inflight'] and SPECS[next(s['operation'] for s in state['plan']['steps'] if s['id']==state['inflight']['step_id'])].effect!='read':
                state['state']='INDETERMINATE';state['reason']='cancel_unknown_effect'
            else:state['state']='CANCELLED'
            return self._save(state,'cancelled')

    def manual_resume(self,call_id,decision):
        with self.store.lock():
            state=self.store.check();self._check_sources(state)
            if state['state']!='INDETERMINATE' or state['inflight'] is None or state['inflight']['call_id']!=call_id: raise Denied('manual_resume_identity')
            plan=plan_from(state['plan']);step=next(s for s in plan.steps if s.call_id==call_id)
            self._authorize(state,step)
            self._tools(state).set_binding(call_binding(state,plan,step,call_id))
            if decision!='accept_local_receipt': raise Denied('manual_retry_forbidden')
            output=self._tools(state).reconcile(step.operation,call_id)
            if output is None:raise Denied('manual_evidence_missing')
            if step.operation=='evidence.write':
                content=json.loads((self.store.root/output['path']).read_text())
                if content!={'format':'gptmax.a1.report.v1','idempotency_key':call_id,'report':step.inputs['report']}:raise Denied('manual_report_mismatch')
            if step.operation=='tasks.set' and (output['status']!=step.inputs['status'] or output['revision']!=step.inputs['expected_revision']+1):raise Denied('manual_task_mismatch')
            SPECS[step.operation].validate_output(output)
            step.status='done';step.observation={'output':output,'output_hash':digest(output)}
            state['usage']['context_bytes']+=len(canonical(output).encode())
            state['plan']=plan.data();state['inflight']=None;state['state']='PLANNED';state['reason']=None
            return self._save(state,'manual_reconciliation',{'step_id':step.id,'call_id':call_id,'operation':step.operation,'output':output,'output_hash':digest(output),'operator_decision':decision})

    def deny_proposal(self,operation):
        """Record a planner's denied request without allocating an execution identity."""
        with self.store.lock():
            state=self.store.check()
            if state['state'] in TERMINAL:raise Denied('terminal_task')
            if operation in SPECS:raise Denied('use_runtime_for_registered_operation')
            if safe(operation)!=operation:raise Denied('unsafe_operation')
            state['state']='BLOCKED';state['reason']='operation_not_registered'
            return self._save(state,'denied',{'operation':operation,'reason':'operation_not_registered','tool_invoked':False})
