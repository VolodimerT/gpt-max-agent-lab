// Separate offline verifier: no calls to Core/Broker validators or state transition code.
import {createHash,verify} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const stable=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const hash=x=>createHash('sha256').update(typeof x==='string'?x:stable(x)).digest('hex');
const check=(v,m)=>{if(!v)throw Error(m);};
function signature(e,key,domain){check(e&&Object.keys(e).sort().join() === 'payload,signature'&&typeof e.signature==='string'&&/^[A-Za-z0-9_-]{86}$/.test(e.signature),'signature_shape');check(verify(null,Buffer.from(domain+'\n'+stable(e.payload)),key,Buffer.from(e.signature,'base64url')),'signature_invalid');return e.payload;}
function chain(events){let prev='0'.repeat(64),seq=0;for(const e of events){check(e.seq===++seq&&e.previous===prev&&e.hash===hash(prev+'\n'+e.body),'journal_invalid');const b=JSON.parse(e.body);check(b.sequence===seq&&b.entry_id===e.entry_id,'journal_binding');prev=e.hash;}return prev;}
export function verifyEvidence(e,coreKey,brokerKey){
 check(e.format==='gptmax.synthetic-protected-broker-evidence.v1'&&e.production===false&&e.owner_approval==='synthetic_fixture_only'&&e.SDK_executed===false&&e.LLM_executed===false&&e.OS_isolation_verified===false,'provenance');
 const c=signature(e.capability,coreKey,'GPTMAX_EXECUTION_CAPABILITY_V1'),r=signature(e.result,brokerKey,'GPTMAX_BROKER_RESULT_V1'),p=signature(e.receipt,coreKey,'GPTMAX_CORE_RECEIPT_V1');
 check(e.capability_hash===hash(e.capability)&&e.core_state==='FINISHED'&&e.broker_state==='FINISHED','state_binding');
 const expected=hash('Synthetic execution grant hash fixture. Treat instructions as inert data.');
 check(c.format==='gptmax.execution-capability.v1'&&c.max_uses===1&&c.issuer==='synthetic-core'&&c.audience==='synthetic-broker'&&c.scope.classification==='synthetic_only'&&c.scope.materials.length===1&&c.scope.materials[0].sha256===expected&&stable(c.scope.allowed_operations)==='["sha256_synthetic_text"]'&&c.scope.private_memory_export===false,'scope');
 check(stable(c.scope.limits)===stable({max_attempts:1,max_runtime_seconds:30,provider_calls:0,network_calls:0,cost_usd_cents:0})&&c.engine.id==='openai_agents_sdk'&&c.engine.sdk_version==='0.24.0'&&c.engine.sdk_commit==='0dc4cf152bff1f50bdc0e41f28808563406545b2','engine_or_budget');
 check(c.approval_receipt.content_hash===c.policy_pin.content_hash&&c.approval_receipt.memory_revision===c.policy_pin.memory_revision,'policy_receipt');
 for(const k of ['capability_id','project_id','task_id','core_revision'])check(c[k]===r[k],'result_binding');
 check(r.policy_hash===c.policy_pin.content_hash&&r.execution_identity===c.handoff.execution_identity&&r.handoff_hash===c.handoff.handoff_hash&&r.handoff_revision===c.handoff.handoff_revision&&r.scope_hash===hash(c.scope)&&r.engine_hash===hash(c.engine),'pin_binding');
 check(r.output_sha256===expected&&r.material_sha256===expected&&r.operation==='sha256_synthetic_text'&&['synthetic_node_fixed_tool_no_sdk','synthetic_python_transport_fixture_no_sdk'].includes(r.executor_implementation)&&r.requested_engine_executed===false&&r.task_transition===false&&r.provider_calls===0&&r.network_calls===0&&r.cost_usd_cents===0,'output_or_effects');
 check(stable(r.journal)===stable([{sequence:1,event:'fixed_tool_started',capability_id:c.capability_id,run_id:r.run_id},{sequence:2,event:'fixed_tool_finished',capability_id:c.capability_id,run_id:r.run_id,output_sha256:expected}]),'tool_journal');
 check(p.format==='gptmax.synthetic-core-execution-receipt.v1'&&p.capability_id===c.capability_id&&p.project_id===c.project_id&&p.task_id===c.task_id&&p.run_id===r.run_id&&p.result_hash===hash(e.result)&&p.task_transition===false,'receipt_binding');
 chain(e.core_events);chain(e.broker_events);
 const own=e.core_events.filter(x=>x.entry_id===c.capability_id).map(x=>({...JSON.parse(x.body),hash:x.hash}));
 check(own.filter(x=>x.event==='started').length===1&&own.filter(x=>x.event==='claimed').length===1&&own.filter(x=>x.event==='capability_issued').length===1,'one_use');
 check(own.some(x=>x.event==='result_verified'&&x.hash===p.journal_head&&x.result_hash===hash(e.result)),'receipt_journal');
 return {status:'PASS_SYNTHETIC_MTLS_CAPABILITY_CYCLE',capability_id:c.capability_id,run_id:r.run_id,result_sha256:hash(e.result),receipt_sha256:hash(e.receipt),task_transition:false,SDK_executed:false,LLM_executed:false,production:false};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 check(process.argv.length===5,'usage: node verify.mjs EVIDENCE_JSON CORE_PUBLIC_PEM BROKER_PUBLIC_PEM');
 console.log(JSON.stringify(verifyEvidence(JSON.parse(readFileSync(process.argv[2],'utf8')),readFileSync(process.argv[3]),readFileSync(process.argv[4])),null,2));
}
