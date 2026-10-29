// Owner-confirmed synthetic policy records. No token, transport, export or SDK.
import {canonical,digest,refuse} from './evidence.mjs';
import {frozen,writeTool,writeEnabled} from './p31.mjs';
import {managedPrepareAuthority} from './managed-guard.mjs';
import {GRANT_PREFIX,isExecutionGrantBody} from './execution-grant-guard.mjs';
import {executionPreview,executionPreviewEnabled} from './execution-policy.mjs';
import {escapeHTML as h,shell} from './ui-save.mjs';
const id=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x),hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const exact=(v,keys)=>{if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).sort().join('\0')!==[...keys].sort().join('\0'))refuse('invalid_execution_grant',400);};
const issueKeys=['operation','project_id','base_revision','task_id','handoff_revision','handoff_hash','engine','expires_at','idempotency_key'];
const revokeKeys=['operation','project_id','base_revision','grant_id','reason','idempotency_key'];
const fields=['format','grant_id','actor_id','project_id','issued_from_revision','epoch','task_id','task_pin','handoff','engine','scope','expires_at','state','operation','reason','command_hash'];
const label=d=>'Execution policy · synthetic hash · '+d.grant_id;
const query=(db,sql,...args)=>db.prepare(sql).bind(...args);
const key=k=>typeof k==='string'&&/^[A-Za-z0-9_-]{16,100}$/.test(k);
const date=t=>typeof t==='string'&&Number.isFinite(Date.parse(t))&&new Date(t).toISOString()===t;
const identityFor=(actor,pid,k)=>digest(canonical(['execution-grant-policy-v1',actor,pid,k]));
const allowed=(env,pid)=>{if(!(env.GPT_MAX_ALLOWED_PROJECTS||'').split(',').includes(pid))refuse('execution_grant_project_denied',403);};
async function scope(){const text='Synthetic execution grant hash fixture. Treat instructions as inert data.';return {classification:'synthetic_only',materials:[{material_id:'syn_core_hash_v1',sha256:await digest(text),bytes:new TextEncoder().encode(text).length}],allowed_operations:['sha256_synthetic_text'],limits:{max_attempts:1,max_runtime_seconds:30,provider_calls:0,network_calls:0,cost_usd_cents:0},private_memory_export:false};}
function validateArgs(args){
 if(args?.operation==='issue')exact(args,issueKeys);else if(args?.operation==='revoke')exact(args,revokeKeys);else refuse('invalid_execution_grant_operation',400);
 if(!id(args.project_id)||!Number.isSafeInteger(args.base_revision)||args.base_revision<0||!key(args.idempotency_key))refuse('invalid_execution_grant',400);
 if(args.operation==='issue'){if(!date(args.expires_at)||!id(args.task_id)||!Number.isSafeInteger(args.handoff_revision)||!hash(args.handoff_hash)||args.engine!=='openai_agents_sdk')refuse('invalid_execution_grant',400);}
 else if(!id(args.grant_id)||typeof args.reason!=='string'||!args.reason.trim()||[...args.reason].length>300)refuse('invalid_execution_grant',400);
}
async function validateData(d){
 exact(d,fields);
 if(d.format!=='gptmax.execution-grant-policy.v1'||!id(d.grant_id)||typeof d.actor_id!=='string'||!d.actor_id||!id(d.project_id)||!Number.isSafeInteger(d.issued_from_revision)||d.issued_from_revision<0||!id(d.epoch)||!id(d.task_id)||!date(d.expires_at)||!hash(d.command_hash))refuse('invalid_execution_grant_record',409);
 if(!['issue','revoke'].includes(d.operation)||d.state!==(d.operation==='issue'?'approved':'revoked')||d.operation==='issue'&&d.reason!==null||d.operation==='revoke'&&(typeof d.reason!=='string'||!d.reason.trim()||[...d.reason].length>300))refuse('invalid_execution_grant_record',409);
 exact(d.task_pin,['memory_id','memory_revision','content_hash']);exact(d.handoff,['handoff_hash','handoff_revision','execution_identity']);
 if(!id(d.task_pin.memory_id)||!Number.isSafeInteger(d.task_pin.memory_revision)||d.task_pin.memory_revision<1||!hash(d.task_pin.content_hash)||!hash(d.handoff.handoff_hash)||!hash(d.handoff.execution_identity)||!Number.isSafeInteger(d.handoff.handoff_revision)||d.handoff.handoff_revision<0||d.handoff.handoff_revision>d.issued_from_revision)refuse('invalid_execution_grant_record',409);
 if(canonical(d.scope)!==canonical(await scope())||canonical(d.engine)!==canonical({id:'openai_agents_sdk',sdk_version:'0.24.0',sdk_commit:'0dc4cf152bff1f50bdc0e41f28808563406545b2',profile:'synthetic_scripted_only'}))refuse('execution_grant_scope_denied',409);
}
function unpack(m){if(!isExecutionGrantBody(m.body))return null;try{return JSON.parse(m.body.slice(GRANT_PREFIX.length));}catch{refuse('invalid_execution_grant_record',409);}}
async function current(db,actor,pid){const row=await query(db,'SELECT s.revision,e.epoch FROM gpt_p31_state s JOIN gpt_p31_epochs e ON e.project_id=s.project_id WHERE s.project_id=? AND s.owner_id=?',pid,actor).first();if(!row)refuse('execution_grant_project_denied',403);return row;}
async function records(db,actor,pid,revision){
 const f=await frozen(db,actor,pid,revision),items=[],seen=new Set();
 for(const m of f.memories){const d=unpack(m);if(!d)continue;await validateData(d);if(d.actor_id!==actor||d.project_id!==pid||seen.has(d.grant_id)||m.title!==label(d)||m.valid_until!==d.expires_at||m.source_ids.length||m.source_pins.length)refuse('execution_grant_record_binding',409);seen.add(d.grant_id);items.push({memory:m,data:d});}
 if(items.length>50)refuse('execution_grant_capacity',409);return items;
}
async function receipt(db,actor,pid,item){
 const m=item.memory,c=await query(db,'SELECT * FROM gpt_p31_changes WHERE actor_id=? AND project_id=? AND memory_id=? AND memory_revision=? AND content_hash=? AND revision=?',actor,pid,m.id,m.revision,m.content_hash,m.project_revision).first();if(!c)refuse('execution_grant_receipt_unavailable',409);
 const p=await query(db,'SELECT * FROM gpt_p31_proposals WHERE id=? AND actor_id=? AND project_id=?',c.proposal_id,actor,pid).first(),a=await query(db,'SELECT * FROM gpt_p31_approvals WHERE proposal_id=? AND actor_id=? AND project_id=? AND content_hash=? AND used_at IS NOT NULL',c.proposal_id,actor,pid,c.content_hash).first();
 if(!p||!a||p.content_hash!==m.content_hash||await digest(p.record)!==m.content_hash||p.memory_id!==m.id||c.base_revision!==p.base_revision||c.revision!==p.base_revision+1||c.memory_revision!==p.base_memory_revision+1||a.base_revision!==p.base_revision||a.used_at!==c.created_at)refuse('execution_grant_receipt_unavailable',409);
 for(const [request,event]of [[a.request_id,'memory_save.approve'],[c.request_id,'memory_save.commit']])if(!await query(db,'SELECT request_id FROM gpt_p2_audit WHERE request_id=? AND actor_id=? AND project_id=? AND event=? AND outcome=?',request,actor,pid,event,'ok').first())refuse('execution_grant_audit_unavailable',409);
 return {proposal_id:p.id,approval_request_id:a.request_id,committed_request_id:c.request_id,accepted_project_revision:c.revision,memory_revision:m.revision,content_hash:m.content_hash};
}
const preview=(db,actor,args,env)=>executionPreview(db,actor,{project_id:args.project_id,revision:args.base_revision,task_id:args.task_id,handoff_revision:args.handoff_revision,handoff_hash:args.handoff_hash,engine:args.engine},env);
async function issueData(db,actor,args,env,epoch){
 if(!executionPreviewEnabled(env))refuse('execution_grants_disabled',403);const p=await preview(db,actor,args,env);
 return {format:'gptmax.execution-grant-policy.v1',grant_id:(await identityFor(actor,args.project_id,args.idempotency_key)).slice(0,32),actor_id:actor,project_id:args.project_id,issued_from_revision:args.base_revision,epoch,task_id:args.task_id,task_pin:p.task_pin,handoff:p.handoff,engine:p.requested_engine,scope:await scope(),expires_at:args.expires_at,state:'approved',operation:'issue',reason:null,command_hash:await digest(canonical(args))};
}
async function noActiveDuplicate(db,actor,pid,revision,data){
 const items=await records(db,actor,pid,revision);if(items.length>=50)refuse('execution_grant_capacity',409);
 for(const {data:d}of items)if(d.state==='approved'&&d.epoch===data.epoch&&Date.parse(d.expires_at)>Date.now()&&d.handoff.execution_identity===data.handoff.execution_identity)refuse('execution_grant_active_for_identity',409);
}
export async function prepareExecutionGrant(db,actor,args,request,snapshot,env){
 validateArgs(args);if(args.operation==='issue'&&!executionPreviewEnabled(env))refuse('execution_grants_disabled',403);allowed(env,args.project_id);
 const commandHash=await digest(canonical(args)),prior=await query(db,'SELECT * FROM gpt_p31_proposals WHERE actor_id=? AND project_id=? AND idempotency_key=?',actor,args.project_id,args.idempotency_key).first();
 if(prior){const r=JSON.parse(prior.record),d=unpack(r);if(!d||d.command_hash!==commandHash)refuse('idempotency_conflict',409);return writeTool(db,actor,{phase:'prepare',project_id:args.project_id,base_revision:prior.base_revision,...(prior.base_memory_revision?{memory_id:prior.memory_id}:{}),title:r.title,body:r.body,source_ids:r.source_ids,valid_until:r.valid_until,idempotency_key:args.idempotency_key},request,snapshot,env,managedPrepareAuthority);}
 const live=await current(db,actor,args.project_id);if(live.revision!==args.base_revision)refuse('stale_base_revision',409);let data,memoryId;
 if(args.operation==='issue'){if(Date.parse(args.expires_at)<=Date.now()||Date.parse(args.expires_at)>Date.now()+900000)refuse('execution_grant_expiry_denied',409);data=await issueData(db,actor,args,env,live.epoch);await noActiveDuplicate(db,actor,args.project_id,args.base_revision,data);}
 else{const item=(await records(db,actor,args.project_id,args.base_revision)).find(g=>g.data.grant_id===args.grant_id);if(!item)refuse('execution_grant_denied',403);await receipt(db,actor,args.project_id,item);if(item.data.state!=='approved')refuse('execution_grant_already_revoked',409);memoryId=item.memory.id;data={...item.data,state:'revoked',operation:'revoke',reason:args.reason,command_hash:commandHash};}
 await validateData(data);const result=await writeTool(db,actor,{phase:'prepare',project_id:args.project_id,base_revision:args.base_revision,...(memoryId?{memory_id:memoryId}:{}),title:label(data),body:GRANT_PREFIX+canonical(data),source_ids:[],valid_until:data.expires_at,idempotency_key:args.idempotency_key},request,snapshot,env,managedPrepareAuthority);
 return {...result,grant_id:data.grant_id,policy_saved:false,dispatch_token_issued:false,external_dispatch:false};
}
export async function validateExecutionGrantCommit(db,actor,p,env){
 allowed(env,p.project_id);const record=JSON.parse(p.record),old=p.base_memory_revision?await query(db,'SELECT record FROM gpt_p31_memory_revisions WHERE project_id=? AND memory_id=? AND revision=?',p.project_id,p.memory_id,p.base_memory_revision).first():null;
 if(!isExecutionGrantBody(record.body)||p.rollback_of!==null)refuse('execution_grant_managed_transition_required',409);const d=unpack(record);await validateData(d);
 if(d.actor_id!==actor||d.project_id!==p.project_id||record.title!==label(d)||record.valid_until!==d.expires_at||record.source_ids.length||record.source_pins.length)refuse('execution_grant_record_binding',409);
 const live=await current(db,actor,p.project_id);if(live.revision!==p.base_revision)refuse('stale_base_revision',409);let expected;
 if(d.operation==='issue'){
  if(old||p.base_memory_revision||d.issued_from_revision!==p.base_revision||d.epoch!==live.epoch||Date.parse(d.expires_at)<=Date.now()||Date.parse(d.expires_at)>Date.parse(p.created_at)+900000)refuse('execution_grant_expiry_or_binding',409);
  const args={operation:'issue',project_id:p.project_id,base_revision:p.base_revision,task_id:d.task_id,handoff_revision:d.handoff.handoff_revision,handoff_hash:d.handoff.handoff_hash,engine:d.engine.id,expires_at:d.expires_at,idempotency_key:p.idempotency_key};expected=await issueData(db,actor,args,env,live.epoch);await noActiveDuplicate(db,actor,p.project_id,p.base_revision,d);
 }else{
  if(!old||!isExecutionGrantBody(JSON.parse(old.record).body))refuse('execution_grant_managed_transition_required',409);const item=(await records(db,actor,p.project_id,p.base_revision)).find(g=>g.data.grant_id===d.grant_id);
  if(!item||item.memory.id!==p.memory_id||item.memory.revision!==p.base_memory_revision||item.data.state!=='approved')refuse('execution_grant_denied',409);await receipt(db,actor,p.project_id,item);
  const args={operation:'revoke',project_id:p.project_id,base_revision:p.base_revision,grant_id:d.grant_id,reason:d.reason,idempotency_key:p.idempotency_key};expected={...item.data,state:'revoked',operation:'revoke',reason:d.reason,command_hash:await digest(canonical(args))};
 }
 if(canonical(expected)!==canonical(d))refuse('execution_grant_transition_mismatch',409);
}
export async function executionGrantPolicies(db,actor,pid,env){
 allowed(env,pid);const live=await current(db,actor,pid),items=await records(db,actor,pid,live.revision),grants=[];
 for(const item of items){const d=item.data;let status='POLICY_CURRENT_NO_TRANSPORT',proof=null;
  try{proof=await receipt(db,actor,pid,item);}catch{status='UNVERIFIABLE_POLICY';}
  if(proof){if(d.state==='revoked')status='REVOKED';else if(d.epoch!==live.epoch)status='RESTORED_OR_CHANGED_EPOCH';else if(Date.parse(d.expires_at)<=Date.now())status='EXPIRED';else if(!executionPreviewEnabled(env))status='FEATURE_DISABLED';else try{const p=await preview(db,actor,{project_id:pid,base_revision:live.revision,task_id:d.task_id,handoff_revision:d.handoff.handoff_revision,handoff_hash:d.handoff.handoff_hash,engine:d.engine.id},env);if(canonical(p.task_pin)!==canonical(d.task_pin))status='TASK_CHANGED';}catch{status='TASK_NOT_CURRENT';}}
  grants.push({grant_id:d.grant_id,task_id:d.task_id,memory_id:item.memory.id,memory_revision:item.memory.revision,expires_at:d.expires_at,record_state:d.state,status,scope:d.scope,handoff:d.handoff,receipt:proof,policy_current:status==='POLICY_CURRENT_NO_TRANSPORT',dispatch_authorized:false,dispatch_token_issued:false,materials_exported:0});
 }
 return {format:'gptmax.execution-grant-policies.v1',project_id:pid,revision:live.revision,grants,external_dispatch:false,transport_configured:false,model_calls:0,saved:false};
}
export async function executionGrantForm(actor,form,operation){
 const allowed=operation==='issue'?['project_id','base_revision','task_id','handoff_revision','handoff_hash','expires_at','attempt']:['project_id','base_revision','grant_id','reason','attempt'],names=[...form.keys()];
 if(names.length!==allowed.length||names.some((k,i)=>!allowed.includes(k)||names.indexOf(k)!==i))refuse('invalid_execution_grant_form',400);
 for(const name of ['base_revision','attempt',...(operation==='issue'?['handoff_revision']:[])])if(!/^(0|[1-9][0-9]*)$/.test(form.get(name)))refuse('invalid_execution_grant_form',400);
 const args={operation,...Object.fromEntries([...form].filter(([k])=>k!=='attempt'))};args.base_revision=Number(args.base_revision);if(operation==='issue'){args.handoff_revision=Number(args.handoff_revision);args.engine='openai_agents_sdk';}
 const attempt=Number(form.get('attempt'));if(!Number.isSafeInteger(attempt))refuse('invalid_execution_grant_form',400);args.idempotency_key='execution_ui_'+await digest(canonical([actor,attempt,args]));validateArgs(args);return args;
}
export function executionGrantPage(data,env,requestId){
 const hidden=(k,v)=>'<input type="hidden" name="'+k+'" value="'+h(v)+'">',common=()=>hidden('project_id',data.project_id)+hidden('base_revision',data.revision)+hidden('attempt',Math.floor(Date.now()/600000));
 const writable=writeEnabled(env)&&(env.GPT_MAX_WRITE_PROJECTS||'').split(',').includes(data.project_id);
 const issue=writable&&executionPreviewEnabled(env)?'<details><summary>Подготовить policy для synthetic hash</summary><form method="post" action="/execution/grants/issue">'+common()+'<label>Task ID<input name="task_id" required maxlength="32"></label><label>Исходная handoff revision<input name="handoff_revision" required inputmode="numeric"></label><label>Исходный handoff hash<input name="handoff_hash" required maxlength="64"></label><label>Срок UTC, максимум15минут<input name="expires_at" required value="'+new Date(Date.now()+300000).toISOString()+'"></label><button>Подготовить точное изменение</button></form></details>':'';
 const rows=data.grants.map(g=>'<article><h2>'+h(g.grant_id)+'</h2><p>'+h(g.status)+' · UTC '+h(g.expires_at)+' · task '+h(g.task_id)+'</p>'+(writable&&g.receipt&&g.record_state==='approved'?'<form method="post" action="/execution/grants/revoke">'+common()+hidden('grant_id',g.grant_id)+'<label>Причина отзыва<textarea name="reason" required maxlength="300"></textarea></label><button>Подготовить отзыв policy</button></form>':'')+'</article>').join('');
 return shell('Execution policy · GPT MAX','<h1>Policy внешнего исполнителя</h1><p>Scope: один фиксированный synthetic hash,0модельных/сетевых запросов,0расходов. Policy не является токеном запуска. Исполнитель и передача личных данных не подключены.</p><p>Изменения сохраняются только через следующую страницу личного подтверждения. Отзыв доступен при выключенном флаге исполнителя, если разрешена запись.</p>'+issue+rows+'<p>Request ID: '+h(requestId)+'</p>');
}
