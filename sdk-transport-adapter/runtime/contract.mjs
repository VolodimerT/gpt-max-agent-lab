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
export function validateCapability(c){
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
