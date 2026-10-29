"""Eight canonical-engine scenarios; SDK is optional and always synthetic/offline."""
import json
import shutil
import subprocess
import sys
from pathlib import Path
from .runtime import Runtime
from .tools import atomic_json
from .artifacts import export, verify_export
from .verifier import verify
from .contracts import digest,canonical
from .sdk import status

PROJECT=Path(__file__).resolve().parents[1]
GOAL='Проанализируй GitHub репозиторий VolodimerT/gpt-max-agent-lab: PR, commits и CI; подготовь отчёт с доказательствами.'


def demos(root:Path,*,sdk_root=None):
    root=root.resolve()
    if root.exists() and any(root.iterdir()):raise ValueError('demo output must be new or empty')
    root.mkdir(parents=True,exist_ok=True)
    summary=[]
    def dispatcher():
        if sdk_root is None:return None
        from .sdk import SDKDispatcher
        return SDKDispatcher(sdk_root)
    def make(name,**kwargs):
        return Runtime(PROJECT,root/'working'/name,root/'anchors'/name,dispatcher=dispatcher(),**kwargs)
    for name,faults in [('1-project-analyst',()),('2-adaptive-planning',('github.ci',))]:
        rt=make(name,faults=faults)
        try:
            rt.create(GOAL,task_id=name);state=rt.run();export(rt,root/name)
            if state['state']!='COMPLETED':raise RuntimeError(name+' did not complete')
            summary.append({'demo':name,'state':state['state'],'calls':state['usage']['calls'],'plan_version':state['plan']['version'],'verification':state['verification']})
        finally:rt.close()
    name='3-crash-recovery';case=root/'process-recovery'
    sdk_args=['--sdk-root',str(sdk_root)] if sdk_root is not None else []
    crash=subprocess.run([sys.executable,'-B','-m','a1.crash_worker',str(case),'after_report',*sdk_args],capture_output=True,text=True,cwd=PROJECT,timeout=30)
    if crash.returncode!=87:raise RuntimeError('fault injection did not kill child: '+crash.stderr)
    atomic_json(root/name/'process-crash.json',{'returncode':crash.returncode,'stdout':crash.stdout,'stderr':crash.stderr})
    rt=Runtime(PROJECT,case/'run',case/'anchors',dispatcher=dispatcher())
    before=rt.store.check();atomic_json(root/name/'checkpoint-before-restart.json',before)
    rt.close()
    restart=subprocess.run([sys.executable,'-B','-m','a1','resume','--run-dir',str(case/'run'),'--anchors',str(case/'anchors'),*sdk_args],capture_output=True,text=True,cwd=PROJECT,timeout=30)
    if restart.returncode!=0:raise RuntimeError('new process resume failed: '+restart.stderr+restart.stdout)
    atomic_json(root/name/'process-restart.json',{'returncode':restart.returncode,'state':json.loads(restart.stdout)['state']})
    rt=Runtime(PROJECT,case/'run',case/'anchors',dispatcher=dispatcher())
    try:
        state=rt.store.check();export(rt,root/name)
        calls=[json.loads(x['body'])['data'] for x in rt.store.events() if json.loads(x['body'])['event']=='tool_intent']
        report_calls=[x for x in calls if x['operation']=='evidence.write']
        if len(report_calls)!=1 or len(list((case/'run/reports').glob('*.json')))!=1:raise RuntimeError('duplicate side effect')
        # Retain recovery anchors outside its exported bundle, just like other cases.
        shutil.copytree(case/'anchors',root/'anchors'/name)
        summary.append({'demo':name,'state':state['state'],'crash_exit':87,'new_process_exit':restart.returncode,'calls_before':before['usage']['calls'],'calls_after':state['usage']['calls'],'report_calls':len(report_calls)})
    finally:rt.close()
    name='4-permission-denial';rt=make(name)
    try:
        rt.create(GOAL,task_id=name);state=rt.deny_proposal('github.merge');export(rt,root/name)
        summary.append({'demo':name,'state':state['state'],'reason':state['reason'],'actual_calls':state['usage']['calls']})
    finally:rt.close()
    name='5-evidence-integrity';rt=make(name)
    try:
        rt.create(GOAL,task_id=name);state=rt.run();export(rt,root/name)
        if verify_export(root/name,root/'anchors'/name,PROJECT)['verdict']!='VERIFIED':raise RuntimeError('clean export invalid')
        results=[]
        for tamper in ('tool_output','checkpoint','source_hash','rehash_transcript'):
            target=root/name/'tampered'/tamper;shutil.copytree(root/name,target,ignore=shutil.ignore_patterns('tampered'))
            if tamper=='tool_output':
                trace=[json.loads(x) for x in (target/'trace.jsonl').read_text().splitlines()]
                next(x for x in trace if x['event']=='tool_observation')['data']['output']['revision']='forged'
                (target/'trace.jsonl').write_text(''.join(canonical(x)+'\n' for x in trace))
            elif tamper in ('checkpoint','source_hash'):
                p=target/'checkpoint.json';value=json.loads(p.read_text())
                if tamper=='checkpoint':value['goal']='forged goal'
                else:value['authority']['source_pins']['fixtures/github.json']='0'*64
                atomic_json(p,value)
            else:
                trace=[json.loads(x) for x in (target/'trace.jsonl').read_text().splitlines()]
                next(x for x in trace if x['event']=='tool_observation')['data']['output']['revision']='forged'
                previous='0'*64
                for x in trace:
                    x['previous']=previous;x.pop('hash');previous=digest(x);x['hash']=previous
                (target/'trace.jsonl').write_text(''.join(canonical(x)+'\n' for x in trace))
            result=verify_export(target,root/'anchors'/name,PROJECT)
            if result['verdict']!='NOT_VERIFIED':raise RuntimeError('tamper accepted')
            results.append({'tamper':tamper,**result})
        atomic_json(root/name/'tamper-results.json',results)
        summary.append({'demo':name,'clean_verdict':state['verification']['verdict'],'tampered_results':results})
    finally:rt.close()
    name='6-secret-rejection';rt=make(name)
    try:
        state=rt.create(GOAL,task_id=name);token='AKIA'+'X'*16
        rt._tools(state).fixture['memory']['context']=token;state=rt.run()
        if state['state']!='BLOCKED':raise RuntimeError('unsafe observation was not blocked')
        if token in '\n'.join(rt.store.db.iterdump()):raise RuntimeError('secret persisted')
        export(rt,root/name)
        summary.append({'demo':name,'state':state['state'],'reason':state['reason'],'synthetic_secret_persisted':False,'result_status':verify(rt.store,PROJECT)['result_status']})
    finally:rt.close()
    name='7-mixed-source-profiles'
    fixture=json.loads((PROJECT/'fixtures/github.json').read_text())
    class ContractTransport:
        def read(self,op):return {**json.loads(canonical(fixture[op])),'profile':'live_read_only','completeness':'UNVERIFIED'}
    rt=Runtime(PROJECT,root/'working'/name,root/'anchors'/name,github=ContractTransport())
    try:
        rt.create(GOAL,task_id=name);state=rt.run();export(rt,root/name)
        source=state['verification']['source_status']
        if source['status']!='MIXED' or source['live_truth']!='UNVERIFIED':raise RuntimeError('mixed profile was hidden')
        summary.append({'demo':name,'state':state['state'],'source_status':source,'transport':'offline synthetic live-shaped contract fixture; no live requests','sdk_status':'SDK_NOT_RUN'})
    finally:rt.close()
    name='8-cancel-revoke-no-replay';cancelled=make(name+'-cancel')
    try:
        cancelled.create(GOAL,task_id=name+'-cancel');cancelled.cancel();first=cancelled.run();second=cancelled.run()
        if first!=second or first['usage']['calls']!=0:raise RuntimeError('cancelled execution replayed')
        export(cancelled,root/name/'cancel')
    finally:cancelled.close()
    rt=None
    def revoke(event,state):
        if event=='tool_observation' and state['usage']['calls']==1:atomic_json(rt.store.anchors/'grants.json',{'permissions':[]})
    rt=make(name+'-revoke',hook=revoke)
    try:
        rt.create(GOAL,task_id=name+'-revoke');first=rt.run();second=rt.run()
        if first['state']!='WAITING_APPROVAL' or second['usage']['calls']!=1:raise RuntimeError('revoked execution replayed')
        export(rt,root/name/'revoke')
    finally:rt.close()
    completed=make('1-project-analyst')
    try:
        before=completed.store.check();after=completed.run()
        if before!=after:raise RuntimeError('completed task reran')
        summary.append({'demo':name,'cancel_state':'CANCELLED','cancel_calls':0,'revoked_state':'WAITING_APPROVAL','revoked_calls':1,'completed_replay_added_calls':0,'owner_actions_confirmed':0})
    finally:completed.close()
    sdk_cases=[]
    for directory in (root/'working').iterdir():
        rt=Runtime(PROJECT,directory,root/'anchors'/directory.name)
        try:
            task=rt.store.check();runs=task.get('sdk',{}).get('runs',[])
            if runs:sdk_cases.append({'scenario':directory.name,'runs':len(runs),'model_calls':sum(r['model_calls'] for r in runs),'function_tool_calls':sum(r['function_tool_calls'] for r in runs),'provider_calls':0})
        finally:rt.close()
    sdk_evidence={'status':'SDK_RUN' if sdk_cases else 'SDK_NOT_RUN','cases':sdk_cases,'real_llm_executed':False,'provider_calls':0,'protected_broker':'SECURITY_HOLD'}
    atomic_json(root/'sdk-status.json',sdk_evidence);atomic_json(root/'summary.json',summary)
    print(canonical({'demo_count':len(summary),'output':str(root),'sdk_status':sdk_evidence['status'],'results':summary}))
    return 0
