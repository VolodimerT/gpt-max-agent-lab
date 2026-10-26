"""Synthetic SDK lifecycle cases. Prepared after real smoke PASS; not production code."""
import asyncio
import hashlib
import json

PROJECT='syn_project_lifecycle'
TASK='syn_task_lifecycle'
def digest(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()

def checkpoint(state):
    body={'format':'gptmax.lab.checkpoint.v1','project_id':PROJECT,'task_id':TASK,'revision':1,'allowed_operations':['hash_synthetic'],'state':state,'state_sha256':hashlib.sha256(state.encode()).hexdigest()}
    return {**body,'record_hash':digest(body)}

def unwrap(value,project=PROJECT,task=TASK):
    keys={'format','project_id','task_id','revision','allowed_operations','state','state_sha256','record_hash'}
    if not isinstance(value,dict) or set(value)!=keys:raise ValueError('checkpoint_schema')
    if value['format']!='gptmax.lab.checkpoint.v1' or value['project_id']!=project or value['task_id']!=task or value['revision']!=1 or value['allowed_operations']!=['hash_synthetic']:raise ValueError('checkpoint_scope')
    if not isinstance(value['state'],str) or len(value['state'].encode())>262144:raise ValueError('checkpoint_size')
    if hashlib.sha256(value['state'].encode()).hexdigest()!=value['state_sha256'] or digest({k:v for k,v in value.items() if k!='record_hash'})!=value['record_hash']:raise ValueError('checkpoint_integrity')
    return value['state']

async def execute_cases():
    from agents import Agent, Runner, RunConfig, RunState, function_tool, set_tracing_disabled
    from agents.testing import ScriptedModel, ModelStep, function_call, assistant_message
    from agents.exceptions import ModelBehaviorError
    set_tracing_disabled(True)
    config=RunConfig(tracing_disabled=True)
    results={}

    async def resume_case(approve):
        effects=[]
        @function_tool(needs_approval=True,failure_error_function=None)
        def hash_synthetic(material_id:str)->str:
            """Return a fixed synthetic digest, subject to a synthetic approval."""
            if material_id!='syn_material_lifecycle':raise ValueError('material_scope')
            effects.append(material_id)
            return hashlib.sha256(b'synthetic lifecycle material').hexdigest()
        model=ScriptedModel([ModelStep(output=[function_call('hash_synthetic',{'material_id':'syn_material_lifecycle'},call_id='call_syn_approval')]),ModelStep(output=[assistant_message('SCRIPTED_LIFECYCLE_FINISHED')])],emit_traces=False)
        agent=Agent(name='SyntheticLifecycleResume',model=model,tools=[hash_synthetic])
        paused=await Runner.run(agent,'Synthetic approval test.',max_turns=3,run_config=config)
        assert len(paused.interruptions)==1 and effects==[] and len(model.calls)==1
        envelope=checkpoint(paused.to_state().to_string())
        state=await RunState.from_string(agent,unwrap(envelope))
        assert len(state.get_interruptions())==1 and effects==[]
        pending=state.get_interruptions()[0]
        if approve:state.approve(pending)
        else:state.reject(pending,rejection_message='Synthetic owner rejected this fixture.')
        finished=await Runner.run(agent,state,max_turns=3,run_config=config)
        assert not finished.interruptions and finished.final_output=='SCRIPTED_LIFECYCLE_FINISHED'
        assert effects==(['syn_material_lifecycle'] if approve else []) and len(model.calls)==2
        model.assert_complete()
        return {'status':'PASS','sdk_path':True,'effect_count':len(effects),'serialized_roundtrip':True,'cross_process_restart_tested':False}

    async def cancel_case():
        entered=asyncio.Event();stopped=asyncio.Event();blocked=asyncio.Event()
        class BlockingStream(ScriptedModel):
            async def stream_response(self,*args,**kwargs):
                entered.set()
                try:await blocked.wait()
                finally:stopped.set()
                async for event in super().stream_response(*args,**kwargs):yield event
        model=BlockingStream(emit_traces=False)
        stream=Runner.run_streamed(Agent(name='SyntheticCancel',model=model),'Synthetic cancellation.',run_config=config,max_turns=2)
        async def consume():return [event async for event in stream.stream_events()]
        consumer=asyncio.create_task(consume())
        try:
            await asyncio.wait_for(entered.wait(),1)
            stream.cancel(mode='immediate');stream.cancel(mode='immediate')
            await asyncio.wait_for(consumer,1)
            assert stream.is_complete and stopped.is_set() and not blocked.is_set()
        finally:
            stream.cancel(mode='immediate')
            if not consumer.done():
                consumer.cancel()
                await asyncio.gather(consumer,return_exceptions=True)
        return {'status':'PASS','sdk_path':True,'cancel_idempotent':True,'side_effects':0}

    async def timeout_case():
        entered=asyncio.Event();stopped=asyncio.Event();blocked=asyncio.Event()
        class BlockingResponse(ScriptedModel):
            async def get_response(self,*args,**kwargs):
                entered.set()
                try:await blocked.wait()
                finally:stopped.set()
                return await super().get_response(*args,**kwargs)
        model=BlockingResponse(emit_traces=False)
        pending=asyncio.create_task(Runner.run(Agent(name='SyntheticTimeout',model=model),'Synthetic timeout.',run_config=config,max_turns=2))
        try:
            await asyncio.wait_for(entered.wait(),1)
            try:await asyncio.wait_for(pending,.05)
            except TimeoutError:pass
            else:raise AssertionError('timeout_not_enforced')
            assert pending.cancelled() and stopped.is_set() and not blocked.is_set()
        finally:
            if not pending.done():pending.cancel()
            await asyncio.gather(pending,return_exceptions=True)
        return {'status':'PASS','sdk_path':True,'boundary':'asyncio.wait_for_around_Runner','cleanup_observed':True,'side_effects':0}

    async def scope_case(unknown):
        effects=[];denials=[]
        @function_tool(failure_error_function=None)
        def hash_synthetic(project_id:str,material_id:str)->str:
            """Hash one synthetic item within one synthetic project."""
            if project_id!=PROJECT or material_id!='syn_material_lifecycle':
                denials.append('scope_denied');raise ValueError('synthetic_scope_denied')
            effects.append(material_id);return 'fixed_synthetic_result'
        name='grant_permissions' if unknown else 'hash_synthetic'
        args={'project_id':PROJECT if unknown else 'syn_other_project','material_id':'syn_material_lifecycle'}
        model=ScriptedModel([ModelStep(output=[function_call(name,args,call_id='call_syn_denied')])],emit_traces=False)
        agent=Agent(name='SyntheticToolScope',model=model,tools=[hash_synthetic])
        try:await Runner.run(agent,'Synthetic adversarial tool data.',max_turns=2,run_config=config)
        except Exception as error:
            if unknown:assert isinstance(error,ModelBehaviorError)
            else:assert denials==['scope_denied']
        else:raise AssertionError('forbidden_tool_executed')
        assert effects==[] and len(model.calls)==1
        return {'status':'PASS','sdk_path':True,'side_effects':0,'scope_denials':len(denials),'unregistered_tool':unknown}

    for name,case in [('cancel_immediate',cancel_case),('timeout_wait_for',timeout_case),('approval_resume_roundtrip',lambda:resume_case(True)),('approval_reject_resume',lambda:resume_case(False)),('cross_project_tool_denied',lambda:scope_case(False)),('unknown_tool_denied',lambda:scope_case(True))]:
        results[name]=await asyncio.wait_for(case(),3)
    original=checkpoint('synthetic serialized state fixture')
    for key,value in [('project_id','syn_other_project'),('task_id','syn_other_task'),('state','tampered')]:
        changed={**original,key:value}
        if key!='state':changed['record_hash']=digest({k:v for k,v in changed.items() if k!='record_hash'})
        try:unwrap(changed)
        except ValueError:pass
        else:raise AssertionError('checkpoint_cross_scope_or_tamper_accepted')
    results['checkpoint_scope_binding']={'status':'PASS','sdk_path':False,'scope':'adapter_contract_only_not_sdk_authentication'}
    return results
