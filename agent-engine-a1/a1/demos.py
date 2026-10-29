"""Five end-to-end demonstrations, with real subprocess crash/restart."""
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


def demos(root:Path):
    root=root.resolve()
    if root.exists() and any(root.iterdir()):raise ValueError('demo output must be new or empty')
    root.mkdir(parents=True,exist_ok=True)
    summary=[]
    def make(name,**kwargs):
        return Runtime(PROJECT,root/'working'/name,root/'anchors'/name,**kwargs)
    for name,faults in [('1-project-analyst',()),('2-adaptive-planning',('github.ci',))]:
        rt=make(name,faults=faults)
        try:
            rt.create(GOAL,task_id=name);state=rt.run();export(rt,root/name)
            if state['state']!='COMPLETED':raise RuntimeError(name+' did not complete')
            summary.append({'demo':name,'state':state['state'],'calls':state['usage']['calls'],'plan_version':state['plan']['version'],'verification':state['verification']})
        finally:rt.close()
    name='3-crash-recovery';case=root/'process-recovery'
    crash=subprocess.run([sys.executable,'-m','a1.crash_worker',str(case),'after_report'],capture_output=True,text=True,cwd=PROJECT,timeout=20)
    if crash.returncode!=87:raise RuntimeError('fault injection did not kill child: '+crash.stderr)
    atomic_json(root/name/'process-crash.json',{'returncode':crash.returncode,'stdout':crash.stdout,'stderr':crash.stderr})
    rt=Runtime(PROJECT,case/'run',case/'anchors')
    before=rt.store.check();atomic_json(root/name/'checkpoint-before-restart.json',before)
    rt.close()
    restart=subprocess.run([sys.executable,'-m','a1','resume','--run-dir',str(case/'run'),'--anchors',str(case/'anchors')],capture_output=True,text=True,cwd=PROJECT,timeout=20)
    if restart.returncode!=0:raise RuntimeError('new process resume failed: '+restart.stderr+restart.stdout)
    atomic_json(root/name/'process-restart.json',{'returncode':restart.returncode,'state':json.loads(restart.stdout)['state']})
    rt=Runtime(PROJECT,case/'run',case/'anchors')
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
    atomic_json(root/'sdk-status.json',status());atomic_json(root/'summary.json',summary)
    print(canonical({'demo_count':len(summary),'output':str(root),'sdk_status':'SDK_NOT_RUN','results':summary}))
    return 0
