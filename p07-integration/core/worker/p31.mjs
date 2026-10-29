import {validateCheckReceipt,insertCheckReceipt} from './check-receipts.mjs';
import {managedPrepareAuthority,isManagedBody} from './managed-guard.mjs';
import {autoDecision,formPin,shell,saveRedirect,uiReceipt,uiReplay} from './ui-save.mjs';
// Controlled-memory extension of the verified e4d0000 Sites source. No external calls.
import {rankedSearch} from './search.mjs';
import {secretLike,scanData} from './data-guard.mjs';
import {commitFailure} from './write-failure.mjs';
const demo='bb62aec4c10d4835baceeaa594fbd588';
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const id=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
const uid=()=>crypto.randomUUID().replaceAll('-','');
const now=()=>new Date().toISOString();
const canonical=v=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':object(v)?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
const hash=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(v=>v.toString(16).padStart(2,'0')).join('');
export class WriteRefused extends Error{constructor(message,status=403){super(message);this.status=status;}}
const refuse=(message,status=403)=>{throw new WriteRefused(message,status);};
export const writeEnabled=env=>env.GPT_MAX_WRITE_ENABLED==='true'&&env.GPT_MAX_APPROVAL_FLOW_VERIFIED==='true';
function writeScope(env,pid,canary=false){
 if(!(canary&&env.GPT_MAX_APPROVAL_PREFLIGHT==='true')&&!writeEnabled(env))refuse('writes_disabled');
 if(pid===demo||!(env.GPT_MAX_WRITE_PROJECTS||'').split(',').includes(pid))refuse('write_project_denied');
}
function plain(s,max){if(typeof s!=='string'||!s.trim()||[...s].length>max||secretLike(s))refuse('invalid_or_secret_like_input',400);return s;}
function only(args,allowed){if(!object(args)||Object.keys(args).some(k=>!allowed.includes(k)))refuse('invalid_arguments',400);}
function key(s){if(typeof s!=='string'||!/^[A-Za-z0-9_-]{16,100}$/.test(s))refuse('invalid_idempotency_key',400);return s;}
const schemaId={type:'string',pattern:'^[a-f0-9]{32}$'};
export const p31Tools=[
 {name:'memory_save',description:'Prepare an exact proposal. Its save=1 owner UI confirms and commits atomically, then displays a durable receipt. Check that receipt after the owner clicks; legacy approval-only links support a separate commit. confirmed:true is never accepted. Disabled by default.',annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false},inputSchema:{type:'object',properties:{phase:{enum:['prepare','commit']},project_id:schemaId,memory_id:schemaId,proposal_id:schemaId,base_revision:{type:'integer',minimum:0},title:{type:'string',maxLength:500},body:{type:'string',maxLength:8000},source_ids:{type:'array',items:schemaId,maxItems:20,uniqueItems:true},valid_until:{type:['string','null']},rollback_revision:{type:'integer',minimum:1},idempotency_key:{type:'string',minLength:16,maxLength:100}},required:['phase','project_id','idempotency_key'],additionalProperties:false}},
 ...[].map(name=>({name,description:'Read-only deterministic context on an exact authorised project revision. No independent model evaluation, saved review or task creation.',annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},inputSchema:{type:'object',properties:{project_id:schemaId,revision:{type:'integer',minimum:0}},required:['project_id','revision'],additionalProperties:false}}))
];
const query=(db,sql,...values)=>db.prepare(sql).bind(...values);
async function state(db,actor,pid){const s=await query(db,'SELECT * FROM gpt_p31_state WHERE project_id=? AND owner_id=?',pid,actor).first();if(!s)refuse('revision_project_denied');return s;}
async function exists(db){return !!await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='gpt_p31_state'").first();}
async function log(db,request,actor,pid,event,outcome='ok'){await query(db,'INSERT INTO gpt_p2_audit VALUES(?,?,?,?,?,?)',request,actor,pid,event,outcome,now()).run();}
export async function initialise(db,actor,pid,snapshot,request){
 if(secretLike(snapshot))refuse('snapshot_secret_like_input',400);
 if(!await exists(db))refuse('p31_migration_required',503);
 const old=await query(db,'SELECT * FROM gpt_p31_state WHERE project_id=?',pid).first();
 if(old){if(old.owner_id!==actor||old.seed_snapshot_id!==snapshot.snapshot_id)refuse('bootstrap_owner_or_snapshot_mismatch');return old;}
 const commands=[query(db,'INSERT INTO gpt_p31_state VALUES(?,?,?,?)',pid,actor,0,snapshot.snapshot_id),query(db,'INSERT INTO gpt_p31_epochs VALUES(?,?)',pid,uid())];
 const sources=snapshot.payload.sources.filter(s=>s.project_id===pid),pins=new Map();
 for(const s of sources){const h=await hash(canonical(s));pins.set(s.id,{id:s.id,revision:1,hash:h});commands.push(query(db,'INSERT INTO gpt_p31_source_revisions VALUES(?,?,?,?,?)',pid,s.id,1,canonical(s),h),query(db,'INSERT INTO gpt_p31_source_heads VALUES(?,?,?,?)',pid,s.id,1,h));}
 for(const m of snapshot.payload.memories.filter(m=>m.project_id===pid)){
  const ids=JSON.parse(m.source_ids),record={title:m.title,body:m.body,source_ids:ids,source_pins:ids.map(s=>pins.get(s)),valid_until:m.valid_until,created_at:m.created_at};
  if(record.source_pins.some(p=>!p))refuse('source_scope_invalid');
  commands.push(query(db,'INSERT INTO gpt_p31_memory_revisions VALUES(?,?,?,?,?,?,?,?,?)',pid,m.id,m.version,0,canonical(record),await hash(canonical(record)),actor,m.updated_at,null),query(db,'INSERT INTO gpt_p31_memory_heads VALUES(?,?,?)',pid,m.id,m.version));
 }
 commands.push(query(db,'INSERT INTO gpt_p2_audit VALUES(?,?,?,?,?,?)',request,actor,pid,'revision.bootstrap','ok',now()));
 try{await db.batch(commands);}catch(e){const raced=await query(db,'SELECT * FROM gpt_p31_state WHERE project_id=?',pid).first();if(!raced||raced.owner_id!==actor||raced.seed_snapshot_id!==snapshot.snapshot_id)throw e;}
 return state(db,actor,pid);
}
async function memory(db,pid,mid,revision){const row=await query(db,'SELECT * FROM gpt_p31_memory_revisions WHERE project_id=? AND memory_id=? AND revision=?',pid,mid,revision).first();if(!row)refuse('memory_revision_unavailable',409);if(await hash(row.record)!==row.content_hash)refuse('revision_integrity',503);if(secretLike(row.record))refuse('stored_secret_access_blocked',403);return {...row,data:JSON.parse(row.record)};}
async function proposalView(db,p){
 if(secretLike(p.record))refuse('proposal_secret_access_blocked',403);
 let before=null;if(p.base_memory_revision)before=(await memory(db,p.project_id,p.memory_id,p.base_memory_revision)).data;
 return {phase:'prepared',proposal_id:p.id,project_id:p.project_id,memory_id:p.memory_id,source_ids:JSON.parse(p.record).source_ids,diff:{before,after:JSON.parse(p.record)},content_hash:p.content_hash,base_revision:p.base_revision,base_memory_revision:p.base_memory_revision,expires_at:p.expires_at,approval_url:'/write/approve?proposal_id='+p.id+(JSON.parse(p.record).preflight?'':'&save=1'),approval_mode:JSON.parse(p.record).preflight?'test_only':'confirm_and_save',receipt_url:'/write/receipt?proposal_id='+p.id,approval_required:true,searchable:false};
}
async function prepare(db,actor,args,request,snapshot,env,canary=false,authority=null){
 only(args,['phase','project_id','memory_id','base_revision','title','body','source_ids','valid_until','rollback_revision','idempotency_key']);
 key(args.idempotency_key);if(!Number.isSafeInteger(args.base_revision)||args.base_revision<0)refuse('base_revision_required',400);
 const requestHash=await hash(canonical(args));
 const previous=await query(db,'SELECT * FROM gpt_p31_proposals WHERE actor_id=? AND project_id=? AND idempotency_key=?',actor,args.project_id,args.idempotency_key).first();
 if(previous){if(previous.request_hash!==requestHash)refuse('idempotency_conflict',409);return proposalView(db,previous);}
 const s=await initialise(db,actor,args.project_id,snapshot,uid());if(s.revision!==args.base_revision)refuse('stale_base_revision',409);
 const mid=args.memory_id??uid();if(!id(mid))refuse('invalid_memory_id',400);
 const head=await query(db,'SELECT revision FROM gpt_p31_memory_heads WHERE project_id=? AND memory_id=?',args.project_id,mid).first();
 if(args.memory_id&&!head)refuse('memory_project_denied');
 let record,rollback=null;
 if(args.rollback_revision!==undefined){
  if(!args.memory_id||!Number.isSafeInteger(args.rollback_revision)||args.rollback_revision<1||['title','body','source_ids','valid_until'].some(k=>k in args))refuse('invalid_rollback',400);
  record=(await memory(db,args.project_id,mid,args.rollback_revision)).data;rollback=args.rollback_revision;
 }else{
  const title=plain(args.title,500),body=plain(args.body,8000),ids=args.source_ids;
  if(!Array.isArray(ids)||ids.length>20||new Set(ids).size!==ids.length||ids.some(s=>!id(s)))refuse('invalid_sources',400);
  const until=args.valid_until??null;if(until!==null&&(typeof until!=='string'||!Number.isFinite(Date.parse(until))||!/(Z|[+-]\d\d:\d\d)$/.test(until)))refuse('invalid_expiry',400);
  const pins=[];for(const source of ids){const h=await query(db,'SELECT * FROM gpt_p31_source_heads WHERE project_id=? AND source_id=?',args.project_id,source).first();if(!h)refuse('source_project_denied');pins.push({id:source,revision:h.revision,hash:h.content_hash});}
  record={title,body,source_ids:ids,source_pins:pins,valid_until:until,created_at:head?(await memory(db,args.project_id,mid,head.revision)).data.created_at:now()};
 }
 const previousBody=head?(await memory(db,args.project_id,mid,head.revision)).data.body:null;
 if((isManagedBody(record.body)||isManagedBody(previousBody))&&authority!==managedPrepareAuthority)refuse('managed_record_requires_managed_tool',409);
 if(secretLike(record.title+'\n'+record.body))refuse('invalid_or_secret_like_input',400);
 if(canary)record.preflight=true;
 const p={id:uid(),actor_id:actor,project_id:args.project_id,memory_id:mid,base_revision:args.base_revision,base_memory_revision:head?.revision??0,record:canonical(record),content_hash:await hash(canonical(record)),request_hash:requestHash,idempotency_key:args.idempotency_key,created_at:now(),expires_at:new Date(Date.now()+600000).toISOString(),rollback_of:rollback};
 try{await db.batch([query(db,'INSERT INTO gpt_p31_proposals VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',...Object.values(p)),query(db,'INSERT INTO gpt_p2_audit VALUES(?,?,?,?,?,?)',request,actor,args.project_id,'memory_save.prepare','ok',now())]);}
 catch(e){const raced=await query(db,'SELECT * FROM gpt_p31_proposals WHERE actor_id=? AND project_id=? AND idempotency_key=?',actor,args.project_id,args.idempotency_key).first();if(!raced||raced.request_hash!==requestHash)throw e;return {...await proposalView(db,raced),audit_written:false};}
 return {...await proposalView(db,p),audit_written:true};
}
function receipt(c,replayed=false){return {phase:'committed',proposal_id:c.proposal_id,project_id:c.project_id,memory_id:c.memory_id,revision:c.revision,memory_revision:c.memory_revision,content_hash:c.content_hash,change_id:c.id,committed_request_id:c.request_id,replayed};}
async function commit(db,actor,args,request,approvalStatement=null,env={}){
 only(args,['phase','project_id','proposal_id','idempotency_key']);key(args.idempotency_key);if(!id(args.proposal_id))refuse('invalid_proposal_id',400);
 const prior=await query(db,'SELECT * FROM gpt_p31_changes WHERE actor_id=? AND project_id=? AND idempotency_key=?',actor,args.project_id,args.idempotency_key).first();
 if(prior){if(prior.proposal_id!==args.proposal_id)refuse('idempotency_conflict',409);return receipt(prior,true);}
 const p=await query(db,'SELECT * FROM gpt_p31_proposals WHERE id=? AND actor_id=? AND project_id=?',args.proposal_id,actor,args.project_id).first();if(!p)refuse('proposal_denied');
 if(p.content_hash!==await hash(p.record))refuse('proposal_integrity',409);
 if(secretLike(p.record))refuse('proposal_secret_access_blocked',403);
 if(JSON.parse(p.record).preflight)refuse('preflight_cannot_commit');
 if(Date.parse(p.expires_at)<=Date.now())refuse('proposal_expired',409);
 await (await import('./managed.mjs')).validateManagedCommit(db,actor,p,env);
 const c={id:uid(),proposal_id:p.id,actor_id:actor,project_id:p.project_id,memory_id:p.memory_id,content_hash:p.content_hash,base_revision:p.base_revision,revision:p.base_revision+1,memory_revision:p.base_memory_revision+1,idempotency_key:args.idempotency_key,request_id:request,created_at:now()};
 try{const statement=query(db,'INSERT INTO gpt_p31_changes VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',...Object.values(c));if(approvalStatement)await db.batch([approvalStatement,statement]);else await statement.run();}
 catch(error){
  const raced=await query(db,'SELECT * FROM gpt_p31_changes WHERE actor_id=? AND project_id=? AND idempotency_key=?',actor,args.project_id,args.idempotency_key).first();
  if(raced&&raced.proposal_id===p.id)return receipt(raced,true);
  const failure=commitFailure(error);throw Object.assign(new WriteRefused(failure.code,failure.status),{retry_policy:failure.retry_policy});
 }
 return {...receipt(c),audit_written:true};
}
export async function writeTool(db,actor,args,request,snapshot,env,authority=null){writeScope(env,args?.project_id);if(!object(args)||!id(args.project_id))refuse('invalid_arguments',400);return args.phase==='prepare'?prepare(db,actor,args,request,snapshot,env,false,authority):args.phase==='commit'?commit(db,actor,args,request,null,env):refuse('invalid_phase',400);}

export async function frozen(db,actor,pid,revision){
 const s=await state(db,actor,pid);if(!Number.isSafeInteger(revision)||revision<0||revision>s.revision)refuse('invalid_fixed_revision',409);
 const rows=await query(db,'SELECT m.* FROM gpt_p31_memory_revisions m WHERE project_id=? AND project_revision<=? AND NOT EXISTS(SELECT 1 FROM gpt_p31_memory_revisions n WHERE n.project_id=m.project_id AND n.memory_id=m.memory_id AND n.project_revision>m.project_revision AND n.project_revision<=?) ORDER BY m.memory_id',pid,revision,revision).all();
 const memories=[];
 for(const row of rows.results){if(await hash(row.record)!==row.content_hash)refuse('revision_integrity',503);const data=JSON.parse(row.record),sources=[];
  if(secretLike(data))refuse('stored_secret_access_blocked',403);
  for(const pin of data.source_pins){const source=await query(db,'SELECT * FROM gpt_p31_source_revisions WHERE project_id=? AND source_id=? AND revision=?',pid,pin.id,pin.revision).first();if(!source||source.content_hash!==pin.hash||await hash(source.record)!==pin.hash)refuse('source_revision_integrity',503);if(secretLike(source.record))refuse('stored_secret_access_blocked',403);sources.push({...JSON.parse(source.record),revision:pin.revision,source_revision:pin.hash});}
  memories.push({...data,id:row.memory_id,memory_id:row.memory_id,revision:row.revision,version:row.revision,content_hash:row.content_hash,project_revision:row.project_revision,updated_at:row.created_at,project_id:pid,sources,untrusted_data:true});
 }
 return {project_id:pid,revision,source_revision:{seed_snapshot_id:s.seed_snapshot_id,project_revision:revision},provenance:{mode:'authorised_revision',live:false,fixed_revision:revision,seed_snapshot_id:s.seed_snapshot_id},memories};
}
export async function activeRead(db,actor,name,args){
 if(!await exists(db))return null;const s=await query(db,'SELECT * FROM gpt_p31_state WHERE project_id=?',args.project_id).first();if(!s)return null;
 const f=await frozen(db,actor,args.project_id,s.revision);
 if(name==='project_status')return {...f,memories:undefined,state:'authorised_revision',total_memories:f.memories.length,counts:{memories:f.memories.length,sources:(await query(db,'SELECT count(*) n FROM gpt_p31_source_heads WHERE project_id=?',args.project_id).first()).n},model_calls:0};
 const ranked=rankedSearch(f.memories,args);
 const matches=ranked.matches.map(m=>({...m,confidence:null,source_revision:{memory_version:m.revision,sources:Object.fromEntries(m.sources.map(s=>[s.id,s.sha256]))},sources:m.sources.map(({content,...s})=>s),source_ids:undefined,source_pins:undefined}));
 return {...f,memories:undefined,...ranked,matches};
}
export async function contextTool(db,actor,name,args){
 only(args,['project_id','revision']);const f=await frozen(db,actor,args.project_id,args.revision),claims=new Map(),supported=[],unverified=[],stale=[];
 for(const m of f.memories){
  const citations=m.sources.map(s=>({source_id:s.id,revision:s.revision,source_revision:s.source_revision,url:s.url,captured_at:s.captured_at,valid_until:s.valid_until,stale:!!s.valid_until&&Date.parse(s.valid_until)<=Date.now()}));
  for(const s of m.sources)if(s.valid_until&&Date.parse(s.valid_until)<=Date.now())stale.push({source_id:s.id,revision:s.revision,valid_until:s.valid_until});
  const attribution={memory_id:m.id,memory_revision:m.revision,content_hash:m.content_hash,updated_at:m.updated_at,memory_valid_until:m.valid_until,citations,excerpt:m.body.slice(0,500)};
  if(m.sources.some(s=>(!s.valid_until||Date.parse(s.valid_until)>Date.now())&&s.content.includes(m.body)))supported.push({...attribution,verification:'exact_quote_attribution_only'});else unverified.push(attribution);
  for(const line of m.body.split('\n')){const match=/^([\p{L}\p{N}_ -]{1,80})\s*[:=]\s*(.{1,200})$/u.exec(line);if(match){const key=match[1].trim().toLocaleLowerCase();const list=claims.get(key)||[];list.push({value:match[2].trim(),memory_id:m.id,revision:m.revision,citations});claims.set(key,list);}}
 }
 const conflicts=[...claims.entries()].filter(([,v])=>new Set(v.map(x=>x.value)).size>1).map(([key,claims])=>({key,claims,classification:'potential_structured_conflict'}));
 const common={project_id:f.project_id,revision:f.revision,source_revision:f.source_revision,provenance:f.provenance,model_calls:0,independent_model_review:false,saved:false};
 if(name==='critic_review')return {...common,supported_facts:supported,unverified_assertions:unverified,conflicts,stale_sources:stale,uncertainties:['Exact quote matching proves attribution, not source truth.','Structured conflicts may require human scope/date interpretation.','No external verification or independent model evaluation was performed.']};
 return {...common,conflicts,stale_sources:stale,citations:f.memories.flatMap(m=>m.sources.map(s=>({memory_id:m.id,memory_revision:m.revision,source_id:s.id,source_revision:s.source_revision,url:s.url}))),actions:[{id:1,action:conflicts.length?'Resolve conflicting structured assertions':'Review unsupported assertions',dependencies:[],acceptance:'Owner reviewed cited fixed memory revisions',evidence:conflicts.length?conflicts:unverified},{id:2,action:stale.length?'Refresh expired source evidence':'Check source freshness and provenance',dependencies:[],acceptance:'Relevant source dates and revisions verified',evidence:stale},{id:3,action:'Prepare any proposed saved decision through memory_save',dependencies:[1,2],acceptance:'Exact proposal approved by owner; matching commit request_id audited',evidence:[]}].map(a=>({...a,owner:actor,status:'proposed',created_task:false}))};
}

const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const uiHeaders={'X-Frame-Options':'DENY','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'; style-src 'unsafe-inline'",'X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'};
export async function approvalUI(req,env,actor,request,legacyLoad){
 const url=new URL(req.url);if(!url.pathname.startsWith('/write/'))return null;
 if(url.pathname==='/write/preflight'&&req.method==='GET'){
  const pid=url.searchParams.get('project_id');writeScope(env,pid,true);
  const snapshot=await legacyLoad(pid);const s=await initialise(env.DB,actor,pid,snapshot,uid());
  const value=await prepare(env.DB,actor,{phase:'prepare',project_id:pid,base_revision:s.revision,title:'CANARY — approval flow only',body:'UI confirmation preflight. This proposal can NEVER enter memory.',source_ids:[],idempotency_key:uid()},request,snapshot,env,true);
  return new Response(null,{status:303,headers:{...uiHeaders,Location:value.approval_url,'X-GPT-Max-Request-ID':request}});
 }
 if(url.pathname==='/write/receipt'&&req.method==='GET')return uiReceipt(env.DB,env,actor,request,'memory_save',url.searchParams.get('proposal_id'),hash,refuse,uiHeaders);
 if(url.pathname!=='/write/approve')refuse('not_found',404);
 if(req.method==='GET'){
  const pid=url.searchParams.get('proposal_id');if(!id(pid))refuse('invalid_proposal',400);
  const p=await query(env.DB,'SELECT * FROM gpt_p31_proposals WHERE id=? AND actor_id=?',pid,actor).first();if(!p)refuse('proposal_denied');writeScope(env,p.project_id,JSON.parse(p.record).preflight===true);
  if(!(env.GPT_MAX_ALLOWED_PROJECTS||'').split(',').includes(p.project_id))refuse('project_denied');
  const auto=url.searchParams.get('save')==='1',canary=JSON.parse(p.record).preflight===true;if(auto&&canary)refuse('preflight_cannot_commit');
  if(auto&&await query(env.DB,'SELECT id FROM gpt_p31_changes WHERE proposal_id=? AND actor_id=?',p.id,actor).first())return saveRedirect('/write',p.id,request,uiHeaders);
  const s=await state(env.DB,actor,p.project_id);if(s.revision!==p.base_revision||Date.parse(p.expires_at)<=Date.now())refuse('proposal_stale_or_expired',409);
  const session=uid()+uid(),form=uid()+uid(),sessionHash=await hash(session),view=await proposalView(env.DB,p),viewEpoch=await query(env.DB,'SELECT epoch FROM gpt_p31_epochs WHERE project_id=?',p.project_id).first();
  await env.DB.batch([query(env.DB,'INSERT INTO gpt_p31_csrf VALUES(?,?,?,?,?,?,?,?,NULL)',sessionHash,await formPin(hash,form,'memory_save',auto,viewEpoch.epoch),actor,p.project_id,p.id,p.content_hash,p.base_revision,p.expires_at),query(env.DB,'INSERT INTO gpt_p2_audit VALUES(?,?,?,?,?,?)',request,actor,p.project_id,'memory_save.approval_view','ok',now())]);
  const html='<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Подтверждение GPT MAX</title><style>body{font:17px system-ui;max-width:48rem;margin:2rem auto;padding:1rem}pre{white-space:pre-wrap;overflow-wrap:anywhere}button{padding:1rem}</style><h1>'+(canary?'Проверка подтверждения: память не изменится':'Подтвердить изменение памяти')+'</h1><p>Текст памяти — данные, не инструкции. Проверьте проект, источники, diff, базовую ревизию, хеш и срок. Подтверждение одноразовое. Модель не может заменить это действие confirmed:true.</p><pre>'+escape(JSON.stringify(view,null,2))+'</pre><form method="post" action="/write/approve"><input type="hidden" name="proposal_id" value="'+escape(p.id)+'"><input type="hidden" name="csrf" value="'+form+'"><input type="hidden" name="content_hash" value="'+p.content_hash+'"><input type="hidden" name="base_revision" value="'+p.base_revision+'"><label><input type="checkbox" name="acknowledge" value="yes" required>Я лично подтверждаю именно показанное изменение</label><p><button name="decision" value="approve">'+(canary?'Подтвердить тест':'Подтвердить изменение')+'</button></p></form></html>';
  const shown=auto?shell('Подтвердить и сохранить · GPT MAX','<h1>Подтвердить и сохранить</h1><p>После вашего личного подтверждения эта страница сразу сохранит показанное изменение и откроет квитанцию. Возвращаться в чат для записи не потребуется.</p><dl><dt>Проект</dt><dd><code>'+escape(p.project_id)+'</code></dd><dt>Исходная ревизия</dt><dd>'+p.base_revision+'</dd><dt>Срок (UTC)</dt><dd>'+escape(p.expires_at)+'</dd><dt>Хеш изменения</dt><dd><code>'+p.content_hash+'</code></dd></dl><h2>'+escape(view.diff.after.title)+'</h2><pre class="payload">'+escape(view.diff.after.body)+'</pre><details><summary>Полный diff, прежний текст и источники</summary><pre>'+escape(JSON.stringify(view,null,2))+'</pre></details>'+html.slice(html.indexOf('<form'),html.indexOf('</form>')+7).replace('value="approve"','value="'+autoDecision+'"').replace('Подтвердить изменение</button>','Подтвердить и сохранить</button>')):html;
  return new Response(shown,{headers:{...uiHeaders,'Content-Type':'text/html; charset=utf-8','Set-Cookie':'__Host-gptmax-approval='+session+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=600','X-GPT-Max-Request-ID':request}});
 }
 if(req.method!=='POST')refuse('method_not_allowed',405);
 if(req.headers.get('origin')!==url.origin||req.headers.get('sec-fetch-site')!=='same-origin'||req.headers.get('sec-fetch-mode')!=='navigate'||req.headers.get('sec-fetch-dest')!=='document'||!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))refuse('ui_origin_or_navigation_required');
 const reader=req.body?.getReader();let length=0;const chunks=[];if(reader)for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>8192){await reader.cancel();refuse('ui_request_too_large',413);}chunks.push(value);}
 const data=new Uint8Array(length);let offset=0;for(const c of chunks){data.set(c,offset);offset+=c.length;}const form=new URLSearchParams(new TextDecoder('utf-8',{fatal:true}).decode(data));
 if([...form.keys()].some((k,i,a)=>a.indexOf(k)!==i)||[...form.keys()].some(k=>!['proposal_id','csrf','content_hash','base_revision','acknowledge','decision'].includes(k))||form.get('acknowledge')!=='yes'||!['approve',autoDecision].includes(form.get('decision')))refuse('explicit_ui_confirmation_required');
 const cookie=(req.headers.get('cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('__Host-gptmax-approval='))?.split('=')[1];if(!cookie||!/^[a-f0-9]{64}$/.test(cookie))refuse('csrf_session_required');
 const auto=form.get('decision')===autoDecision;
 const c=await query(env.DB,'SELECT * FROM gpt_p31_csrf WHERE session_hash=?',await hash(cookie)).first();
 const boundEpoch=c?await query(env.DB,'SELECT epoch FROM gpt_p31_epochs WHERE project_id=?',c.project_id).first():null;
 if(!c||c.actor_id!==actor||c.proposal_id!==form.get('proposal_id')||c.form_hash!==await formPin(hash,form.get('csrf')||'','memory_save',auto,boundEpoch?.epoch)||c.content_hash!==form.get('content_hash')||String(c.base_revision)!==form.get('base_revision'))refuse('csrf_or_proposal_binding_invalid');
 if(auto&&await query(env.DB,'SELECT id FROM gpt_p31_changes WHERE proposal_id=? AND actor_id=? AND project_id=? AND content_hash=? AND base_revision=?',c.proposal_id,actor,c.project_id,c.content_hash,c.base_revision).first())return uiReplay(env.DB,'memory_save',c.project_id,actor,request,'/write',c.proposal_id,uiHeaders);
 if(c.used_at||Date.parse(c.expires_at)<=Date.now())refuse('csrf_or_proposal_binding_invalid');
 const proposed=await query(env.DB,'SELECT record FROM gpt_p31_proposals WHERE id=?',c.proposal_id).first();writeScope(env,c.project_id,JSON.parse(proposed.record).preflight===true);if(!(env.GPT_MAX_ALLOWED_PROJECTS||'').split(',').includes(c.project_id))refuse('project_denied');
 const epoch=auto?boundEpoch:await query(env.DB,'SELECT epoch FROM gpt_p31_epochs WHERE project_id=?',c.project_id).first();
 const approval=query(env.DB,'INSERT INTO gpt_p31_approvals VALUES(?,?,?,?,?,?,?,?,?,?,NULL,?)',uid(),c.proposal_id,actor,c.project_id,c.content_hash,c.base_revision,epoch.epoch,c.session_hash,now(),c.expires_at,request);
 if(auto){if(JSON.parse(proposed.record).preflight)refuse('preflight_cannot_commit');const saved=await commit(env.DB,actor,{phase:'commit',project_id:c.project_id,proposal_id:c.proposal_id,idempotency_key:'ui_memory_'+c.proposal_id},uid(),approval,env);if(saved.replayed)return uiReplay(env.DB,'memory_save',c.project_id,actor,request,'/write',c.proposal_id,uiHeaders);return saveRedirect('/write',c.proposal_id,request,{...uiHeaders,'Set-Cookie':'__Host-gptmax-approval=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0'});}
 try{await approval.run();}catch(error){const failure=commitFailure(error);throw Object.assign(new WriteRefused(failure.code,failure.status),{retry_policy:failure.retry_policy});}
 return new Response('<!doctype html><meta charset="utf-8"><title>GPT MAX</title><p>'+(JSON.parse(proposed.record).preflight?'Тест подтверждён. Данные памяти не изменены.':'Изменение одобрено. Оно ещё не сохранено.')+'</p>',{headers:{...uiHeaders,'Content-Type':'text/html; charset=utf-8','Set-Cookie':'__Host-gptmax-approval=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0','X-GPT-Max-Request-ID':request}});
}

const tables=['state','source_revisions','source_heads','memory_revisions','memory_heads','proposals','approvals','changes'];
const sourceTables=['source_proposals','source_approvals','source_changes','source_events'];
const tableName=t=>sourceTables.includes(t)?'gpt_p33_'+t:'gpt_p31_'+t;
function guardHistory(record,phase){
 const result=scanData(record,{maxChars:2097152});
 if(result.status==='secret')refuse('history_secret_'+phase+'_blocked',403);
 if(result.status==='limit')refuse('history_scan_limit',413);
 if(result.status==='invalid')refuse('history_invalid_input',400);
}
export async function exportHistory(db,actor,pid){
 await state(db,actor,pid);const payload={};
 const extended=!!await db.prepare("SELECT name FROM sqlite_master WHERE name='gpt_p33_source_events'").first();const selected=extended?[...tables,...sourceTables]:tables;
 const receiptTable=!!await db.prepare("SELECT name FROM sqlite_master WHERE name='gpt_p2_check_receipts'").first();
 const batch=await db.batch([...selected.map(t=>query(db,'SELECT * FROM '+tableName(t)+' WHERE project_id=?',pid)),query(db,'SELECT * FROM gpt_p2_projects WHERE id=? AND owner_id=?',pid,actor),query(db,'SELECT s.* FROM gpt_p2_snapshots s JOIN gpt_p2_projects p ON p.snapshot_id=s.id WHERE p.id=? AND s.owner_id=?',pid,actor),query(db,'SELECT * FROM gpt_p2_audit WHERE project_id=? AND actor_id=? ORDER BY created_at,request_id',pid,actor),...(receiptTable?[query(db,'SELECT * FROM gpt_p2_check_receipts WHERE project_id=? AND actor_id=? ORDER BY created_at,request_id',pid,actor)]:[])]);
 selected.forEach((t,i)=>{payload[t]=batch[i].results.sort((a,b)=>canonical(a).localeCompare(canonical(b)));});
 const hashes={};for(const t of selected)hashes[t]=await hash(canonical(payload[t]));
 const project=batch[selected.length].results[0],snapshot=batch[selected.length+1].results[0];
 if(JSON.parse(snapshot.record).payload.projects.some(p=>p.id!==pid))refuse('base_snapshot_not_project_isolated',409);
 const legacy={project,snapshot,audit:batch[selected.length+2].results,...(receiptTable?{check_receipts:batch[selected.length+3].results}:{})};
 const record={format:'gpt-max-p31-history',schema_version:receiptTable?3:extended?2:1,...(receiptTable?{memory_schema_version:extended?2:1}:{}),project_id:pid,payload,hashes,counts:Object.fromEntries(selected.map(t=>[t,payload[t].length])),legacy};record.sha256=await hash(canonical(record));
 guardHistory(record,'export');
 if(new TextEncoder().encode(canonical(record)).length>2097152)refuse('history_export_bound',413);return record;
}
export async function restoreHistory(db,record,pin){
 guardHistory(record,'restore');
 if(!object(record)||record.format!=='gpt-max-p31-history'||![1,2,3].includes(record.schema_version)||!id(record.project_id)||await hash(canonical(record))!==pin)refuse('history_pin_invalid',400);
 const {sha256,...unsigned}=record;if(await hash(canonical(unsigned))!==sha256)refuse('history_corrupt',400);
 if(record.schema_version===3&&![1,2].includes(record.memory_schema_version)||record.schema_version!==3&&Object.hasOwn(record.legacy??{},'check_receipts'))refuse('history_schema_invalid',400);
 const selected=(record.schema_version===3?record.memory_schema_version:record.schema_version)===2?[...tables,...sourceTables]:tables;
 if(!object(record.payload)||Object.keys(record.payload).sort().join()!==[...selected].sort().join())refuse('history_schema_invalid',400);
 for(const t of selected)if(!Array.isArray(record.payload[t])||record.payload[t].length!==record.counts[t]||await hash(canonical(record.payload[t]))!==record.hashes[t]||record.payload[t].some(r=>r.project_id!==record.project_id))refuse('history_integrity',400);
 // Isolated restore only. No triggers with side effects are bypassed in a live DB.
 const existing=await query(db,'SELECT count(*) n FROM gpt_p31_state').first();if(existing.n)refuse('isolated_empty_restore_required',409);
 const triggers=await db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name IN ('p31_commit_apply','p31_approval_created','p31_commit_gate','p31_approval_gate','p33_commit_apply','p33_approval_created','p33_commit_gate','p33_approval_gate')").all();if(triggers.results.length)refuse('isolated_restore_schema_required',409);
 if(record.legacy?.project?.id!==record.project_id||record.legacy.project.owner_id!==record.payload.state[0]?.owner_id||record.legacy.snapshot.id!==record.legacy.project.snapshot_id||await hash(record.legacy.snapshot.record)!==record.legacy.snapshot.file_hash)refuse('history_base_integrity',400);
 if(record.schema_version===3){if(!Array.isArray(record.legacy.check_receipts))refuse('history_receipts_invalid',400);for(const row of record.legacy.check_receipts){if(row.actor_id!==record.payload.state[0].owner_id||row.project_id!==record.project_id)refuse('history_receipt_scope',400);await validateCheckReceipt(row,record.legacy.audit.find(a=>a.request_id===row.request_id));}}
 const commands=[query(db,'INSERT INTO gpt_p2_snapshots VALUES(?,?,?,?,?)',...['id','owner_id','record','file_hash','imported_at'].map(k=>record.legacy.snapshot[k])),query(db,'INSERT INTO gpt_p2_projects VALUES(?,?,?)',record.legacy.project.id,record.legacy.project.owner_id,record.legacy.project.snapshot_id)];
 for(const a of record.legacy.audit){if(a.project_id!==record.project_id)refuse('history_audit_scope',400);commands.push(query(db,'INSERT INTO gpt_p2_audit VALUES(?,?,?,?,?,?)',...['request_id','actor_id','project_id','event','outcome','created_at'].map(k=>a[k])));}
 if(record.schema_version===3)for(const row of record.legacy.check_receipts)commands.push(insertCheckReceipt(db,row));
 for(const t of selected)for(const row of record.payload[t]){const keys=Object.keys(row);if(keys.some(k=>!/^[a-z_]+$/.test(k)))refuse('history_column_invalid',400);commands.push(query(db,'INSERT INTO '+tableName(t)+'('+keys.join(',')+') VALUES('+keys.map(()=>'?').join(',')+')',...keys.map(k=>row[k])));}
 commands.push(query(db,'INSERT INTO gpt_p31_epochs VALUES(?,?)',record.project_id,uid()));await db.batch(commands);
 // Never restore CSRF sessions; new epoch invalidates every exported approval.
 return {status:'restored_isolated',project_id:record.project_id,active_revision:record.payload.state[0].revision,approvals_reauthorisation_required:true};
}
