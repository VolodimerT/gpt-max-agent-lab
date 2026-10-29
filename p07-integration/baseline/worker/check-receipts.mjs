// Owner/project operational audit receipts, never project memory or execution.
// No prompts, source passages, memory bodies, task titles or credentials persist.
const events=new Set(['release_status','release_status.http','acceptance_check','acceptance_check.http']);
const stable=v=>Array.isArray(v)?'['+v.map(stable).join(',')+']':v!==null&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}':JSON.stringify(v);
const sha=async text=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(v=>v.toString(16).padStart(2,'0')).join('');
const id=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v),hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,keys)=>object(v)&&Object.keys(v).sort().join()===keys.slice().sort().join();
export class CheckReceiptError extends Error{constructor(code){super(code);this.status=503;}}
const reject=()=>{throw new CheckReceiptError('check_receipt_integrity');};
const rowKeys=['request_id','actor_id','project_id','event','revision','record','record_hash','created_at'];
const recordKeys=['format','request_id','actor_id','project_id','operation','transport','revision','build','report_hash','status','checks','critic','registry','personal_save_verified','acceptance','created_at'];

export async function validateCheckReceipt(row,audit){
 if(!exact(row,rowKeys)||!id(row.request_id)||!id(row.project_id)||typeof row.actor_id!=='string'||!events.has(row.event)||!Number.isSafeInteger(row.revision)||row.revision<0||typeof row.record!=='string'||new TextEncoder().encode(row.record).length>16384||!hash(row.record_hash)||await sha(row.record)!==row.record_hash)reject();
 let r;try{r=JSON.parse(row.record);}catch{reject();}
 const v2=r?.format==='gptmax.check-receipt.v2';
 if(!exact(r,v2?[...recordKeys,'owner_acceptance','limited_release_ready']:recordKeys)||!['gptmax.check-receipt.v1','gptmax.check-receipt.v2'].includes(r.format)||stable(r)!==row.record||r.request_id!==row.request_id||r.actor_id!==row.actor_id||r.project_id!==row.project_id||r.revision!==row.revision||r.created_at!==row.created_at||!['release_status','acceptance_check'].includes(r.operation)||!['mcp','site_http'].includes(r.transport)||row.event!==r.operation+(r.transport==='site_http'?'.http':''))reject();
 if(!audit||audit.request_id!==row.request_id||audit.actor_id!==row.actor_id||audit.project_id!==row.project_id||audit.event!==row.event||audit.outcome!=='ok'||audit.created_at!==row.created_at)reject();
 if(!exact(r.build,['version','source_tree_sha256'])||typeof r.build.version!=='string'||r.build.version.length>100||!hash(r.build.source_tree_sha256)||!hash(r.report_hash)||!['PASS_READBACK','INCOMPLETE_OR_EXPECTATION_FAILED'].includes(r.status)||!object(r.checks)||Object.keys(r.checks).length<5||Object.keys(r.checks).length>6||Object.keys(r.checks).some(k=>!['context_complete','summary_present','plan_fixed_revision','registry_complete','critic_coverage_complete','expected_task_present'].includes(k))||['context_complete','summary_present','plan_fixed_revision','registry_complete','critic_coverage_complete'].some(k=>!Object.hasOwn(r.checks,k))||Object.values(r.checks).some(v=>typeof v!=='boolean')||(r.status==='PASS_READBACK')!==Object.values(r.checks).every(Boolean))reject();
 if(!exact(r.critic,['counts','returned_assertions','extracted_assertions','complete'])||!exact(r.critic.counts,['VERIFIED','UNVERIFIED','CONFLICT','STALE'])||[...Object.values(r.critic.counts),r.critic.returned_assertions,r.critic.extracted_assertions].some(v=>!Number.isSafeInteger(v)||v<0)||typeof r.critic.complete!=='boolean'||r.critic.complete!==r.checks.critic_coverage_complete||Object.values(r.critic.counts).reduce((a,b)=>a+b,0)!==r.critic.returned_assertions||r.critic.returned_assertions>600||r.critic.returned_assertions>r.critic.extracted_assertions)reject();
 if(!exact(r.registry,['task_count','automation_count','tasks','tasks_omitted'])||[r.registry.task_count,r.registry.automation_count,r.registry.tasks_omitted].some(v=>!Number.isSafeInteger(v)||v<0)||!Array.isArray(r.registry.tasks)||r.registry.tasks.length>20||r.registry.task_count!==r.registry.tasks.length+r.registry.tasks_omitted||r.registry.tasks.some(t=>!exact(t,['task_id','state','assignee','result_present'])||!id(t.task_id)||!['proposed','approved','assigned','in_progress','blocked_owner','done','verified','cancelled'].includes(t.state)||![null,'owner','codex','work'].includes(t.assignee)||typeof t.result_present!=='boolean'))reject();
 if(typeof r.personal_save_verified!=='boolean'||!exact(r.acceptance,['server_readback','fresh_chat','android','release_approved'])||r.acceptance.server_readback!==(r.status==='PASS_READBACK'?'PASS':'INCOMPLETE'))reject();
 if(!v2){if(r.acceptance.fresh_chat!=='NOT_ATTESTED'||r.acceptance.android!=='NOT_ATTESTED'||r.acceptance.release_approved!==false)reject();}
 else{
  const o=r.owner_acceptance;
  if(!exact(o,['record_hash','profile_id','profile_sha256','context_request_id','release_request_id','accepted_baseline_revision','authority','os_attested'])||!hash(o.record_hash)||o.profile_id!=='gptmax.supervised.1.0'||!hash(o.profile_sha256)||!id(o.context_request_id)||!id(o.release_request_id)||o.context_request_id===o.release_request_id||!Number.isSafeInteger(o.accepted_baseline_revision)||o.accepted_baseline_revision<0||o.accepted_baseline_revision>r.revision||o.authority!=='owner_chat_reply_recorded_by_release_operator'||o.os_attested!==false||r.acceptance.fresh_chat!=='OWNER_ATTESTED_HISTORICAL_BASELINE'||r.acceptance.android!=='OWNER_ATTESTED_HISTORICAL_BASELINE'||r.acceptance.release_approved!==true||typeof r.limited_release_ready!=='boolean'||r.limited_release_ready&&(r.status!=='PASS_READBACK'||!r.personal_save_verified||r.build.version!=='1.0.0'))reject();
 }
 return r;
}

export async function prepareCheckReceipt(readback,request,actor,project,event,created){
 const owner=readback.release.owner_release_acceptance,v2=owner?.accepted===true;
 const r={format:v2?'gptmax.check-receipt.v2':'gptmax.check-receipt.v1',request_id:request,actor_id:actor,project_id:project,operation:readback.execution.outer_operation,transport:readback.execution.transport,revision:readback.revision,build:{version:readback.build.version,source_tree_sha256:readback.build.source_tree_sha256},report_hash:readback.report_hash,status:readback.status,checks:readback.checks,critic:{counts:readback.critic.counts,returned_assertions:readback.critic.returned_assertions,extracted_assertions:readback.critic.extracted_assertions,complete:readback.critic.complete},registry:{task_count:readback.registry.task_count,automation_count:readback.registry.automation_count,tasks:readback.registry.tasks.slice(0,20).map(t=>({task_id:t.task_id,state:t.state,assignee:t.assignee,result_present:t.result_present})),tasks_omitted:Math.max(0,readback.registry.task_count-20)},personal_save_verified:readback.release.personal_save_verified,acceptance:{server_readback:readback.acceptance.server_readback,fresh_chat:readback.acceptance.fresh_chat,android:readback.acceptance.android,release_approved:v2},created_at:created,...(v2?{owner_acceptance:{record_hash:owner.record_hash,profile_id:owner.profile_id,profile_sha256:owner.profile_sha256,context_request_id:owner.context_request_id,release_request_id:owner.release_request_id,accepted_baseline_revision:owner.accepted_baseline_revision,authority:owner.authority,os_attested:false},limited_release_ready:readback.release.release_1_0_ready}:{})};
 const record=stable(r),row={request_id:request,actor_id:actor,project_id:project,event,revision:r.revision,record,record_hash:await sha(record),created_at:created};
 await validateCheckReceipt(row,{request_id:request,actor_id:actor,project_id:project,event,outcome:'ok',created_at:created});return row;
}

export function insertCheckReceipt(db,row){return db.prepare('INSERT INTO gpt_p2_check_receipts(request_id,actor_id,project_id,event,revision,record,record_hash,created_at) VALUES(?,?,?,?,?,?,?,?)').bind(...rowKeys.map(k=>row[k]));}

export async function recentCheckReceipts(db,actor,project){
 const rows=await db.prepare("SELECT a.request_id,a.actor_id,a.project_id,a.event,a.outcome,a.created_at,r.revision,r.record,r.record_hash,r.actor_id AS receipt_actor,r.project_id AS receipt_project,r.event AS receipt_event,r.created_at AS receipt_created FROM gpt_p2_audit a LEFT JOIN gpt_p2_check_receipts r ON r.request_id=a.request_id AND r.actor_id=a.actor_id AND r.project_id=a.project_id WHERE a.actor_id=? AND a.project_id=? AND a.event IN ('release_status','release_status.http','acceptance_check','acceptance_check.http') ORDER BY a.created_at DESC,a.request_id DESC LIMIT 21").bind(actor,project).all();
 const result=[];
 for(const a of rows.results.slice(0,20)){
  const entry={request_id:a.request_id,event:a.event,outcome:a.outcome,created_at:a.created_at,receipt_status:a.record===null?'NOT_RECORDED':'RECORD_HASH_AND_AUDIT_MATCH',receipt:null};
  if(a.record!==null)try{const row={request_id:a.request_id,actor_id:a.receipt_actor,project_id:a.receipt_project,event:a.receipt_event,revision:a.revision,record:a.record,record_hash:a.record_hash,created_at:a.receipt_created};entry.receipt={...await validateCheckReceipt(row,a),record_hash:a.record_hash};}catch{entry.receipt_status='INVALID_RECEIPT';}
  result.push(entry);
 }
 return {scope:'live_owner_project_operational_audit',as_of:'before_current_request_audit',limit:20,has_more:rows.results.length>20,events:result,response_bodies_archived:false,compact_check_receipts_archived:true,client_platform_recorded:false,outcome_ok_means:'request_completed_not_readback_pass_or_release_acceptance',legacy_release_status_transport:'older_events_may_include_http',receipt_integrity_is_not_independent_truth:true};
}
