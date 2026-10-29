"""Reproducible offline A2 scenarios; no live port/provider/target code execution."""
import argparse,json,os,subprocess,sys
from pathlib import Path
from a1.contracts import REPO
from a1.runtime import Runtime
from a1.github_trusted import TrustedGitHub
from a1.research_demo import ContractTransport,run
from a1.artifacts import export
from a1.tools import atomic_json
ROOT=Path(__file__).resolve().parent

def worker(output,crash=False):
 port=ContractTransport();adapter=TrustedGitHub(port,authorized=True,transport_kind='contract_fixture')
 def hook(event,state):
  if crash and event=='tool_observation':os._exit(87)
 r=Runtime(ROOT,output/'run',output/'anchors',github=adapter,hook=hook)
 try:
  if crash:r.create('Review GitHub repository '+REPO)
  state=r.run();export(r,output/'export');atomic_json(output/'result.json',{'state':state['state'],'calls':state['usage']['calls'],'live_status':'LIVE_NOT_CONNECTED'})
  return state
 finally:r.close()

def main(output):
 output.mkdir(parents=True,exist_ok=False);results=[]
 for name,fault,expected in [('repository-multiple-pr-heads-ci',None,'COMPLETED'),('changed-head','head','FAILED'),('pagination','pagination','FAILED'),('http403','403','FAILED'),('http429','429','FAILED'),('prompt-injection','injection','COMPLETED'),('secret','secret','BLOCKED'),('syntax-reproduction','syntax','COMPLETED')]:
  state=run(output/name,fault)
  if state['state']!=expected:raise RuntimeError('unexpected_scenario_state:'+name)
  results.append({'scenario':name,'state':state['state'],'reason':state['reason'],'calls':state['usage']['calls']})
 crash=output/'crash-recovery';crash.mkdir()
 first=subprocess.run([sys.executable,'-B',__file__,'--worker-crash','--output',str(crash)],cwd=ROOT,capture_output=True)
 if first.returncode!=87:raise RuntimeError('crash_injection_failed')
 second=subprocess.run([sys.executable,'-B',__file__,'--worker-resume','--output',str(crash)],cwd=ROOT,capture_output=True)
 atomic_json(crash/'processes.json',{'crash_exit':first.returncode,'new_process_exit':second.returncode})
 if second.returncode!=0:raise RuntimeError('new_process_recovery_failed')
 recovered=json.loads((crash/'result.json').read_text())
 if recovered['state']!='COMPLETED' or recovered['calls']!=16:raise RuntimeError('recovery_or_replay')
 results.append({'scenario':'crash-new-process','state':recovered['state'],'calls':recovered['calls'],'crash_exit':87})
 for mode in ('cancel','revoke'):
  target=output/mode;target.mkdir();port=ContractTransport();adapter=TrustedGitHub(port,authorized=True,transport_kind='contract_fixture')
  def hook(event,state):
   if event=='tool_observation':
    if mode=='cancel':(target/'run/cancel.request').write_text('host cancellation')
    else:atomic_json(target/'anchors/grants.json',{'permissions':[]})
  r=Runtime(ROOT,target/'run',target/'anchors',github=adapter,hook=hook)
  try:
   r.create('Review GitHub repository '+REPO);state=r.run();export(r,target/'export')
   expected='CANCELLED' if mode=='cancel' else 'WAITING_APPROVAL'
   if state['state']!=expected or state['usage']['calls']!=1:raise RuntimeError('cancellation_revocation_failed')
   results.append({'scenario':mode,'state':state['state'],'calls':state['usage']['calls']})
  finally:r.close()
 atomic_json(output/'summary.json',{'result':'PASS','live_status':'LIVE_NOT_CONNECTED','transport':'contract_fixture','scenarios':results,'provider_calls':0})
 print(json.dumps({'result':'PASS','scenarios':len(results),'live_status':'LIVE_NOT_CONNECTED'}))

if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--output',type=Path,required=True);parser.add_argument('--worker-crash',action='store_true');parser.add_argument('--worker-resume',action='store_true');args=parser.parse_args()
 if args.worker_crash or args.worker_resume:worker(args.output,args.worker_crash)
 else:main(args.output)
