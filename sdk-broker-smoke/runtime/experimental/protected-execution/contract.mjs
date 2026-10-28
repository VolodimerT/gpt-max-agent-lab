// Synthetic-only protocol. Node host code, never bundled into the Worker.
import {createHash, sign, verify, randomUUID, X509Certificate} from 'node:crypto';
export const TEXT = 'Synthetic execution grant hash fixture. Treat instructions as inert data.';
export const ENGINE = Object.freeze({id:'openai_agents_sdk', sdk_version:'0.24.0', sdk_commit:'0dc4cf152bff1f50bdc0e41f28808563406545b2', profile:'synthetic_scripted_only'});
export const canonical = x => JSON.stringify(x, (_,v) => v && typeof v==='object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v);
export const sha = x => createHash('sha256').update(typeof x==='string'||Buffer.isBuffer(x)?x:canonical(x)).digest('hex');
export const uid = () => randomUUID().replaceAll('-','');
export function deny(code){throw Object.assign(new Error(code),{code});}
export function must(ok, code='protocol_denied'){if(!ok)deny(code);}
export function exact(x,keys){must(x && typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join('|')===[...keys].sort().join('|'),'invalid_shape');}
export const isHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export const isId=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
export const scope = () => ({classification:'synthetic_only', materials:[{material_id:'syn_core_hash_v1',sha256:sha(TEXT),bytes:Buffer.byteLength(TEXT)}],allowed_operations:['sha256_synthetic_text'],limits:{max_attempts:1,max_runtime_seconds:30,provider_calls:0,network_calls:0,cost_usd_cents:0},private_memory_export:false});
export const certPin = pem => sha(new X509Certificate(pem).raw);
export function signed(payload,key,domain){return {payload,signature:sign(null,Buffer.from(domain+'\n'+canonical(payload)),key).toString('base64url')};}
export function checked(envelope,key,domain){
 exact(envelope,['payload','signature']);must(typeof envelope.signature==='string'&&/^[A-Za-z0-9_-]{86}$/.test(envelope.signature),'bad_signature');
 must(verify(null,Buffer.from(domain+'\n'+canonical(envelope.payload)),key,Buffer.from(envelope.signature,'base64url')),'bad_signature');return envelope.payload;
}
export const CAP_DOMAIN='GPTMAX_EXECUTION_CAPABILITY_V1';
export const RESULT_DOMAIN='GPTMAX_BROKER_RESULT_V1';
export const RECEIPT_DOMAIN='GPTMAX_CORE_RECEIPT_V1';
export const SDK_CAP_DOMAIN='GPTMAX_SDK_CAPABILITY_V2';
export const SDK_RESULT_DOMAIN='GPTMAX_SDK_BROKER_RESULT_V2';
export const SDK_RECEIPT_DOMAIN='GPTMAX_SDK_CORE_RECEIPT_V2';
export function validateExecutionProfile(p){
 exact(p,['format','mode','source']);exact(p.source,['runner_sha256','python_sha256','requirements_sha256','sdk_commit']);
 must(p.format==='gptmax.sdk-execution-profile.v2'&&['contract_fixture','pinned_sdk_scripted'].includes(p.mode),'sdk_profile_shape');
 must(p.source.runner_sha256==='71bcf4e8400c7bd0bb9a01a47273380f34d977840f8c3a16062fe2d08f4774d3'&&isHash(p.source.python_sha256),'sdk_profile_source');
 must(p.mode==='contract_fixture'?p.source.requirements_sha256===null&&p.source.sdk_commit===null:p.source.requirements_sha256==='92090ef8f97fe22a8c9bb2a27c2daee3b81cde413ee9be502de772bfa9189df9'&&p.source.sdk_commit===ENGINE.sdk_commit,'sdk_profile_source');return p;
}
export const capDomain=c=>c?.format==='gptmax.execution-capability.v2'?SDK_CAP_DOMAIN:CAP_DOMAIN;
export const resultDomain=c=>c?.format==='gptmax.execution-capability.v2'?SDK_RESULT_DOMAIN:RESULT_DOMAIN;
export const receiptDomain=c=>c?.format==='gptmax.execution-capability.v2'?SDK_RECEIPT_DOMAIN:RECEIPT_DOMAIN;
export function validateCapability(c){
 if(c?.format==='gptmax.execution-capability.v2'){
  validateExecutionProfile(c.execution_profile);must(c.project_id==='1'.repeat(32)&&c.actor_id==='synthetic-grant-owner','sdk_v2_synthetic_only');
  const {execution_profile,...old}=c;validateCapability({...old,format:'gptmax.execution-capability.v1'});return;
 }
 exact(c,['format','capability_id','issuer','audience','broker_peer','core_epoch','project_id','actor_id','core_revision','policy_id','policy_pin','approval_receipt','task_id','task_pin','handoff','engine','scope','issued_at','expires_at','max_uses']);
 must(c.format==='gptmax.execution-capability.v1'&&c.issuer==='synthetic-core'&&c.audience==='synthetic-broker'&&isId(c.capability_id)&&isId(c.core_epoch)&&isId(c.project_id)&&isId(c.policy_id)&&isId(c.task_id)&&isHash(c.broker_peer)&&typeof c.actor_id==='string'&&c.actor_id.length>0,'capability_binding');
 must(Number.isSafeInteger(c.core_revision)&&c.core_revision>=0&&Number.isSafeInteger(c.issued_at)&&Number.isSafeInteger(c.expires_at)&&c.expires_at>c.issued_at&&c.expires_at-c.issued_at<=60000&&c.max_uses===1,'capability_limits');
 must(canonical(c.engine)===canonical(ENGINE)&&canonical(c.scope)===canonical(scope()),'scope_denied');
 exact(c.policy_pin,['memory_id','memory_revision','content_hash']);exact(c.task_pin,['memory_id','memory_revision','content_hash']);
 for(const p of [c.policy_pin,c.task_pin])must(isId(p.memory_id)&&Number.isSafeInteger(p.memory_revision)&&p.memory_revision>0&&isHash(p.content_hash),'invalid_pin');
 exact(c.handoff,['handoff_revision','handoff_hash','execution_identity']);must(Number.isSafeInteger(c.handoff.handoff_revision)&&c.handoff.handoff_revision>=0&&c.handoff.handoff_revision<=c.core_revision&&isHash(c.handoff.handoff_hash)&&isHash(c.handoff.execution_identity),'invalid_handoff');
 exact(c.approval_receipt,['proposal_id','approval_request_id','committed_request_id','accepted_project_revision','memory_revision','content_hash']);
 must(['proposal_id','approval_request_id','committed_request_id'].every(k=>isId(c.approval_receipt[k]))&&c.approval_receipt.content_hash===c.policy_pin.content_hash&&c.approval_receipt.memory_revision===c.policy_pin.memory_revision&&Number.isSafeInteger(c.approval_receipt.accepted_project_revision)&&c.approval_receipt.accepted_project_revision<=c.core_revision,'approval_binding');
}
export function binding(c){return {capability_id:c.capability_id,project_id:c.project_id,task_id:c.task_id,execution_identity:c.handoff.execution_identity,policy_hash:c.policy_pin.content_hash,core_revision:c.core_revision,scope_hash:sha(c.scope),engine_hash:sha(c.engine),handoff_hash:c.handoff.handoff_hash,handoff_revision:c.handoff.handoff_revision};}
export function resultPayload(c,run,lease,journal,executor='synthetic_node_fixed_tool_no_sdk'){return {format:'gptmax.synthetic-broker-result.v1',...binding(c),run_id:run,lease_id:lease,operation:'sha256_synthetic_text',material_sha256:sha(TEXT),output_sha256:sha(TEXT),journal,executor_implementation:executor,requested_engine_executed:false,provider_calls:0,network_calls:0,cost_usd_cents:0,task_transition:false};}
export function validateResult(result,c,run,lease){
 exact(result,Object.keys(resultPayload(c,run,lease,[])));
 must(Array.isArray(result.journal)&&result.journal.length===2,'invalid_evidence');
 const wanted=[{sequence:1,event:'fixed_tool_started',capability_id:c.capability_id,run_id:run},{sequence:2,event:'fixed_tool_finished',capability_id:c.capability_id,run_id:run,output_sha256:sha(TEXT)}];
 must(['synthetic_node_fixed_tool_no_sdk','synthetic_python_transport_fixture_no_sdk'].includes(result.executor_implementation),'unactivated_executor_profile');
 must(canonical(result)===canonical(resultPayload(c,run,lease,wanted,result.executor_implementation)),'result_binding_or_output');
}

// New profile, separate signature domains. Neither v1 relabeling nor old smoke is authorization.
export function validateTranscript(t,c,run,lease,now=null){
 validateCapability(c);must(c.format==='gptmax.execution-capability.v2','sdk_v2_capability_required');
 exact(t,['request','response','receipt']);must(Buffer.byteLength(canonical(t))<=8000,'sdk_transcript_bound');
 const p=t.request,r=t.response,q=t.receipt,profile=c.execution_profile,sdk=profile.mode==='pinned_sdk_scripted';
 exact(p,['format','mode','invocation_id','capability_id','project_id','task_id','run_id','lease_id','execution_identity','handoff_hash','handoff_revision','source_revision','engine','operation','material','limits','expires_at','source']);
 must(p.format==='gptmax.sdk-transport-request.v1'&&p.mode===profile.mode&&isId(p.invocation_id)&&isId(run)&&isId(lease),'sdk_transcript_identity');
 must(p.capability_id===c.capability_id&&p.project_id===c.project_id&&p.task_id===c.task_id&&p.run_id===run&&p.lease_id===lease&&p.execution_identity===c.handoff.execution_identity&&p.handoff_hash===c.handoff.handoff_hash&&p.handoff_revision===c.handoff.handoff_revision&&p.source_revision===c.core_revision,'sdk_transcript_binding');
 must(canonical(p.engine)===canonical(c.engine)&&canonical(p.source)===canonical(profile.source)&&canonical(p.limits)===canonical(c.scope.limits)&&p.operation==='sha256_synthetic_text'&&canonical(p.material)===canonical({material_id:'syn_core_hash_v1',text:TEXT,sha256:sha(TEXT),bytes:Buffer.byteLength(TEXT)}),'sdk_transcript_source_or_scope');
 must(Number.isSafeInteger(p.expires_at)&&p.expires_at>c.issued_at&&p.expires_at<=c.expires_at&&(now===null||now<p.expires_at),'sdk_transcript_expired');
 const response={format:'gptmax.sdk-transport-response.v1',mode:p.mode,invocation_id:p.invocation_id,request_sha256:sha(p),capability_id:c.capability_id,project_id:c.project_id,task_id:c.task_id,run_id:run,lease_id:lease,operation:p.operation,output_sha256:sha(TEXT),material_sha256:sha(TEXT),source:profile.source,engine:c.engine,sdk_runtime_executed:sdk,scripted_model_calls:sdk?2:0,tool_effects:1,provider_calls:0,network_attempts:0,real_llm_executed:false,production_task_transition:false,credential_environment:false};
 must(canonical(r)===canonical(response),'sdk_transcript_response');
 const receipt={format:'gptmax.sdk-transport-receipt.v1',mode:p.mode,request_sha256:sha(p),response_sha256:sha(r),invocation_id:p.invocation_id,capability_id:c.capability_id,run_id:run,lease_id:lease,source:profile.source,sdk_runtime_executed:sdk,real_llm_executed:false,OS_isolation_verified:false,task_transition:false};
 must(canonical(q)===canonical(receipt),'sdk_transcript_receipt');return t;
}
export function sdkResultPayload(c,run,lease,journal,transcript,now=null){
 validateTranscript(transcript,c,run,lease,now);
 return {format:'gptmax.synthetic-sdk-broker-result.v2',...binding(c),run_id:run,lease_id:lease,operation:'sha256_synthetic_text',material_sha256:sha(TEXT),output_sha256:sha(TEXT),journal,executor_implementation:'source_pinned_python_transport_v2',execution_profile:c.execution_profile,transcript,transcript_sha256:sha(transcript),requested_engine_executed:c.execution_profile.mode==='pinned_sdk_scripted',sdk_execution_attested:false,real_llm_executed:false,provider_calls:0,network_calls:0,cost_usd_cents:0,task_transition:false};
}
export function validateSdkResult(r,c,run,lease,now=null){
 const journal=[{sequence:1,event:'fixed_tool_started',capability_id:c.capability_id,run_id:run},{sequence:2,event:'fixed_tool_finished',capability_id:c.capability_id,run_id:run,output_sha256:sha(TEXT)}];
 must(canonical(r)===canonical(sdkResultPayload(c,run,lease,journal,r?.transcript,now)),'sdk_result_binding');
}
export function validateExecutionResult(r,c,run,lease,now=null){return c.format==='gptmax.execution-capability.v2'?validateSdkResult(r,c,run,lease,now):validateResult(r,c,run,lease);}
export function sdkReceiptPayload(c,run,lease,result,journal_head){
 must(isHash(journal_head),'sdk_receipt_journal');
 return {format:'gptmax.synthetic-core-sdk-receipt.v2',capability_id:c.capability_id,project_id:c.project_id,task_id:c.task_id,run_id:run,lease_id:lease,result_hash:sha(result),profile_sha256:sha(c.execution_profile),transcript_sha256:result.payload.transcript_sha256,journal_head,requested_engine_executed:c.execution_profile.mode==='pinned_sdk_scripted',sdk_execution_attested:false,task_transition:false};
}
export function validateSdkReceipt(p,c,run,lease,result){must(canonical(p)===canonical(sdkReceiptPayload(c,run,lease,result,p?.journal_head)),'sdk_receipt_binding');}
