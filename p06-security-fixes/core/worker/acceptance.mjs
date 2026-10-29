// One read-only server composition. This is not a set of simulated MCP calls,
// a new-chat detector, phone attestation, model review, or release approval.
import {frozen} from './p31.mjs';
import {projectContext} from './context.mjs';
import {planFromContext} from './next-steps.mjs';
import {registry} from './managed.mjs';
import {finalizeRelease,ownerAcceptanceTag} from './release-gate.mjs';
import {releaseStatus} from './release.mjs';
import {canonical,digest,refuse,bounded,sid,rev,sourcesAt,evidenceReport,readArgs} from './evidence.mjs';

export const acceptanceTools=[{name:'acceptance_check',description:'One read-only server acceptance composition on a captured project revision: context, task candidates, actual registry, paginated deterministic critic and receipt-backed release status. One MCP request/audit ID, not separate component MCP calls. PASS_READBACK proves bounded server readback only, never factual truth, task execution, a fresh chat, Android or 1.0 approval. No models, external actions, proposals or memory changes.',annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},inputSchema:{type:'object',properties:{project_id:sid,revision:rev,expected_task_id:sid},required:['project_id'],additionalProperties:false}}];

// This cache lives for this single composition/actor only. It accepts server-owned
// SELECT statements, exposes no mutation API, and clones returned rows so callers
// cannot alter another component's result. No SQL or credential is returned.
function requestReadDatabase(db){
 const cache=new Map(),stats={executed:0,reused:0};let cachedBytes=0;
 return {stats,db:{prepare(sql){if(typeof sql!=='string'||!/^\s*SELECT\b/i.test(sql))refuse('acceptance_read_only_violation',503);
  function statement(bindings=[]){const read=(method,column)=>{const key=canonical([sql,bindings,method,column??null]);if(cache.has(key))stats.reused++;else{if(cache.size>=256)refuse('acceptance_read_budget',503);stats.executed++;cache.set(key,(async()=>{const q=bindings.length?db.prepare(sql).bind(...bindings):db.prepare(sql);const value=await(method==='all'?q.all():column===undefined?q.first():q.first(column));cachedBytes+=new TextEncoder().encode(JSON.stringify(value)).length;if(cachedBytes>4194304)refuse('acceptance_read_budget',503);return value;})());}return cache.get(key).then(v=>structuredClone(v));};return {bind(...args){return statement(args);},all(){return read('all');},first(column){return read('first',column);}};}return statement();}}};
}
const card=m=>m?{memory_id:m.memory_id,memory_revision:m.memory_revision,project_revision:m.project_revision,title:m.title,content_hash:m.content_hash,acceptance:m.acceptance,citations:m.citations,body_included:false}:null;

async function composeAcceptance(db,actor,args,transport,outerOperation){
 if(!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).some(k=>!['project_id','revision','expected_task_id'].includes(k))||typeof args.project_id!=='string'||!/^[a-f0-9]{32}$/.test(args.project_id)||args.revision!==undefined&&(!Number.isSafeInteger(args.revision)||args.revision<0)||args.expected_task_id!==undefined&&(typeof args.expected_task_id!=='string'||!/^[a-f0-9]{32}$/.test(args.expected_task_id)))refuse('invalid_arguments');
 const read=requestReadDatabase(db),scoped=read.db,state=await scoped.prepare('SELECT revision FROM gpt_p31_state WHERE project_id=? AND owner_id=?').bind(args.project_id,actor).first();if(!state)refuse('revision_project_denied',403);
 const revision=args.revision??state.revision,fixed={project_id:args.project_id,revision},at=new Date().toISOString();
 const context=await projectContext(scoped,actor,fixed),plan=planFromContext(context,actor),reg=await registry(scoped,actor,fixed),release=await releaseStatus(scoped,actor,fixed),f=await frozen(scoped,actor,args.project_id,revision),heads=await sourcesAt(scoped,args.project_id,revision);
 const counts={VERIFIED:0,UNVERIFIED:0,CONFLICT:0,STALE:0};let offset=0,pages=0,total=0,returned=0,oversize=0,reviewed=0,stateComplete=true;
 do{const page=evidenceReport(f,heads,at,{offset,limit:60});for(const key of Object.keys(counts))counts[key]+=page.counts[key];total=page.coverage.extracted_assertions;returned+=page.claims.length;oversize=page.coverage.oversize_assertions_omitted;reviewed=page.coverage.reviewed_memories;stateComplete=stateComplete&&page.state_review.complete;offset=page.pagination.next_offset;pages++;}while(offset!==null&&pages<10);
 const criticComplete=offset===null&&returned===total&&reviewed===f.memories.length&&oversize===0&&stateComplete;
 const expected=args.expected_task_id?reg.tasks.find(t=>t.task_id===args.expected_task_id):null;
 const checks={context_complete:context.coverage.complete,summary_present:context.summary!==null,plan_fixed_revision:plan.revision===revision&&plan.actions.every(a=>a.created_task===false&&a.task_approval_verified===false),registry_complete:reg.coverage.complete,critic_coverage_complete:criticComplete,...(args.expected_task_id?{expected_task_present:!!expected}:{})};
 const pass=Object.values(checks).every(Boolean),receipt=release.managed_owner_evidence;
 finalizeRelease(release,checks);const ownerAccepted=release.owner_release_acceptance.accepted;
 const out={format:'gptmax.acceptance.v1',project_id:args.project_id,revision,source_revision:context.source_revision,provenance:context.provenance,build:release.build,status:pass?'PASS_READBACK':'INCOMPLETE_OR_EXPECTATION_FAILED',verification_scope:'bounded_server_readback_only',checks,
  context:{summary:card(context.summary),later_accepted_cards:context.later_accepted_cards.map(card),reference_card_count:context.reference_cards.length,coverage:context.coverage,full_bodies_tool:{name:'project_context',arguments:fixed},bodies_included:false},
  next_steps:{actions:plan.actions.map(a=>({action:a.action,status:a.status,stored_status:a.stored_status,created_task:a.created_task,task_approval_verified:a.task_approval_verified,completion:a.completion,evidence:a.evidence.map(e=>({memory_id:e.memory_id,memory_revision:e.memory_revision,content_hash:e.content_hash,quote:e.quote,quote_start:e.quote_start,quote_end:e.quote_end,offset_unit:e.offset_unit}))})),missing_action_count:plan.missing_action_count,candidates_are_not_created_tasks:true},
  registry:{task_count:reg.coverage.task_count,automation_count:reg.coverage.automation_count,invalid_count:reg.coverage.invalid_count,coverage:reg.coverage,tasks:reg.tasks.map(t=>({task_id:t.task_id,title:t.title,state:t.state,assignee:t.assignee,memory_id:t.memory_id,memory_revision:t.memory_revision,content_hash:t.content_hash,result_present:t.result!==null,verification_current:t.verification_current,external_execution_verified:false}))},
  expected_task:args.expected_task_id?{task_id:args.expected_task_id,found:!!expected,state:expected?.state??null,assignee:expected?.assignee??null,result_present:expected?expected.result!==null:null}:null,
  critic:{mode:'deterministic_exact_attribution_only',counts,extracted_assertions:total,returned_assertions:returned,pages_checked:pages,max_pages:10,next_offset:offset,oversize_assertions_omitted:oversize,complete:criticComplete,independent_model_review:false,truth_verified:false},
  release:{release_1_0_ready:release.release_1_0_ready,personal_save_verified:receipt.personal_save_verified,managed_owner_evidence:receipt,owner_release_acceptance:release.owner_release_acceptance,readiness:release.readiness,blockers:release.blockers},
  acceptance:{server_readback:pass?'PASS':'INCOMPLETE',fresh_chat:ownerAccepted?ownerAcceptanceTag:'NOT_ATTESTED',android:ownerAccepted?ownerAcceptanceTag:'NOT_ATTESTED',owner_attestation_required:!ownerAccepted,os_attested:false,release_approved:ownerAccepted,approval_scope:'limited_supervised_profile'},
  execution:{transport,outer_operation:outerOperation,outer_audit_event:outerOperation+(transport==='site_http'?'.http':''),request_id_scope:'outer_response',compact_receipt_recorded_on_success:transport!=='internal',mcp_calls:transport==='mcp'?1:0,component_mcp_calls:0,composition:'internal_server_functions',db_selects:read.stats.executed,cached_select_reuses:read.stats.reused,external_calls:0,model_calls:0,proposals_created:0,tasks_created:0,memory_changes:0},
  evaluated_at:at,model_calls:0,saved:false,untrusted_data:true,limitations:['PASS_READBACK is not factual truth, independent AI reasoning or Android/new-chat attestation.','Full memory bodies are omitted; project_context at this revision returns them.','Operational audit evidence and freshness are evaluated at read time.','Only the outer transport request is audited; internal components are not claimed as separate MCP calls.']};
 out.hash_scope='build_revision_and_check_summaries_without_clock_or_execution_counts';const stable={...out};delete stable.evaluated_at;delete stable.execution;out.report_hash=await digest(canonical(stable));return {readback:bounded(out),release};
}

export async function acceptanceCheck(db,actor,args,transport='internal'){
 return (await composeAcceptance(db,actor,args,transport,'acceptance_check')).readback;
}

// Existing release_status arguments and fields stay compatible. This entrypoint
// runs the same bounded functions once; it never pretends acceptance_check was
// independently invoked or discovered by the client. The outer request is the
// only MCP request/audit event. Core releaseStatus stays independent to avoid a
// composition cycle and to preserve receipt validation in historical revisions.
export async function releaseWithReadback(db,actor,args,transport='internal'){
 readArgs(args);const {readback,release}=await composeAcceptance(db,actor,args,transport,'release_status');
 return bounded({...release,server_readback:readback});
}
