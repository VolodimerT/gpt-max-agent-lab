"""Host-only synthetic profile dispatches the existing canonical Runtime."""
import json,os,subprocess,sys,time
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'agent-engine-a1'))
from a1.runtime import Runtime
from a1.github_trusted import TrustedGitHub
from a1.research_demo import ContractTransport
from a1.tools import atomic_json
from a1.contracts import IntegrityError
PROJECT=Path(__file__).resolve().parents[1]/'agent-engine-a1'
class LabExecutor:
 def __init__(self,root):self.root=Path(root).resolve();self.root.mkdir(parents=True,exist_ok=True)
 def runtime(self,mid,hook=None):
  if len(mid)!=32 or set(mid)-set('0123456789abcdef'):raise ValueError('mission_id')
  return Runtime(PROJECT,self.root/mid/'run',self.root/mid/'anchors',github=TrustedGitHub(ContractTransport(),authorized=True,transport_kind='contract_fixture'),hook=hook)
 def create(self,mid,goal):
  r=self.runtime(mid)
  try:return r.create(goal,task_id=mid)
  finally:r.close()
 def start(self,mid):
  # No transport/provider/shell arguments can come from the agent or request.
  p=subprocess.Popen([sys.executable,'-B',str(Path(__file__).resolve()),str(self.root),mid],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,start_new_session=True)
  return p.pid
 def execute(self,mid,hook=None,entry_timeout=5):
  # A read-only status snapshot can briefly hold the canonical lock at startup.
  # Wait only BEFORE the first runtime event; never retry a begun/unknown execution.
  entered=False;deadline=time.monotonic()+entry_timeout
  def boundary(event,state):
   nonlocal entered
   entered=True
   if hook:hook(event,state)
  r=self.runtime(mid,boundary)
  try:
   while True:
    try:return r.run()
    except IntegrityError as error:
     if entered or str(error)!='executor_busy' or time.monotonic()>=deadline:raise
     time.sleep(.025)
  finally:r.close()
 def cancel(self,mid):
  atomic_json(self.root/mid/'run/cancel.request',{'origin':'LAB_OWNER_CANCEL'})
  r=self.runtime(mid)
  try:
   try:r.cancel() # canonical cancellation can fence a stopped/source-drifted task
   except IntegrityError as error:
    if str(error)!='executor_busy':raise
  finally:r.close()
 def snapshot(self,mid):
  r=self.runtime(mid)
  try:
   try:
    with r.store.lock():
     state=r.store.check()
     from a1.verifier import verify
     verification=verify(r.store,PROJECT) if state['state']=='COMPLETED' else None
     if state['state']=='COMPLETED' and verification['verdict']!='VERIFIED':raise IntegrityError('final_result_not_verified')
     report=None
     if state['state']=='COMPLETED':
      step=next(s for s in state['plan']['steps'] if s['operation']=='evidence.write');report=json.loads((r.store.root/step['observation']['output']['path']).read_text())['report']
     view=self.view(state,report)
     if state['state']=='RUNNING':view['state']='RECOVERY_REQUIRED';view['reason']='Writer absent; explicit approved LAB resume required'
     return view
   except IntegrityError as e:
    if str(e)!='executor_busy':return {'state':'QUARANTINED','reason':str(e),'verification':'BLOCKED','executor':'SYNTHETIC_LAB','report':None,'evidence':[]}
    path=self.root/mid/'progress.json'
    if path.exists():
     data=json.loads(path.read_text());data['state']='RUNNING';data['verification']='UNVERIFIED';data['report']=None;return data
    return {'state':'RUNNING','verification':'UNVERIFIED','executor':'SYNTHETIC_LAB'}
  finally:r.close()
 def view(self,state,report=None):
  return {'state':state['state'],'plan':state['plan'],'usage':state['usage'],'limits':state['authority']['limits'],'current_step':state['inflight'],'executor':'SYNTHETIC_LAB','verification':'VERIFIED' if state['state']=='COMPLETED' else 'UNVERIFIED','reason':state.get('reason'),'report':report,'evidence':[{'step':s['id'],'operation':s['operation'],'receipt':s['call_id'],'source':s['observation']['output'].get('provenance')} for s in state['plan']['steps'] if s['status']=='done' and s.get('observation') and s['observation'].get('output')]}
if __name__=='__main__':
 executor=LabExecutor(sys.argv[1]);mid=sys.argv[2]
 def hook(event,state):
  if event in ('tool_intent','tool_observation','running','replanned'):
   atomic_json(executor.root/mid/'progress.json',executor.view(state))
   if event=='tool_observation':time.sleep(.08)
 executor.execute(mid,hook)
