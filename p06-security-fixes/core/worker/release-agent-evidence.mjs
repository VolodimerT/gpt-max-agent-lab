// Read-only release evidence. A saved status is insufficient without its
// consumed personal approval, immutable version, and matching audit events.
import {canonical,digest} from './evidence.mjs';

export async function agentResultEvidence(db,actor,args,reg){
 const eligible=reg.tasks.filter(t=>t.state==='verified'&&t.operation==='verify'&&t.verification_current&&t.result&&t.memory_revision>1);
 const receipts=[],rejected=[];
 if(reg.coverage.complete)for(const task of eligible.slice(0,5)){
  try{
   const rows=await db.prepare(`SELECT c.*,p.record,p.base_memory_revision,p.rollback_of,p.base_revision AS proposal_base,p.content_hash AS proposal_hash,a.content_hash AS approval_hash,a.base_revision AS approval_base,a.used_at,a.request_id AS approval_request_id,m.record AS memory_record,m.content_hash AS memory_hash,m.project_revision AS memory_project_revision
    FROM gpt_p31_changes c JOIN gpt_p31_proposals p ON p.id=c.proposal_id AND p.actor_id=c.actor_id AND p.project_id=c.project_id AND p.memory_id=c.memory_id
    JOIN gpt_p31_approvals a ON a.proposal_id=c.proposal_id AND a.actor_id=c.actor_id AND a.project_id=c.project_id
    JOIN gpt_p31_memory_revisions m ON m.project_id=c.project_id AND m.memory_id=c.memory_id AND m.revision=c.memory_revision
    WHERE c.actor_id=? AND c.project_id=? AND c.memory_id=? AND c.revision<=? AND c.memory_revision IN (?,?) ORDER BY c.memory_revision`).bind(actor,args.project_id,task.memory_id,args.revision,task.memory_revision-1,task.memory_revision).all();
   if(rows.results.length!==2)throw Error('result_cycle_receipts_missing');
   const [complete,verify]=rows.results;
   for(const [index,row]of rows.results.entries()){
    const record=JSON.parse(row.record);
    if(!record.body.startsWith('GPTMAX_TASK_V1\n')||record.preflight||row.rollback_of!==null)throw Error('not_managed_result_cycle');
    const data=JSON.parse(record.body.slice('GPTMAX_TASK_V1\n'.length));
    if(data.format!=='gptmax.task.v1'||data.task_id!==task.task_id||data.operation!==['complete','verify'][index]||data.state!==['done','verified'][index]||canonical(data.result)!==canonical(task.result)||data.assignee!==task.assignee)throw Error('result_cycle_identity_mismatch');
    if(await digest(row.record)!==row.content_hash||row.proposal_hash!==row.content_hash||row.proposal_base!==row.base_revision||row.approval_hash!==row.content_hash||row.memory_hash!==row.content_hash||row.memory_record!==row.record||row.memory_project_revision!==row.revision||row.approval_base!==row.base_revision||row.revision!==row.base_revision+1||row.base_memory_revision!==row.memory_revision-1||row.used_at!==row.created_at)throw Error('result_cycle_receipt_binding_mismatch');
   }
   if(verify.content_hash!==task.content_hash||complete.memory_revision+1!==verify.memory_revision||complete.revision>verify.base_revision)throw Error('result_cycle_head_mismatch');
   const audits=await db.prepare('SELECT request_id,event,outcome FROM gpt_p2_audit WHERE actor_id=? AND project_id=? AND request_id IN (?,?,?,?)').bind(actor,args.project_id,complete.approval_request_id,complete.request_id,verify.approval_request_id,verify.request_id).all();
   for(const row of [complete,verify])for(const [request_id,event]of [[row.approval_request_id,'memory_save.approve'],[row.request_id,'memory_save.commit']])if(!audits.results.some(a=>a.request_id===request_id&&a.event===event&&a.outcome==='ok'))throw Error('result_cycle_audit_missing');
   const pin=row=>({proposal_id:row.proposal_id,change_id:row.id,memory_revision:row.memory_revision,project_revision:row.revision,content_hash:row.content_hash,approval_request_id:row.approval_request_id,committed_request_id:row.request_id});
   receipts.push({task_id:task.task_id,memory_id:task.memory_id,complete:pin(complete),verify:pin(verify),handoff_hash:task.result.handoff_hash,handoff_revision:task.result.handoff_revision??null,verification_scope:task.verification.scope,verification_current:true,external_execution_verified:false});
  }catch(e){rejected.push({task_id:task.task_id,reason:e.message});}
 }
 return {status:receipts.length?'PERSONAL_RESULT_COMPLETE_AND_VERIFY_RECEIPTS_VERIFIED':!reg.coverage.complete?'REGISTRY_INCOMPLETE':'OWNER_RESULT_CYCLE_REQUIRED',result_cycle_verified:receipts.length>0,receipts,rejected,coverage:{registry_complete:reg.coverage.complete,eligible_tasks:eligible.length,scanned:reg.coverage.complete?Math.min(eligible.length,5):0,omitted:Math.max(0,eligible.length-5)},verification_scope:'owner_reviewed_exact_source_attribution',external_execution_verified:false,android_attested:false,release_approved:false};
}
