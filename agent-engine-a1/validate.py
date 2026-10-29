"""Reproduce local tests, optimized verifier checks and five demos; no installation/network."""
import argparse
import hashlib
import json
import subprocess
import sys
from pathlib import Path

ROOT=Path(__file__).resolve().parent

def main():
    p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);a=p.parse_args()
    output=a.output.resolve()
    if output.exists() and any(output.iterdir()):p.error('output must be new or empty')
    output.mkdir(parents=True,exist_ok=True);records=[]
    def run(name,args,expected=0):
        result=subprocess.run(args,cwd=ROOT,capture_output=True,text=True,timeout=60)
        log=output/(name+'.log');log.write_text(result.stdout+result.stderr)
        records.append({'name':name,'argv':args,'exit_code':result.returncode,'expected_exit':expected,'log_sha256':hashlib.sha256(log.read_bytes()).hexdigest()})
        if result.returncode!=expected:raise RuntimeError(name+' failed; see '+str(log))
    run('tests',[sys.executable,'-m','unittest','discover','-s','tests','-v'])
    run('tests-optimized',[sys.executable,'-O','-m','unittest','discover','-s','tests','-v'])
    run('demos',[sys.executable,'-m','a1','demo','--output',str(output/'demos')])
    for case in ('1-project-analyst','2-adaptive-planning','3-crash-recovery','5-evidence-integrity'):
        run('verify-'+case,[sys.executable,'-O','-m','a1','verify-export','--output',str(output/'demos'/case),'--anchors',str(output/'demos/anchors'/case)])
    run('verify-denial',[sys.executable,'-m','a1','verify-export','--output',str(output/'demos/4-permission-denial'),'--anchors',str(output/'demos/anchors/4-permission-denial')],4)
    run('sdk-status',[sys.executable,'-m','a1','sdk-status'])
    (output/'commands.json').write_text(json.dumps(records,indent=2)+'\n')
    print(json.dumps({'validation':'PASS','commands':len(records),'output':str(output),'sdk':'SDK_NOT_RUN'}))
if __name__=='__main__':main()
