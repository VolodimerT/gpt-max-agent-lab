"""Optional real ScriptedModel integration; missing SDK is never simulated.

This seam exercises this runtime through a real SDK function tool. It neither
activates nor imports the protected Broker. Local orchestration remains usable.
"""
import importlib.util
from .contracts import SDK_COMMIT


def status():
    return {'status':'SDK_NOT_RUN','agents_installed':importlib.util.find_spec('agents') is not None,
            'expected_version':'0.24.0','expected_commit':SDK_COMMIT,
            'reason':'No approved prepared pinned SDK runtime; installation in Work prohibited by Lab policy',
            'sdk_calls':[],'provider_calls':0,'protected_broker':'SECURITY_HOLD'}


async def run_prepared(runtime, *, pinned_source_confirmed=False):
    """Host-only entry point for a separately reviewed prepared pinned runtime.

    Caller must attest source/lock verification outside the agent. Not exposed by
    CLI in Work. Tests here do not claim this integration has executed.
    """
    if not pinned_source_confirmed:raise RuntimeError('SDK_NOT_RUN: pinned source not confirmed')
    from agents import Agent, Runner, RunConfig, function_tool, set_tracing_disabled
    from agents.testing import ScriptedModel, ModelStep, function_call, assistant_message
    set_tracing_disabled(True)
    calls=[]
    @function_tool(failure_error_function=None)
    def execute_authorized_plan() -> str:
        """Execute the host-authorized bounded local plan and return observed state."""
        if calls:raise ValueError('single_sdk_entry_only')
        observed=runtime.run();calls.append(observed)
        return observed['state']
    model=ScriptedModel([
        ModelStep(output=[function_call('execute_authorized_plan',{},call_id='a1_scripted_call')]),
        ModelStep(output=[assistant_message('A1_EXECUTION_OBSERVED')])],emit_traces=False)
    agent=Agent(name='A1ScriptedIntegration',model=model,tools=[execute_authorized_plan])
    result=await Runner.run(agent,'Execute only the approved local plan.',max_turns=3,run_config=RunConfig(tracing_disabled=True))
    model.assert_complete()
    if result.final_output!='A1_EXECUTION_OBSERVED' or len(calls)!=1 or len(model.calls)!=2:raise RuntimeError('SDK_observation_mismatch')
    return {'status':'SDK_RUN','scripted_model_calls':len(model.calls),'runtime_state':calls[0]['state'],
            'runtime_verification':calls[0]['verification'],'provider_calls':0}
