// Operator-recorded explicit owner reply plus independently read server pins.
// This is not machine authentication of a chat, OS attestation or an executor grant.
import approval,{approvalRecordHash} from './release-approval.mjs';
import build from './build-info.mjs';
import {canonical,digest} from './evidence.mjs';
import {validateCheckReceipt} from './check-receipts.mjs';
const tag='OWNER_ATTESTED_HISTORICAL_BASELINE';
export const ownerAcceptanceTag=tag;

export async function ownerReleaseAcceptance(db,actor,args,policy=approval,recordHash=approvalRecordHash,identity=build){
 const absent=reason=>({accepted:false,status:'OWNER_ACCEPTANCE_NOT_APPLICABLE_OR_UNVERIFIED',reason,os_attested:false,model_calls:0});
 try{
  if(await digest(canonical(policy))!==recordHash||policy.format!=='gptmax.owner-release-attestation.v1')return absent('operator_record_integrity');
  if(policy.owner_actor_id!==actor||policy.project_id!==args.project_id)return absent('owner_project_scope');
  if(policy.profile.id!=='gptmax.supervised.1.0'||policy.profile.sha256!==identity.release_profile_sha256||identity.source_base_commit!==policy.validated_base.commit)return absent('accepted_profile_mismatch');
  const confirmation=policy.confirmation;
  if(confirmation.authority!=='owner_chat_reply_recorded_by_release_operator'||confirmation.independent_platform_attestation!==false||await digest(confirmation.question)!==confirmation.question_sha256||await digest(confirmation.reply)!==confirmation.reply_sha256||!confirmation.reply.trim())return absent('owner_reply_binding');
  if(Object.keys(policy.excluded_capabilities).sort().join()!==['active_schedules','automatic_chat_capture','external_dispatch','hosted_inference','sdk_lab_authorised','semantic_search'].sort().join()||Object.values(policy.excluded_capabilities).some(v=>v!==false))return absent('scope_expansion');
  if(!Number.isSafeInteger(args.revision)||args.revision<policy.android_baseline.revision||args.revision<policy.validated_base.revision)return absent('revision_predates_accepted_baseline');
  const ids=[policy.android_baseline.context_request_id,policy.android_baseline.release_request_id,policy.validated_base.release_request_id];
  const audits=(await db.prepare('SELECT request_id,actor_id,project_id,event,outcome,created_at FROM gpt_p2_audit WHERE actor_id=? AND project_id=? AND request_id IN (?,?,?)').bind(actor,args.project_id,...ids).all()).results;
  const context=audits.find(a=>a.request_id===ids[0]&&a.event==='project_context'&&a.outcome==='ok');
  if(!context)return absent('android_context_audit_missing');
  const rows=(await db.prepare('SELECT * FROM gpt_p2_check_receipts WHERE actor_id=? AND project_id=? AND request_id IN (?,?)').bind(actor,args.project_id,ids[1],ids[2]).all()).results;
  for(const pin of [policy.android_baseline,policy.validated_base]){
   const row=rows.find(r=>r.request_id===pin.release_request_id),audit=audits.find(a=>a.request_id===pin.release_request_id);
   if(!row||row.record_hash!==pin.receipt_hash)return absent('baseline_receipt_missing_or_changed');
   const r=await validateCheckReceipt(row,audit);
   if(r.status!=='PASS_READBACK'||r.transport!=='mcp'||r.operation!=='release_status'||r.revision!==pin.revision||r.build.version!==pin.build_version||r.build.source_tree_sha256!==pin.source_tree_sha256)return absent('baseline_readback_binding');
   if(pin===policy.android_baseline&&(!Number.isFinite(Date.parse(r.created_at))||!Number.isFinite(Date.parse(context.created_at))||Date.parse(r.created_at)<Date.parse(context.created_at)||Date.parse(r.created_at)-Date.parse(context.created_at)>120000))return absent('android_request_pair_order');
  }
  return {accepted:true,status:tag,authority:confirmation.authority,profile_id:policy.profile.id,profile_sha256:policy.profile.sha256,record_hash:recordHash,accepted_baseline_revision:policy.android_baseline.revision,context_request_id:ids[0],release_request_id:ids[1],validated_base_request_id:ids[2],required_task_id:policy.agent.task_id,required_handoff_revision:policy.agent.handoff_revision,os_attested:false,chat_independently_authenticated_by_server:false,acceptance_scope:'limited_supervised_profile; owner reports historical Android result, not a fresh test of every later build',model_calls:0};
 }catch{return absent('baseline_evidence_invalid');}
}

export function finalizeRelease(release,checks){
 const accepted=release.owner_release_acceptance;
 const requiredTask=accepted.accepted&&release.agent_result_evidence.receipts.some(r=>r.task_id===accepted.required_task_id&&r.handoff_revision===accepted.required_handoff_revision&&r.verification_current);
 const requiredChecks=['context_complete','summary_present','plan_fixed_revision','registry_complete','critic_coverage_complete'];
 const serverChecks=requiredChecks.every(k=>checks?.[k]===true)&&Object.keys(checks).every(k=>[...requiredChecks,'expected_task_present'].includes(k)&&checks[k]===true);
 const gates={stable_identity:release.build.channel==='stable'&&release.build.version==='1.0.0',owner_profile_and_historical_android:accepted.accepted,personal_save:release.managed_owner_evidence.personal_save_verified,required_agent_cycle:!!requiredTask,current_server_checks:serverChecks};
 release.release_1_0_ready=Object.values(gates).every(Boolean);
 for(const gate of ['stable_identity','required_agent_cycle','current_server_checks'])if(!gates[gate])release.blockers.push({code:'RELEASE_GATE_FAILED',gate,release_blocking:true});
 release.readiness={scope:'limited_supervised_1.0',gates,operator_build_test_backup_proofs:'versioned release manifest; not independently reexecuted by this read',os_attested:false,lab_success_required:false};
 release.release_profile.stable_1_0=release.release_1_0_ready;
 if(accepted.accepted){
  release.release_profile.blocker_categories=(release.release_profile.blocker_categories??[]).filter(b=>b.gate!=='fresh_mobile_result_body_or_explicit_owner_attestation').map(b=>({...b,release_blocking:false}));
  release.release_profile.owner_acceptance_status=accepted.status;
  if(release.stages.P7)release.stages.P7.scheduler_release_gate=false;
 }
 if(release.release_1_0_ready)for(const criterion of release.release_criteria??[])if([9,10].includes(criterion.id))criterion.status=criterion.id===9?'OPERATOR_SECURITY_REGRESSION_EVIDENCE_IN_MANIFEST':'OPERATOR_BUILD_DEPLOY_ROLLBACK_EVIDENCE_IN_MANIFEST';
 release.stages.RC1={state:release.release_1_0_ready?'READY_LIMITED_SUPERVISED_1_0':'NOT_READY',reason:release.release_1_0_ready?'Owner accepted the limited supervised scope and historical Android result; current server gates pass.':Object.entries(gates).filter(([,pass])=>!pass).map(([gate])=>gate).join(', ')};
 return release;
}
