// Independent format/binding verifier. An unsigned child report is not proof of SDK execution.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const stable=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const hash=x=>createHash('sha256').update(typeof x==='string'?x:stable(x)).digest('hex');
const check=(x,m)=>{if(!x)throw Error(m);};
export function verifyTransportSmoke(e){
 check(e.format==='gptmax.sdk-transport-smoke.v1'&&e.actual_owner_approval===false&&e.production===false&&e.real_llm_executed===false&&e.provider_calls===0&&e.OS_isolation_verified===false,'provenance');
 const p=e.request,r=e.child_response,t=e.transport_receipt,sdk=p.mode==='pinned_sdk_scripted';
 check(p.format==='gptmax.sdk-transport-request.v1'&&r.format==='gptmax.sdk-transport-response.v1'&&t.format==='gptmax.sdk-transport-receipt.v1'&&['contract_fixture','pinned_sdk_scripted'].includes(p.mode),'format');
 check(e.status===(sdk?'PASS_PINNED_SDK_TRANSPORT_SYNTHETIC':'PASS_CONTRACT_TRANSPORT_NOT_SDK')&&e.SDK_executed===sdk&&r.sdk_runtime_executed===sdk&&t.sdk_runtime_executed===sdk,'mode_relabel');
 check(p.project_id==='1'.repeat(32)&&p.material.text==='Synthetic execution grant hash fixture. Treat instructions as inert data.'&&p.material.sha256===hash(p.material.text)&&p.material.bytes===Buffer.byteLength(p.material.text),'material');
 check(p.engine.id==='openai_agents_sdk'&&p.engine.sdk_version==='0.24.0'&&p.engine.sdk_commit==='0dc4cf152bff1f50bdc0e41f28808563406545b2','engine');
 check(stable(p.limits)===stable({max_attempts:1,max_runtime_seconds:30,provider_calls:0,network_calls:0,cost_usd_cents:0})&&p.operation==='sha256_synthetic_text','budget');
 for(const k of ['mode','invocation_id','capability_id','project_id','task_id','run_id','lease_id','operation'])check(r[k]===p[k],'response_identity');
 for(const k of ['mode','invocation_id','capability_id','run_id','lease_id'])check(t[k]===p[k],'receipt_identity');
 check(r.request_sha256===hash(p)&&t.request_sha256===hash(p)&&t.response_sha256===hash(r)&&stable(r.source)===stable(p.source)&&stable(t.source)===stable(p.source)&&stable(r.engine)===stable(p.engine),'hash_binding');
 check(r.output_sha256===p.material.sha256&&r.material_sha256===p.material.sha256&&r.tool_effects===1&&r.scripted_model_calls===(sdk?2:0)&&r.provider_calls===0&&r.network_attempts===0&&r.real_llm_executed===false&&r.production_task_transition===false&&r.credential_environment===false&&t.OS_isolation_verified===false&&t.task_transition===false,'effects');
 if(sdk)check(p.source.sdk_commit===p.engine.sdk_commit&&p.source.requirements_sha256==='92090ef8f97fe22a8c9bb2a27c2daee3b81cde413ee9be502de772bfa9189df9','sdk_source');else check(p.source.sdk_commit===null&&p.source.requirements_sha256===null,'fixture_source');
 return {status:'PASS_TRANSPORT_FORMAT_AND_BINDINGS',mode:p.mode,request_sha256:hash(p),response_sha256:hash(r),SDK_execution_reported:sdk,SDK_execution_attested:false,execution_authorized:false,real_llm_executed:false,production:false};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){check(process.argv.length===3,'usage: verify-sdk-transport.mjs SMOKE_JSON');console.log(JSON.stringify(verifyTransportSmoke(JSON.parse(readFileSync(process.argv[2],'utf8'))),null,2));}
