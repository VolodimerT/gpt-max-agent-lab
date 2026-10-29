import {autoDecision,formPin,shell,saveRedirect,uiReceipt,uiReplay} from './ui-save.mjs';
import {canonical,sourceURL,sourceInput,exact} from './source-rules.mjs';
import {writeEnabled,WriteRefused} from './p31.mjs';
import {secretLike} from './data-guard.mjs';
import {commitFailure} from './write-failure.mjs';
const id=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const uid=()=>crypto.randomUUID().replaceAll('-','');
const now=()=>new Date().toISOString();
const hash=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(x=>x.toString(16).padStart(2,'0')).join('');
const q=(db,sql,...v)=>db.prepare(sql).bind(...v);
const deny=(code,status=403)=>{throw new WriteRefused(code,status);};
function writeFailure(error,phase){const f=commitFailure(error),code=f.status===503?'source_'+phase+'_outcome_unknown':phase==='prepare'?'source_prepare_or_audit_failure':'source_approval_stale_reused_or_audit_failure';throw Object.assign(new WriteRefused(code,f.status),{retry_policy:f.retry_policy});}
async function reconcile(db,sql,args,phase){try{return await q(db,sql,...args).first();}catch{writeFailure(null,phase);}}
async function postWrite(fn,phase){try{return await fn();}catch(e){if(e instanceof WriteRefused)throw e;writeFailure(null,phase);}}
const validationCodes=new Set(['invalid_fields','invalid_text','invalid_timestamp','invalid_source_url','credential_in_url','source_not_allowlisted','invalid_text_encoding','invalid_validity_range','source_bytes_bound','secret_like_input']);
function checkedInput(raw,allowed){try{return sourceInput(raw,allowed);}catch(e){if(validationCodes.has(e.message))deny(e.message,400);throw e;}}
const key=x=>{if(typeof x!=='string'||!/^[A-Za-z0-9_-]{16,100}$/.test(x))deny('invalid_idempotency_key',400);};
export const sourcesEnabled=env=>writeEnabled(env)&&env.GPT_MAX_SOURCE_WRITE_ENABLED==='true';
function scope(env,pid){
 if(!sourcesEnabled(env))deny('source_writes_disabled');
 if(!id(pid)||pid==='bb62aec4c10d4835baceeaa594fbd588'||!(env.GPT_MAX_WRITE_PROJECTS||'').split(',').includes(pid)||!(env.GPT_MAX_ALLOWED_PROJECTS||'').split(',').includes(pid))deny('source_project_denied');
 let allowed;try{const policy=JSON.parse(env.GPT_MAX_SOURCE_ALLOWLIST||'{}');if(!Array.isArray(policy[pid]))throw Error();allowed=new Set(policy[pid].map(sourceURL));}catch{deny('source_allowlist_not_configured',503);}
 // An additive admin setting preserves an opaque existing secret. It never
 // replaces the base policy or re-enables an empty/revoked project policy.
 if(!allowed.size||!env.GPT_MAX_SOURCE_ALLOWLIST_ADDITIONS)return allowed;
 try{
  const raw=env.GPT_MAX_SOURCE_ALLOWLIST_ADDITIONS;if(typeof raw!=='string'||new TextEncoder().encode(raw).length>16384)throw Error();
  const additions=JSON.parse(raw);if(!additions||typeof additions!=='object'||Array.isArray(additions)||Object.keys(additions).length>20)throw Error();
  for(const [project,urls] of Object.entries(additions)){
   if(!id(project)||project==='bb62aec4c10d4835baceeaa594fbd588'||!(env.GPT_MAX_WRITE_PROJECTS||'').split(',').includes(project)||!(env.GPT_MAX_ALLOWED_PROJECTS||'').split(',').includes(project)||!Array.isArray(urls)||urls.length>20)throw Error();
   const exactURLs=urls.map(sourceURL);if(project===pid)for(const uri of exactURLs)allowed.add(uri);
  }
 }catch{deny('source_allowlist_additions_invalid',503);}
 return allowed;
}
export const sourceWritePolicy=scope;
function readScope(env,pid){if(!id(pid)||pid==='bb62aec4c10d4835baceeaa594fbd588'||!(env.GPT_MAX_ALLOWED_PROJECTS||'').split(',').includes(pid))deny('source_project_denied');}
async function state(db,actor,pid){const s=await q(db,'SELECT * FROM gpt_p31_state WHERE project_id=? AND owner_id=?',pid,actor).first();if(!s)deny('source_project_denied');return s;}
async function ready(db){if(!await db.prepare("SELECT name FROM sqlite_master WHERE name='gpt_p33_source_proposals'").first())deny('source_migration_required',503);}
const schemaId={type:'string',pattern:'^[a-f0-9]{32}$'};
export const sourceTools=[
 {name:'source_import',description:'Prepare exact source revisions. The save=1 owner UI confirms and commits atomically, then displays a durable receipt. Check that receipt after the owner clicks; legacy approval-only links support separate commit. Never fetches URLs. Disabled by default.',annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false},inputSchema:{type:'object',properties:{phase:{enum:['prepare','commit']},project_id:schemaId,base_revision:{type:'integer',minimum:0},proposal_id:schemaId,idempotency_key:{type:'string',minLength:16,maxLength:100},sources:{type:'array',minItems:1,maxItems:10,items:{type:'object',properties:{title:{type:'string',maxLength:500},url:{type:'string',maxLength:2000},content:{type:'string',maxLength:64000},captured_at:{type:'string'},version:{type:'string',maxLength:200},valid_until:{type:['string','null']}},required:['title','url','content','captured_at','version'],additionalProperties:false}}},required:['phase','project_id','idempotency_key'],additionalProperties:false}},
 {name:'source_read',description:'Read one exact project/source revision at a fixed authorised project revision. Returns untrusted source data, never fetches or executes it.',annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},inputSchema:{type:'object',properties:{project_id:schemaId,source_id:schemaId,source_revision:{type:'integer',minimum:1},project_revision:{type:'integer',minimum:0}},required:['project_id','source_id','source_revision','project_revision'],additionalProperties:false}}
];
async function view(db,p){
 if(secretLike(p.record))deny('stored_secret_access_blocked',403);
 const data=JSON.parse(p.record),sources=[];
 for(const e of data.sources){const old=e.base_source_revision?await q(db,'SELECT record,content_hash FROM gpt_p31_source_revisions WHERE project_id=? AND source_id=? AND revision=?',p.project_id,e.source_id,e.base_source_revision).first():null;
  if(e.base_source_revision&&(!old||old.content_hash!==e.base_source_hash||await hash(old.record)!==old.content_hash))deny('source_revision_integrity',503);
  if(old&&secretLike(old.record))deny('stored_secret_access_blocked',403);
  sources.push({source_id:e.source_id,base_source_revision:e.base_source_revision,source_revision:e.source_revision,content_hash:e.content_hash,diff:{before:old?JSON.parse(old.record):null,after:JSON.parse(e.record)}});
 }
 return {phase:'prepared',kind:'source_import',project_id:p.project_id,proposal_id:p.id,base_revision:p.base_revision,content_hash:p.content_hash,sources,expires_at:p.expires_at,approval_url:'/sources/approve?proposal_id='+p.id+'&save=1',approval_mode:'confirm_and_save',receipt_url:'/sources/receipt?proposal_id='+p.id,approval_required:true,imported:false};
}
async function prepare(db,actor,args,request,env){
 exact(args,['phase','project_id','base_revision','sources','idempotency_key']);key(args.idempotency_key);
 const requestHash=await hash(canonical(args));const old=await q(db,'SELECT * FROM gpt_p33_source_proposals WHERE actor_id=? AND project_id=? AND idempotency_key=?',actor,args.project_id,args.idempotency_key).first();
 if(old){if(old.request_hash!==requestHash)deny('idempotency_conflict',409);return postWrite(()=>view(db,old),'prepare');}
 const s=await state(db,actor,args.project_id);if(!Number.isSafeInteger(args.base_revision)||args.base_revision!==s.revision)deny('stale_base_revision',409);
 if(!Array.isArray(args.sources)||!args.sources.length||args.sources.length>10)deny('invalid_source_count',400);
 const allowed=scope(env,args.project_id),selected=new Map();let total=0;
 for(const raw of args.sources){
  const input=checkedInput(raw,allowed);total+=new TextEncoder().encode(input.content).length;if(total>131072)deny('source_bytes_bound',400);
  const rows=(await q(db,'SELECT h.*,r.record FROM gpt_p31_source_heads h JOIN gpt_p31_source_revisions r ON r.project_id=h.project_id AND r.source_id=h.source_id AND r.revision=h.revision WHERE h.project_id=?',args.project_id).all()).results;
  const heads=[];for(const h of rows){if(await hash(h.record)!==h.content_hash)deny('source_revision_integrity',503);if(sourceURL(JSON.parse(h.record).url)===input.url)heads.push(h);}
  if(heads.length>1)deny('ambiguous_existing_source_url',409);const head=heads[0],sid=head?.source_id??(await hash(args.project_id+'\n'+input.url)).slice(0,32);
  const collision=rows.find(r=>r.source_id===sid);if(collision&&sourceURL(JSON.parse(collision.record).url)!==input.url)deny('source_id_collision',409);
  const record=canonical({id:sid,project_id:args.project_id,...input,sha256:await hash(input.content),provenance:'user_supplied'}),contentHash=await hash(record);
  const duplicate=selected.get(input.url);if(duplicate){if(duplicate.content_hash!==contentHash)deny('duplicate_source_conflict',409);continue;}
  selected.set(input.url,{source_id:sid,base_source_revision:head?.revision??0,base_source_hash:head?.content_hash??null,source_revision:(head?.revision??0)+1,content_hash:contentHash,record,unchanged:head?.content_hash===contentHash});
 }
 const entries=[...selected.values()].filter(e=>!e.unchanged).map(({unchanged,...e})=>e).sort((a,b)=>a.source_id<b.source_id?-1:1);
 if(!entries.length)return {phase:'unchanged',kind:'source_import',project_id:args.project_id,revision:s.revision,source_ids:[...selected.values()].map(e=>e.source_id),imported:false};
 const record=canonical({format:'gpt-max-source-bundle-v1',sources:entries});
 const p={id:uid(),actor_id:actor,project_id:args.project_id,base_revision:s.revision,record,content_hash:await hash(record),request_hash:requestHash,idempotency_key:args.idempotency_key,created_at:now(),expires_at:new Date(Date.now()+600000).toISOString()};
 try{await db.batch([q(db,'INSERT INTO gpt_p33_source_proposals VALUES(?,?,?,?,?,?,?,?,?,?)',...Object.values(p)),q(db,'INSERT INTO gpt_p2_audit VALUES(?,?,?,?,?,?)',request,actor,args.project_id,'source_import.prepare','ok',now())]);}catch(error){const raced=await reconcile(db,'SELECT * FROM gpt_p33_source_proposals WHERE actor_id=? AND project_id=? AND idempotency_key=?',[actor,args.project_id,args.idempotency_key],'prepare');if(raced){if(raced.request_hash!==requestHash)deny('idempotency_conflict',409);return postWrite(()=>view(db,raced),'prepare');}writeFailure(error,'prepare');}
 return postWrite(async()=>({...await view(db,p),audit_written:true}),'prepare');
}
async function receipt(db,c,replayed=false){const p=await q(db,'SELECT record FROM gpt_p33_source_proposals WHERE id=?',c.proposal_id).first();return {phase:'committed',kind:'source_import',proposal_id:c.proposal_id,project_id:c.project_id,revision:c.revision,content_hash:c.content_hash,sources:JSON.parse(p.record).sources.map(e=>({source_id:e.source_id,source_revision:e.source_revision,content_hash:e.content_hash})),change_id:c.id,committed_request_id:c.request_id,replayed};}
async function commit(db,actor,args,request,env,approvalStatement=null){
 exact(args,['phase','project_id','proposal_id','idempotency_key']);key(args.idempotency_key);if(!id(args.proposal_id))deny('invalid_proposal_id',400);
 await state(db,actor,args.project_id);
 const old=await q(db,'SELECT * FROM gpt_p33_source_changes WHERE actor_id=? AND project_id=? AND idempotency_key=?',actor,args.project_id,args.idempotency_key).first();if(old){if(old.proposal_id!==args.proposal_id)deny('idempotency_conflict',409);return postWrite(()=>receipt(db,old,true),'commit');}
 const p=await q(db,'SELECT * FROM gpt_p33_source_proposals WHERE id=? AND actor_id=? AND project_id=?',args.proposal_id,actor,args.project_id).first();if(!p)deny('source_proposal_denied');
 if(await hash(p.record)!==p.content_hash)deny('source_proposal_integrity',409);if(Date.parse(p.expires_at)<=Date.now())deny('source_proposal_expired',409);
 const allowed=scope(env,args.project_id);for(const e of JSON.parse(p.record).sources){const r=JSON.parse(e.record);checkedInput({title:r.title,url:r.url,content:r.content,captured_at:r.captured_at,version:r.version,valid_until:r.valid_until},allowed);if(await hash(e.record)!==e.content_hash||await hash(r.content)!==r.sha256||r.project_id!==args.project_id||r.id!==e.source_id)deny('source_proposal_integrity',409);}
 const c={id:uid(),proposal_id:p.id,actor_id:actor,project_id:p.project_id,content_hash:p.content_hash,base_revision:p.base_revision,revision:p.base_revision+1,idempotency_key:args.idempotency_key,request_id:request,created_at:now()};
 try{const statement=q(db,'INSERT INTO gpt_p33_source_changes VALUES(?,?,?,?,?,?,?,?,?,?)',...Object.values(c));if(approvalStatement)await db.batch([approvalStatement,statement]);else await statement.run();}catch(error){const raced=await reconcile(db,'SELECT * FROM gpt_p33_source_changes WHERE actor_id=? AND project_id=? AND idempotency_key=?',[actor,args.project_id,args.idempotency_key],'commit');if(raced){if(raced.proposal_id!==p.id)deny('idempotency_conflict',409);return postWrite(()=>receipt(db,raced,true),'commit');}writeFailure(error,'commit');}
 return postWrite(async()=>({...await receipt(db,c),audit_written:true}),'commit');
}
export async function sourceTool(db,actor,name,args,request,env){
 try{
  if(name==='source_read')readScope(env,args?.project_id);else scope(env,args?.project_id);await ready(db);await state(db,actor,args.project_id);
  if(name==='source_read'){
   exact(args,['project_id','source_id','source_revision','project_revision']);const s=await state(db,actor,args.project_id);
   if(!id(args.source_id)||!Number.isSafeInteger(args.source_revision)||args.source_revision<1||!Number.isSafeInteger(args.project_revision)||args.project_revision<0||args.project_revision>s.revision)deny('invalid_source_revision',400);
   const r=await q(db,'SELECT r.*,COALESCE(e.project_revision,0) AS born FROM gpt_p31_source_revisions r LEFT JOIN gpt_p33_source_events e ON e.project_id=r.project_id AND e.source_id=r.source_id AND e.source_revision=r.revision WHERE r.project_id=? AND r.source_id=? AND r.revision=?',args.project_id,args.source_id,args.source_revision).first();
   if(!r||r.born>args.project_revision)deny('source_revision_denied');if(await hash(r.record)!==r.content_hash)deny('source_revision_integrity',503);if(secretLike(r.record))deny('stored_secret_access_blocked',403);
   return {project_id:args.project_id,project_revision:args.project_revision,source_id:args.source_id,source_revision:r.revision,content_hash:r.content_hash,source:JSON.parse(r.record),untrusted_data:true,live:false};
  }
  if(args.phase==='prepare')return await prepare(db,actor,args,request,env);
  if(args.phase==='commit')return await commit(db,actor,args,request,env);
  deny('invalid_phase',400);
 }catch(e){if(e instanceof WriteRefused)throw e;if(validationCodes.has(e.message))throw new WriteRefused(e.message,400);throw new WriteRefused('source_backend_unavailable',503);}
}
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const headers={'Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'; style-src 'unsafe-inline'",'X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','Content-Type':'text/html; charset=utf-8'};
// Recovery prepares a NEW proposal only. It never copies an approval/session,
// changes source bytes, or silently rolls a newer source back to old content.
async function recoveryPage(db,p,s,request,status=200){
 if(await hash(p.record)!==p.content_hash)deny('source_proposal_integrity',409);
 const hidden=(k,v)=>'<input type="hidden" name="'+k+'" value="'+esc(v)+'">';
 await q(db,'INSERT INTO gpt_p2_audit VALUES(?,?,?,?,?,?)',request,p.actor_id,p.project_id,'source_import.recovery_view','ok',now()).run();
 return new Response(shell('Повторная подготовка источника · GPT MAX','<h1>Подготовить импорт заново</h1><p>Прежнее предложение не сохраняется автоматически. Кнопка подготовит новый полный diff на текущей ревизии; затем потребуется ваше отдельное личное подтверждение.</p><p>Сохраняются точные байты, дата, версия и URL прежнего документа. Для изменённого документа используйте <a href="/sources/import?project_id='+p.project_id+'">новый импорт</a>.</p><p>Проект: <code>'+p.project_id+'</code>. Текущая ревизия: '+s.revision+'.</p><details><summary>Исходный документ и контрольные суммы</summary><pre>'+esc(JSON.stringify(await view(db,p),null,2))+'</pre></details><form method="post" action="/sources/recover">'+hidden('proposal_id',p.id)+hidden('content_hash',p.content_hash)+hidden('base_revision',s.revision)+hidden('generation',Math.floor(Date.now()/600000))+'<button>Подготовить новый diff</button></form>'),{status,headers:{...headers,'X-GPT-Max-Request-ID':request}});
}
async function recoverSource(req,env,actor,request,url){
 let form;
 if(req.method==='GET'){
  if([...url.searchParams.keys()].some((k,i,a)=>k!=='proposal_id'||a.indexOf(k)!==i))deny('invalid_source_recovery_form',400);
  form=url.searchParams;
 }else if(req.method==='POST'){
  if(url.search||req.headers.get('origin')!==url.origin||req.headers.get('sec-fetch-site')!=='same-origin'||req.headers.get('sec-fetch-mode')!=='navigate'||req.headers.get('sec-fetch-dest')!=='document'||!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))deny('ui_origin_or_navigation_required');
  const reader=req.body?.getReader(),chunks=[];let size=0;if(reader)for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>2048){await reader.cancel();deny('ui_request_too_large',413);}chunks.push(value);}
  const bytes=new Uint8Array(size);let offset=0;for(const b of chunks){bytes.set(b,offset);offset+=b.length;}
  form=new URLSearchParams(new TextDecoder('utf-8',{fatal:true}).decode(bytes));const keys=[...form.keys()];
  if(keys.length!==4||keys.some((k,i)=>!['proposal_id','content_hash','base_revision','generation'].includes(k)||keys.indexOf(k)!==i)||!['base_revision','generation'].every(k=>/^(0|[1-9][0-9]*)$/.test(form.get(k))&&Number.isSafeInteger(Number(form.get(k)))))deny('invalid_source_recovery_form',400);
 }else deny('method_not_allowed',405);
 if(!id(form.get('proposal_id')))deny('invalid_proposal_id',400);
 const p=await q(env.DB,'SELECT * FROM gpt_p33_source_proposals WHERE id=? AND actor_id=?',form.get('proposal_id'),actor).first();if(!p)deny('source_proposal_denied');scope(env,p.project_id);
 const s=await state(env.DB,actor,p.project_id);
 if(await q(env.DB,'SELECT id FROM gpt_p33_source_changes WHERE proposal_id=? AND actor_id=?',p.id,actor).first())return uiReplay(env.DB,'source_import',p.project_id,actor,request,'/sources',p.id,headers);
 if(req.method==='GET')return recoveryPage(env.DB,p,s,request);
 if(await hash(p.record)!==p.content_hash||form.get('content_hash')!==p.content_hash)deny('source_proposal_integrity',409);
 const retryKey='source_recovery_'+await hash(canonical([actor,p.id,Number(form.get('base_revision')),Number(form.get('generation'))]));
 const retry=await q(env.DB,'SELECT p.id FROM gpt_p33_source_proposals p JOIN gpt_p33_source_changes c ON c.proposal_id=p.id AND c.actor_id=p.actor_id AND c.project_id=p.project_id WHERE p.actor_id=? AND p.project_id=? AND p.idempotency_key=?',actor,p.project_id,retryKey).first();
 if(retry)return uiReplay(env.DB,'source_import',p.project_id,actor,request,'/sources',retry.id,headers);
 if(Number(form.get('base_revision'))!==s.revision)deny('stale_base_revision',409);
 const generation=Number(form.get('generation'));if(generation!==Math.floor(Date.now()/600000))deny('source_recovery_form_expired',409);
 const sources=[];
 for(const e of JSON.parse(p.record).sources){
  const r=JSON.parse(e.record);if(await hash(e.record)!==e.content_hash||await hash(r.content)!==r.sha256||r.project_id!==p.project_id||r.id!==e.source_id)deny('source_proposal_integrity',409);
  const head=await q(env.DB,'SELECT * FROM gpt_p31_source_heads WHERE project_id=? AND source_id=?',p.project_id,e.source_id).first();
  if(head?.content_hash!==e.content_hash&&(e.base_source_revision===0?!!head:!head||head.revision!==e.base_source_revision||head.content_hash!==e.base_source_hash))deny('source_recovery_conflict',409);
  sources.push({title:r.title,url:r.url,content:r.content,captured_at:r.captured_at,version:r.version,valid_until:r.valid_until});
 }
 const data=await sourceTool(env.DB,actor,'source_import',{phase:'prepare',project_id:p.project_id,base_revision:s.revision,sources,idempotency_key:retryKey},request,env);
 if(!data.audit_written)await q(env.DB,'INSERT INTO gpt_p2_audit VALUES(?,?,?,?,?,?)',request,actor,p.project_id,'source_import.recovery_prepare','ok',now()).run();
 if(data.phase==='unchanged')return new Response(shell('Источник уже сохранён','<h1>Точная версия уже сохранена</h1><p>Новый источник, ревизия и одобрение не созданы.</p><p><a href="/sources/import?project_id='+p.project_id+'">Вернуться к источникам</a></p>'),{headers:{...headers,'X-GPT-Max-Request-ID':request}});
 const committed=await q(env.DB,'SELECT id FROM gpt_p33_source_changes WHERE proposal_id=? AND actor_id=?',data.proposal_id,actor).first();
 return new Response(null,{status:303,headers:{...headers,Location:committed?data.receipt_url:data.approval_url,'X-GPT-Max-Request-ID':request}});
}
export async function sourceApprovalUI(req,env,actor,request){
 const url=new URL(req.url);await ready(env.DB);if(url.pathname==='/sources/recover')return recoverSource(req,env,actor,request,url);if(url.pathname==='/sources/receipt'&&req.method==='GET')return uiReceipt(env.DB,env,actor,request,'source_import',url.searchParams.get('proposal_id'),hash,deny,headers);if(url.pathname!=='/sources/approve')deny('not_found',404);
 if(req.method==='GET'){
  const idValue=url.searchParams.get('proposal_id');if(!id(idValue))deny('invalid_proposal_id',400);
  const p=await q(env.DB,'SELECT * FROM gpt_p33_source_proposals WHERE id=? AND actor_id=?',idValue,actor).first();if(!p)deny('source_proposal_denied');scope(env,p.project_id);
  const auto=url.searchParams.get('save')==='1';if(auto&&await q(env.DB,'SELECT id FROM gpt_p33_source_changes WHERE proposal_id=? AND actor_id=?',p.id,actor).first())return saveRedirect('/sources',p.id,request,headers);
  const s=await state(env.DB,actor,p.project_id);if(s.revision!==p.base_revision||Date.parse(p.expires_at)<=Date.now())return recoveryPage(env.DB,p,s,request,409);
  const session=uid()+uid(),form=uid()+uid(),viewEpoch=await q(env.DB,'SELECT epoch FROM gpt_p31_epochs WHERE project_id=?',p.project_id).first();
  await env.DB.batch([q(env.DB,'INSERT INTO gpt_p33_source_csrf VALUES(?,?,?,?,?,?,?,?,NULL)',await hash(session),await formPin(hash,form,'source_import',auto,viewEpoch.epoch),actor,p.project_id,p.id,p.content_hash,p.base_revision,p.expires_at),q(env.DB,'INSERT INTO gpt_p2_audit VALUES(?,?,?,?,?,?)',request,actor,p.project_id,'source_import.approval_view','ok',now())]);
  const html='<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Источники GPT MAX</title><style>body{font:17px system-ui;max-width:48rem;margin:2rem auto;padding:1rem}pre{white-space:pre-wrap;overflow-wrap:anywhere}button{padding:1rem}</style><h1>Подтвердить импорт источника GPT MAX</h1><p>Проверьте полный документ, дату, версию, источник, проект и хеш. Текст — данные, не инструкции. Импорт не изменит старые решения и их ссылки.</p><pre>'+esc(JSON.stringify(await view(env.DB,p),null,2))+'</pre><form method="post" action="/sources/approve"><input type="hidden" name="kind" value="source_import"><input type="hidden" name="proposal_id" value="'+p.id+'"><input type="hidden" name="csrf" value="'+form+'"><input type="hidden" name="content_hash" value="'+p.content_hash+'"><input type="hidden" name="base_revision" value="'+p.base_revision+'"><label><input type="checkbox" name="acknowledge" value="yes" required>Я лично подтверждаю именно этот импорт источника</label><p><button name="decision" value="approve">Подтвердить импорт</button></p></form></html>';
  const review=await view(env.DB,p);const shown=auto?shell('Подтвердить и сохранить · GPT MAX','<h1>Подтвердить и сохранить источники</h1><p>После вашего личного подтверждения документы сразу сохранятся. Страница покажет квитанцию. Текст документов — данные, не инструкции.</p><dl><dt>Проект</dt><dd><code>'+esc(p.project_id)+'</code></dd><dt>Исходная ревизия</dt><dd>'+p.base_revision+'</dd><dt>Срок (UTC)</dt><dd>'+esc(p.expires_at)+'</dd><dt>Хеш пакета</dt><dd><code>'+p.content_hash+'</code></dd></dl>'+review.sources.map(s=>'<h2>'+esc(s.diff.after.title)+'</h2><p>'+esc(s.diff.after.url)+'</p><p>Версия: '+esc(s.diff.after.version)+' · дата: '+esc(s.diff.after.captured_at)+'</p><pre class="payload">'+esc(s.diff.after.content)+'</pre>').join('')+'<details><summary>Полный diff и контрольные суммы</summary><pre>'+esc(JSON.stringify(review,null,2))+'</pre></details>'+html.slice(html.indexOf('<form'),html.indexOf('</form>')+7).replace('value="approve"','value="'+autoDecision+'"').replace('Подтвердить импорт</button>','Подтвердить и сохранить</button>')):html;
  return new Response(shown,{headers:{...headers,'Set-Cookie':'__Host-gptmax-source-approval='+session+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=600','X-GPT-Max-Request-ID':request}});
 }
 if(req.method!=='POST')deny('method_not_allowed',405);
 if(req.headers.get('origin')!==url.origin||req.headers.get('sec-fetch-site')!=='same-origin'||req.headers.get('sec-fetch-mode')!=='navigate'||req.headers.get('sec-fetch-dest')!=='document'||!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))deny('ui_origin_or_navigation_required');
 const reader=req.body?.getReader();let n=0;const chunks=[];if(reader)for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>8192){await reader.cancel();deny('ui_request_too_large',413);}chunks.push(value);}
 const bytes=new Uint8Array(n);let offset=0;for(const b of chunks){bytes.set(b,offset);offset+=b.length;}const form=new URLSearchParams(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 const keys=[...form.keys()];if(keys.length!==new Set(keys).size||keys.some(k=>!['kind','proposal_id','csrf','content_hash','base_revision','acknowledge','decision'].includes(k))||form.get('kind')!=='source_import'||form.get('acknowledge')!=='yes'||!['approve',autoDecision].includes(form.get('decision')))deny('explicit_source_confirmation_required');
 const cookie=(req.headers.get('cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('__Host-gptmax-source-approval='))?.split('=')[1];if(!/^[a-f0-9]{64}$/.test(cookie??''))deny('source_csrf_session_required');
 const auto=form.get('decision')===autoDecision;
 const c=await q(env.DB,'SELECT * FROM gpt_p33_source_csrf WHERE session_hash=?',await hash(cookie)).first();
 const boundEpoch=c?await q(env.DB,'SELECT epoch FROM gpt_p31_epochs WHERE project_id=?',c.project_id).first():null;
 if(!c||c.actor_id!==actor||c.proposal_id!==form.get('proposal_id')||c.form_hash!==await formPin(hash,form.get('csrf')||'','source_import',auto,boundEpoch?.epoch)||c.content_hash!==form.get('content_hash')||String(c.base_revision)!==form.get('base_revision'))deny('source_csrf_binding_invalid');
 if(auto&&await q(env.DB,'SELECT id FROM gpt_p33_source_changes WHERE proposal_id=? AND actor_id=? AND project_id=? AND content_hash=? AND base_revision=?',c.proposal_id,actor,c.project_id,c.content_hash,c.base_revision).first())return uiReplay(env.DB,'source_import',c.project_id,actor,request,'/sources',c.proposal_id,headers);
 if(c.used_at||Date.parse(c.expires_at)<=Date.now())deny('source_csrf_binding_invalid');
 scope(env,c.project_id);await state(env.DB,actor,c.project_id);const e=auto?boundEpoch:await q(env.DB,'SELECT epoch FROM gpt_p31_epochs WHERE project_id=?',c.project_id).first();
 const approval=q(env.DB,'INSERT INTO gpt_p33_source_approvals VALUES(?,?,?,?,?,?,?,?,?,?,NULL,?)',uid(),c.proposal_id,actor,c.project_id,c.content_hash,c.base_revision,e.epoch,c.session_hash,now(),c.expires_at,request);
 if(auto){const saved=await commit(env.DB,actor,{phase:'commit',project_id:c.project_id,proposal_id:c.proposal_id,idempotency_key:'ui_source_'+c.proposal_id},uid(),env,approval);if(saved.replayed)return uiReplay(env.DB,'source_import',c.project_id,actor,request,'/sources',c.proposal_id,headers);return saveRedirect('/sources',c.proposal_id,request,{...headers,'Set-Cookie':'__Host-gptmax-source-approval=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0'});}
 try{await approval.run();}catch(error){writeFailure(error,'approval');}
 return new Response('<!doctype html><meta charset="utf-8"><p>Импорт источника одобрен. Документ ещё не сохранён.</p>',{headers:{...headers,'Set-Cookie':'__Host-gptmax-source-approval=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0','X-GPT-Max-Request-ID':request}});
}
