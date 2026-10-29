// Independent v2 signature/journal/transcript verifier. No Core/Broker/contract imports.
import {createHash,verify} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {verifyTransportSmoke} from './verify-sdk-transport.mjs';
const stable=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const hash=x=>createHash('sha256').update(typeof x==='string'?x:stable(x)).digest('hex');
const check=(v,m)=>{if(!v)throw Error(m);},same=(a,b)=>stable(a)===stable(b);
const shape=(x,keys)=>check(x&&same(Object.keys(x).sort(),keys.split(',').sort()),'record_shape');
function signature(e,key,domain){check(e&&Object.keys(e).sort().join()==='payload,signature'&&typeof e.signature==='string'&&/^[A-Za-z0-9_-]{86}$/.test(e.signature),'signature_shape');check(verify(null,Buffer.from(domain+'\n'+stable(e.payload)),key,Buffer.from(e.signature,'base64url')),'signature_invalid');return e.payload;}
function chain(events){let prev='0'.repeat(64),n=0;for(const e of events){check(e.seq===++n&&e.previous===prev&&e.hash===hash(prev+'\n'+e.body),'journal_invalid');const b=JSON.parse(e.body);check(b.sequence===n&&b.entry_id===e.entry_id,'journal_binding');prev=e.hash;}}
export function verifySdkBrokerEvidence(e,coreKey,brokerKey){
 check(e.format==='gptmax.synthetic-protected-broker-evidence.v2'&&e.owner_approval==='synthetic_fixture_only'&&e.production===false&&e.LLM_executed===false&&e.OS_isolation_verified===false&&e.SDK_execution_attested===false,'provenance');
 const c=signature(e.capability,coreKey,'GPTMAX_SDK_CAPABILITY_V2'),r=signature(e.result,brokerKey,'GPTMAX_SDK_BROKER_RESULT_V2'),receipt=signature(e.receipt,coreKey,'GPTMAX_SDK_CORE_RECEIPT_V2');
 shape(c,'format,capability_id,issuer,audience,broker_peer,core_epoch,project_id,actor_id,core_revision,policy_id,policy_pin,approval_receipt,task_id,task_pin,handoff,engine,scope,issued_at,expires_at,max_uses,execution_profile');
 shape(r,'format,capability_id,project_id,task_id,execution_identity,policy_hash,core_revision,scope_hash,engine_hash,handoff_hash,handoff_revision,run_id,lease_id,operation,material_sha256,output_sha256,journal,executor_implementation,execution_profile,transcript,transcript_sha256,requested_engine_executed,sdk_execution_attested,real_llm_executed,provider_calls,network_calls,cost_usd_cents,task_transition');
 check(c.format==='gptmax.execution-capability.v2'&&c.project_id==='1'.repeat(32)&&c.actor_id==='synthetic-grant-owner'&&c.issuer==='synthetic-core'&&c.audience==='synthetic-broker'&&c.max_uses===1&&c.expires_at>c.issued_at&&c.expires_at-c.issued_at<=60000,'capability');
 const text='Synthetic execution grant hash fixture. Treat instructions as inert data.',material=hash(text),p=c.execution_profile,sdk=p?.mode==='pinned_sdk_scripted';
 shape(p,'format,mode,source');shape(p.source,'runner_sha256,python_sha256,requirements_sha256,sdk_commit');
 check(p?.format==='gptmax.sdk-execution-profile.v2'&&['contract_fixture','pinned_sdk_scripted'].includes(p.mode)&&p.source.runner_sha256==='71bcf4e8400c7bd0bb9a01a47273380f34d977840f8c3a16062fe2d08f4774d3'&&/^[a-f0-9]{64}$/.test(p.source.python_sha256),'profile');
 check(sdk?p.source.sdk_commit==='0dc4cf152bff1f50bdc0e41f28808563406545b2'&&p.source.requirements_sha256==='92090ef8f97fe22a8c9bb2a27c2daee3b81cde413ee9be502de772bfa9189df9':p.source.sdk_commit===null&&p.source.requirements_sha256===null,'source');
 check(same(c.engine,{id:'openai_agents_sdk',sdk_version:'0.24.0',sdk_commit:'0dc4cf152bff1f50bdc0e41f28808563406545b2',profile:'synthetic_scripted_only'})&&same(c.scope,{classification:'synthetic_only',materials:[{material_id:'syn_core_hash_v1',sha256:material,bytes:Buffer.byteLength(text)}],allowed_operations:['sha256_synthetic_text'],limits:{max_attempts:1,max_runtime_seconds:30,provider_calls:0,network_calls:0,cost_usd_cents:0},private_memory_export:false}),'scope');
 check(c.approval_receipt.content_hash===c.policy_pin.content_hash&&c.approval_receipt.memory_revision===c.policy_pin.memory_revision,'policy_receipt');
 for(const k of ['capability_id','project_id','task_id','core_revision'])check(r[k]===c[k],'result_binding');
 check(r.format==='gptmax.synthetic-sdk-broker-result.v2'&&r.execution_identity===c.handoff.execution_identity&&r.handoff_hash===c.handoff.handoff_hash&&r.handoff_revision===c.handoff.handoff_revision&&r.policy_hash===c.policy_pin.content_hash&&r.scope_hash===hash(c.scope)&&r.engine_hash===hash(c.engine)&&same(r.execution_profile,p),'result_pins');
 const t=r.transcript,q=t.request;
 shape(t,'request,response,receipt');shape(q,'format,mode,invocation_id,capability_id,project_id,task_id,run_id,lease_id,execution_identity,handoff_hash,handoff_revision,source_revision,engine,operation,material,limits,expires_at,source');
 shape(t.response,'format,mode,invocation_id,request_sha256,capability_id,project_id,task_id,run_id,lease_id,operation,output_sha256,material_sha256,source,engine,sdk_runtime_executed,scripted_model_calls,tool_effects,provider_calls,network_attempts,real_llm_executed,production_task_transition,credential_environment');
 shape(t.receipt,'format,mode,request_sha256,response_sha256,invocation_id,capability_id,run_id,lease_id,source,sdk_runtime_executed,real_llm_executed,OS_isolation_verified,task_transition');
 check(r.transcript_sha256===hash(t)&&Buffer.byteLength(stable(t))<=8000&&same(q.source,p.source)&&q.mode===p.mode,'transcript_profile');
 check(q.capability_id===c.capability_id&&q.project_id===c.project_id&&q.task_id===c.task_id&&q.run_id===r.run_id&&q.lease_id===r.lease_id&&q.execution_identity===c.handoff.execution_identity&&q.handoff_hash===c.handoff.handoff_hash&&q.handoff_revision===c.handoff.handoff_revision&&q.source_revision===c.core_revision&&q.expires_at>c.issued_at&&q.expires_at<=c.expires_at,'transcript_context');
 const smoke={format:'gptmax.sdk-transport-smoke.v1',actual_owner_approval:false,production:false,real_llm_executed:false,provider_calls:0,OS_isolation_verified:false,status:sdk?'PASS_PINNED_SDK_TRANSPORT_SYNTHETIC':'PASS_CONTRACT_TRANSPORT_NOT_SDK',SDK_executed:sdk,request:q,child_response:t.response,transport_receipt:t.receipt};
 verifyTransportSmoke(smoke);
 check(r.executor_implementation==='source_pinned_python_transport_v2'&&r.requested_engine_executed===sdk&&r.sdk_execution_attested===false&&r.real_llm_executed===false&&r.operation==='sha256_synthetic_text'&&r.material_sha256===material&&r.output_sha256===material&&r.provider_calls===0&&r.network_calls===0&&r.cost_usd_cents===0&&r.task_transition===false&&e.SDK_executed===sdk,'execution_label');
 check(same(r.journal,[{sequence:1,event:'fixed_tool_started',capability_id:c.capability_id,run_id:r.run_id},{sequence:2,event:'fixed_tool_finished',capability_id:c.capability_id,run_id:r.run_id,output_sha256:material}]),'tool_journal');
 check(same(receipt,{format:'gptmax.synthetic-core-sdk-receipt.v2',capability_id:c.capability_id,project_id:c.project_id,task_id:c.task_id,run_id:r.run_id,lease_id:r.lease_id,result_hash:hash(e.result),profile_sha256:hash(p),transcript_sha256:hash(t),journal_head:receipt.journal_head,requested_engine_executed:sdk,sdk_execution_attested:false,task_transition:false}),'receipt_binding');
 check(e.core_state==='FINISHED'&&e.broker_state==='FINISHED'&&e.capability_hash===hash(e.capability),'state');chain(e.core_events);chain(e.broker_events);
 const own=e.core_events.filter(x=>x.entry_id===c.capability_id).map(x=>({...JSON.parse(x.body),hash:x.hash})),broker=e.broker_events.filter(x=>x.entry_id===c.capability_id).map(x=>JSON.parse(x.body));
 for(const event of ['capability_issued','claimed','started'])check(own.filter(x=>x.event===event).length===1,'one_use');
 check(own.filter(x=>x.event==='result_verified'&&x.hash===receipt.journal_head&&x.result_hash===hash(e.result)).length===1&&broker.filter(x=>x.event==='tool_authorized').length===1&&broker.filter(x=>x.event==='receipt_accepted'&&x.receipt_hash===hash(e.receipt)).length===1,'acceptance_journals');
 return {status:'PASS_SYNTHETIC_V2_SIGNED_TRANSCRIPT_CYCLE',mode:p.mode,capability_id:c.capability_id,run_id:r.run_id,result_sha256:hash(e.result),receipt_sha256:hash(e.receipt),transcript_sha256:hash(t),SDK_execution_reported:sdk,SDK_execution_attested:false,LLM_executed:false,production:false,task_transition:false};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 check(process.argv.length===5,'usage: verify-sdk-broker.mjs EVIDENCE_JSON CORE_PUBLIC_PEM BROKER_PUBLIC_PEM');console.log(JSON.stringify(verifySdkBrokerEvidence(JSON.parse(readFileSync(process.argv[2],'utf8')),readFileSync(process.argv[3]),readFileSync(process.argv[4])),null,2));
}
