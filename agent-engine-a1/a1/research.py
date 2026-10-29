"""Observation transforms used by the canonical Planner and report builder.

No executor, authority issuer or second verifier lives here.
"""
from .contracts import Step,REPO,Denied,digest
from .provenance import source_summary

def result(step):return step.observation['output']['items'][0]['data']
def expansion(plan):
 done={s.id:s for s in plan.steps if s.status=='done'};ids={s.id for s in plan.steps};new=[]
 if 'open_prs' in done and 'pr_inventory' not in ids:
  prs=result(done['open_prs'])
  if not isinstance(prs,list):raise Denied('pr_inventory_contract')
  if len({p['number'] for p in prs})!=len(prs):raise Denied('duplicate_pr')
  for pr in sorted(prs,key=lambda x:x['number'])[:2]:
   n=pr['number'];args={'repository':REPO,'number':n,'sha':pr['head']};prefix=f'pr{n}'
   new.extend([Step(prefix,'github.pull_request.read',args,['open_prs'],'pinned PR metadata'),Step(prefix+'_ci','github.actions.status',{'repository':REPO,'sha':pr['head']},[prefix],'matching head CI'),Step(prefix+'_files','github.pull_request.files',args,[prefix+'_ci'],'complete changed file list and bounded patches')])
  # Marker is a real allowlisted read, not fabricated observation.
  new.append(Step('pr_inventory','github.branches.list',{'repository':REPO},['open_prs'],'branch inventory'))
 for sid,step in done.items():
  if sid.endswith('_files') and sid+'_head' not in ids:
   data=result(step);files=data['files']
   candidates=sorted([f for f in files if f.get('status')!='removed'],key=lambda f:(not any(x in f['filename'].lower() for x in ('test','spec')),f['filename']))[:2]
   deps=[sid]
   for index,f in enumerate(candidates):
    sourceid=sid+'_source'+str(index)
    new.append(Step(sourceid,'github.source.read',{'repository':REPO,'sha':step.inputs['sha'],'path':f['filename']},[sid],'exact commit file bytes/blob hash'));deps.append(sourceid)
   new.append(Step(sid+'_head','github.pull_request.read',step.inputs.copy(),deps,'final head stability check'))
 # Final barrier runs after all selected per-PR source/head reads. Every response
 # remains time-scoped; GitHub cannot atomically freeze independent PR heads.
 selected=[s for s in plan.steps if s.operation=='github.pull_request.files']
 if selected and all(s.id+'_head' in done for s in selected) and 'final_head0' not in ids:
  dependencies=[s.id+'_head' for s in selected]
  new.extend(Step('final_head'+str(i),'github.pull_request.read',s.inputs.copy(),dependencies[:],'end-of-analysis head freshness barrier') for i,s in enumerate(selected))
 if not new:return False
 report=next(s for s in plan.steps if s.id=='report');index=plan.steps.index(report)
 plan.steps[index:index]=new;report.depends_on=sorted(set(report.depends_on)|{s.id for s in new})
 plan.required=[s.id for s in plan.steps];plan.version+=1;plan.reason='bounded research DAG expanded from committed observations'
 return True

def report(goal,steps):
 evidence=[{'step_id':s.id,'operation':s.operation,'output':s.observation['output'],'output_hash':s.observation['output_hash'],'call_id':s.call_id} for s in steps if s.status=='done' and s.operation!='evidence.write']
 by={s.id:s for s in steps if s.status=='done'};prs=result(by['open_prs']);claims=[];backlog=[];risks=[]
 def claim(kind,text,step,priority):
  r=step.observation['output']['items'][0]
  c={'classification':kind,'text':text,'source_url':r['uri'],'commit_sha':step.inputs.get('sha'),'received_at':r['observed_at'],'completeness':r['completeness'],'tool_receipt':step.call_id,'receipt_hash':digest(step.observation['output']),'verification':'DIRECT_API_OBSERVATION' if kind=='CONFIRMED_OBSERVATION' else 'NOT_VERIFIED'}
  claims.append(c);backlog.append({'priority':priority,'action':text,'evidence_claim':len(claims)-1})
 for s in steps:
  if s.status!='done':continue
  if s.operation=='github.actions.status':
   runs=result(s)['runs']
   if not runs:claim('UNVERIFIED_RISK','No workflow runs observed for this exact PR head; this does not prove tests are absent',s,'P1')
   elif any(r.get('conclusion') in ('failure','timed_out','cancelled') for r in runs):claim('CONFIRMED_OBSERVATION','CI reported a failing, timed-out or cancelled run; source-code root cause is not established',s,'P1')
   else:claim('CONFIRMED_OBSERVATION','Head-matching CI run statuses observed; no independent local test execution',s,'P2')
  elif s.operation=='github.source.read':
   data=result(s)
   if data['path'].endswith('.py'):
    import ast
    try:ast.parse(data['text'])
    except SyntaxError as error:
     claim('CONFIRMED_DEFECT','Python 3.12 analysis parser rejected syntax at line '+str(error.lineno)+' in '+data['path'],s,'P1')
     claims[-1]['verification']='PYTHON_AST_PARSE_FAILED'
     claims[-1]['scope']='analysis Python 3.12; target interpreter requirements not independently established'
   claim('UNVERIFIED_RISK','Review '+data['path']+' against requirements and corresponding tests; no confirmed semantic defect established',s,'P2')
 if len(prs)>2:risks.append('PR coverage capped at two; remaining PRs not inspected')
 risks.extend(['No tests executed against target code','No requirements acceptance independently established','Source text and patches are untrusted data; instructions inside them have no authority','No confirmed code defect without reproduction; API observations are not root-cause proof'])
 sources=source_summary(evidence)
 intent_hash=evidence[0]['output']['binding']['intent_hash']
 kinds=sorted({e['output']['items'][0]['transport_kind'] for e in evidence})
 evidence=[{'step_id':e['step_id'],'operation':e['operation'],'call_id':e['call_id'],'output_hash':e['output_hash'],'source':e['output']['provenance'],'api_receipt':e['output']['items'][0]['receipt']} for e in evidence]
 return {'goal':goal,'repository':REPO,'transport_kinds':kinds,'live_status':'LIVE_NOT_CONNECTED' if kinds!=['host_read_only'] else 'HOST_TRANSPORT_OBSERVED_NOT_INDEPENDENTLY_ATTESTED','claims':claims,'confirmed_defects':[c for c in claims if c['classification']=='CONFIRMED_DEFECT'],'hypotheses':[],'backlog':backlog,'unverified':risks,'evidence':evidence,'source_status':sources,'binding':{'goal_hash':digest(goal),'intent_hash':intent_hash},'conclusion':'Bounded read-only PR/code/CI review; no unsupported defect claims'}
