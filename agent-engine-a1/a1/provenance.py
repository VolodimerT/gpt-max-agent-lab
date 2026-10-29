"""Shared source and intent contracts, consumed by the one Runtime and Verifier."""
from datetime import datetime,timezone
from .contracts import Denied,digest,ensure_safe

SOURCE_FORMAT='gptmax.a11.source.v1'
PROFILES={'fixture_only','local_fixture_file','local_state','local_evidence','contract_fixture','live_read_only','UNVERIFIED'}
COMPLETENESS={'COMPLETE','PARTIAL','UNVERIFIED'}

def utc_now():return datetime.now(timezone.utc).isoformat()

def payload(output):return {k:v for k,v in output.items() if k not in {'provenance','binding'}}

def model_observation(output):
 """Data minimization: full receipt stays in the journal, its hash/source go to the model."""
 return {'data':payload(output),'provenance':output['provenance'],'receipt_hash':digest(output)}

def plan_contract(plan):
 data=plan.data() if hasattr(plan,'data') else plan
 return {k:data[k] for k in ('version','scope_hash','required','reason','format')}|{'steps':[
  {k:s[k] for k in ('id','operation','depends_on','evidence','mandatory')}|
  {'inputs':{} if s['operation'] in ('evidence.write','tasks.set') else s['inputs']}
  for s in data['steps']]}

def call_binding(state,plan,step,call_id):
 return {'format':'gptmax.a11.call-binding.v1','intent_hash':state['intent_hash'],
  'goal_hash':digest(state['goal']),'policy_hash':digest(state['authority']),
  'source_pins_hash':digest(state['authority']['source_pins']),
  'plan_hash':digest(plan_contract(plan)),'plan_version':plan.version if hasattr(plan,'version') else plan['version'],
  'operation':step.operation,'call_id':call_id,'inputs_hash':digest(step.inputs)}

def validate_source(output):
 ensure_safe(output,'unsafe_output')
 p=output.get('provenance')
 fields={'format','profile','uri','revision','sha256','observed_at','completeness'}
 if not isinstance(p,dict) or set(p)!=fields:raise Denied('source_contract')
 if p['format']!=SOURCE_FORMAT or p['profile'] not in PROFILES or p['completeness'] not in COMPLETENESS:raise Denied('source_profile')
 if not all(isinstance(p[k],str) and p[k] for k in fields):raise Denied('source_type')
 if p['sha256']!=digest(payload(output)):raise Denied('source_hash')
 try:
  stamp=datetime.fromisoformat(p['observed_at'])
  if stamp.tzinfo is None:raise ValueError()
 except ValueError:raise Denied('source_timestamp') from None
 if p['profile'] in {'fixture_only','contract_fixture','local_fixture_file'} and not p['uri'].startswith('fixture://'):raise Denied('fixture_uri')
 if p['profile']=='live_read_only' and not p['uri'].startswith('https://api.github.com/repos/'):raise Denied('live_source_uri')
 if not isinstance(output.get('binding'),dict):raise Denied('source_binding_missing')
 return p

def source_summary(observations):
 profiles=sorted({x['output']['provenance']['profile'] for x in observations})
 live='live_read_only' in profiles
 fixture=bool(set(profiles)&{'fixture_only','contract_fixture','local_fixture_file'})
 incomplete=any(x['output']['provenance']['completeness']!='COMPLETE' for x in observations)
 status='MIXED' if live and fixture else 'UNVERIFIED' if incomplete or 'UNVERIFIED' in profiles else 'LIVE_OBSERVED' if live else 'FIXTURE_ONLY'
 return {'status':status,'profiles':profiles,'live_truth':'UNVERIFIED','complete':not incomplete}
