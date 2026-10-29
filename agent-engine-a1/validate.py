"""Reproduce the canonical engine checks; optional real offline SDK, no installation."""
import argparse
import hashlib
import json
import subprocess
import sys
import os
from pathlib import Path

ROOT=Path(__file__).resolve().parent
from a1.contracts import safe,Denied

def main():
    p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);p.add_argument('--sdk-root',type=Path);a=p.parse_args()
    output=a.output.resolve()
    if output.exists() and any(output.iterdir()):p.error('output must be new or empty')
    output.mkdir(parents=True,exist_ok=True);records=[]
    def run(name,args,expected=0):
        environment=os.environ.copy()
        if a.sdk_root:environment['A1_SDK_ROOT']=str(a.sdk_root)
        environment['PYTHONDONTWRITEBYTECODE']='1'
        result=subprocess.run(args,cwd=ROOT,env=environment,capture_output=True,text=True,timeout=120)
        raw=result.stdout+result.stderr;lines=[]
        for line in raw.splitlines(keepends=True):
            try:lines.append(safe(line))
            except Denied:lines.append('[REDACTED_OVERSIZE_LOG_LINE]\n')
        text=''.join(lines);log=output/(name+'.log');log.write_text(text)
        records.append({'name':name,'argv':args,'exit_code':result.returncode,'expected_exit':expected,'log_sha256':hashlib.sha256(log.read_bytes()).hexdigest(),'log_redacted':text!=raw})
        (output/'commands.json').write_text(json.dumps(records,indent=2)+'\n')
        if result.returncode!=expected:raise RuntimeError(name+' failed; see '+str(log))
    run('tests',[sys.executable,'-B','-m','unittest','discover','-s','tests','-v'])
    run('tests-optimized',[sys.executable,'-B','-O','-m','unittest','discover','-s','tests','-v'])
    if a.sdk_root:run('tests-sdk',[sys.executable,'-B','-m','unittest','discover','-s','tests_sdk','-v'])
    sdk_args=['--sdk-root',str(a.sdk_root)] if a.sdk_root else []
    run('demos',[sys.executable,'-B','-m','a1','demo','--output',str(output/'demos'),*sdk_args])
    for case in ('1-project-analyst','2-adaptive-planning','3-crash-recovery','5-evidence-integrity','7-mixed-source-profiles'):
        run('verify-'+case,[sys.executable,'-O','-m','a1','verify-export','--output',str(output/'demos'/case),'--anchors',str(output/'demos/anchors'/case)])
    run('verify-denial',[sys.executable,'-m','a1','verify-export','--output',str(output/'demos/4-permission-denial'),'--anchors',str(output/'demos/anchors/4-permission-denial')],4)
    run('verify-secret',[sys.executable,'-m','a1','verify-export','--output',str(output/'demos/6-secret-rejection'),'--anchors',str(output/'demos/anchors/6-secret-rejection')],4)
    for suffix in ('cancel','revoke'):
        run('verify-'+suffix,[sys.executable,'-m','a1','verify-export','--output',str(output/'demos/8-cancel-revoke-no-replay'/suffix),'--anchors',str(output/'demos/anchors'/('8-cancel-revoke-no-replay-'+suffix))],4)
    run('checkpoint-only',[sys.executable,'-m','a1','checkpoint','--run-dir',str(output/'demos/working/4-permission-denial'),'--anchors',str(output/'demos/anchors/4-permission-denial')])
    run('sdk-status',[sys.executable,'-m','a1','sdk-status'])
    (output/'commands.json').write_text(json.dumps(records,indent=2)+'\n')
    sdk=json.loads((output/'demos/sdk-status.json').read_text())['status']
    print(json.dumps({'validation':'PASS','commands':len(records),'output':str(output),'sdk':sdk}))
if __name__=='__main__':main()
