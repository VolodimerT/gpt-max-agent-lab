"""Durable LAB control adapter. No executor, real grant or Core mutation."""
import hashlib,json,secrets,sqlite3,time,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'agent-engine-a1'))
from a1.planner import Planner
from a1.contracts import digest,ensure_safe,REPO,engine_pin,IntegrityError
HEAD='de4b2682410d4f17b4c4f03e48f582e7e05b4918'
class Refused(Exception):
 def __init__(self,code,status=400):self.code=code;self.status=status
class Control:
 def __init__(self,path,clock=time.time,lab_executor=None,lab_monitor=None):
  self.lab_executor=lab_executor;self.lab_monitor=lab_monitor or lab_executor
  self.clock=clock;self.db=sqlite3.connect(path,check_same_thread=False);self.db.row_factory=sqlite3.Row
  self.db.executescript('CREATE TABLE IF NOT EXISTS missions(id TEXT PRIMARY KEY,actor TEXT,project TEXT,body TEXT); CREATE TABLE IF NOT EXISTS requests(actor TEXT,project TEXT,key TEXT,hash TEXT,body TEXT, PRIMARY KEY(actor,project,key)); CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,mission TEXT,operation TEXT,at REAL,result TEXT);');self.db.commit()
 def call(self,operation,args,actor='lab-owner',csrf_valid=True):
  if type(args) is not dict:raise Refused('invalid_request')
  if actor!='lab-owner' or args.get('project_id')!='lab-project':raise Refused('project_acl',403)
  write=operation in ('agent.plan','agent.request_approval','agent.run','agent.cancel')
  if write and not csrf_valid:raise Refused('csrf',403)
  if operation not in ('agent.plan','agent.request_approval','agent.run','agent.status','agent.cancel','agent.results','agent.evidence'):raise Refused('operation_not_allowed')
  ensure_safe(args);key=args.get('idempotency_key');fingerprint=digest({'operation':operation,'args':args})
  if write and (not isinstance(key,str) or not 8<=len(key)<=80):raise Refused('idempotency_required')
  with self.db:
   self.db.execute('BEGIN IMMEDIATE')
   if write:
    old=self.db.execute('SELECT * FROM requests WHERE actor=? AND project=? AND key=?',(actor,args['project_id'],key)).fetchone()
    if old:
     if old['hash']!=fingerprint:raise Refused('idempotency_conflict',409)
     cached=json.loads(old['body'])
     current=self.db.execute('SELECT body FROM missions WHERE id=?',(cached['id'],)).fetchone()
     if not current or json.loads(current['body'])['revision']!=cached['revision']:raise Refused('stale_idempotent_response',409)
     return cached
   if operation=='agent.plan':
    goal=args.get('goal');ensure_safe(goal)
    plan=Planner().plan(goal,{'workflow':'a2_research','repository':REPO,'profile':'LAB'})
    mid=secrets.token_hex(16);m={'id':mid,'actor':actor,'project_id':args['project_id'],'goal':goal,'revision':1,'head':HEAD,'engine_source_pin':engine_pin(),'plan':plan.data(),'plan_hash':digest(plan.data()),'state':'PLANNED','approval':None,'history':[],'executor':'NOT_CONNECTED','mode':'LAB / SIMULATED','verification':'UNVERIFIED','current_step':None,'limits':{'calls':30,'seconds':120,'context_bytes':65536,'cost_microusd':0},'usage':{'calls':0,'seconds':0,'cost_microusd':0},'report':None,'evidence':[]}
   else:
    row=self.db.execute('SELECT * FROM missions WHERE id=?',(args.get('mission_id'),)).fetchone()
    if not row or row['actor']!=actor or row['project']!=args['project_id']:raise Refused('mission_acl',403)
    m=json.loads(row['body']);mid=m['id']
    if operation in ('agent.run','agent.request_approval') and m.get('engine_source_pin')!=engine_pin():raise Refused('engine_source_drift',409)
    if write and type(args.get('revision')) is not int:raise Refused('revision_type')
    if write and (args.get('revision')!=m['revision'] or args.get('head')!=HEAD or args.get('plan_hash')!=m['plan_hash']):raise Refused('stale_mission_binding',409)
    if operation=='agent.request_approval':
     if m['state']=='CANCELLED':raise Refused('cancelled',409)
     if args.get('confirmed') is not True:raise Refused('explicit_confirmation_required')
     m['approval']={'nonce':secrets.token_hex(24),'expires_at':self.clock()+60,'revision':m['revision']+1,'plan_hash':m['plan_hash'],'head':HEAD,'kind':'LAB_CONFIRMATION_ONLY'};m['state']='LAB_CONFIRMED';m['revision']+=1
    elif operation=='agent.run':
     if self.lab_executor is not None and m.get('executor')!='SYNTHETIC_LAB':raise Refused('mission_profile_mismatch',409)
     a=m['approval']
     if m['state']=='CANCELLED':raise Refused('cancelled',409)
     if not a or args.get('nonce')!=a['nonce'] or a['revision']!=m['revision'] or a['expires_at']<=self.clock():raise Refused('invalid_or_expired_approval',403)
     # No flag, environment variable or client argument can enable execution.
     m['state']='BLOCKED';m['verification']='BLOCKED';m['reason']='NOT_CONNECTED / SECURITY_HOLD'
    elif operation=='agent.cancel':m['state']='CANCELLED';m['approval']=None;m['revision']+=1;m['reason']='Cancelled in LAB; no executor was running'
   if operation=='agent.plan' and self.lab_executor is not None:
    canonical=self.lab_executor.create(mid,goal);m['plan']=canonical['plan'];m['plan_hash']=digest(canonical['plan']);m['executor']='SYNTHETIC_LAB';m['lab_permissions']=canonical['authority']['permissions']
   if self.lab_executor is not None and operation=='agent.run' and m.get('lab_started') is not True:
    m['lab_started']=True;m['worker_pid']=self.lab_executor.start(mid);m['state']='RUNNING';m['reason']='SYNTHETIC_LAB_ONLY'
   if self.lab_executor is not None and operation=='agent.run' and m.get('state')=='BLOCKED' and m.get('lab_started'):
    view=self.lab_executor.snapshot(mid)
    if view.get('state') in ('RECOVERY_REQUIRED','PLANNED'):
     m['worker_pid']=self.lab_executor.start(mid);view['state']='RUNNING'
    m.update(view)
   if self.lab_monitor is not None and operation=='agent.cancel' and m.get('executor')=='SYNTHETIC_LAB':
    m['cancel_requested']=True
    try:
     self.lab_monitor.cancel(mid);view=self.lab_monitor.snapshot(mid)
     if view.get('state')=='RUNNING':view['state']='CANCELLING'
     m.update(view)
    except (IntegrityError,OSError):
     m.update(state='QUARANTINED',verification='BLOCKED',reason='Cancellation requested; canonical stop not confirmed')
   if self.lab_monitor is not None and m.get('executor')=='SYNTHETIC_LAB' and operation in ('agent.status','agent.results','agent.evidence'):
    view=self.lab_monitor.snapshot(mid)
    if m.get('lab_started') and view.get('state')=='PLANNED':
     view['state']='RECOVERY_REQUIRED';view['reason']='LAB worker did not reach runtime; explicit approved resume required'
    if m.get('cancel_requested') and view.get('state')=='RUNNING':view['state']='CANCELLING'
    # Keep the approved plan binding immutable while displaying canonical evolving plan.
    m.update(view)
   if write:
    m['history'].append({'operation':operation,'at':self.clock(),'state':m['state'],'revision':m['revision']})
    self.db.execute('INSERT OR REPLACE INTO missions VALUES(?,?,?,?)',(mid,actor,m['project_id'],json.dumps(m)))
    self.db.execute('INSERT INTO audit(mission,operation,at,result) VALUES(?,?,?,?)',(mid,operation,self.clock(),m['state']))
   result={**m,'approval_expired':bool(m['approval'] and m['approval']['expires_at']<=self.clock()),'server_time':self.clock()}
   if write:self.db.execute('INSERT INTO requests VALUES(?,?,?,?,?)',(actor,m['project_id'],key,fingerprint,json.dumps(result)))
   return result
