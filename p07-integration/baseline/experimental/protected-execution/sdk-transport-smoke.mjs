// Standalone synthetic transport smoke. Not Core approval, not a production task or LLM.
import {readFile,realpath} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {SdkTransport,LOCK_SHA} from './sdk-transport.mjs';
import {sha,uid,scope,ENGINE,must} from './contract.mjs';
export function syntheticContext(){const hash=sha('synthetic-smoke-only'),now=Date.now();return {signal:new AbortController().signal,run_id:uid(),lease_id:uid(),capability:{format:'gptmax.execution-capability.v1',capability_id:uid(),issuer:'synthetic-core',audience:'synthetic-broker',broker_peer:hash,core_epoch:uid(),project_id:'1'.repeat(32),actor_id:'synthetic-grant-owner',core_revision:13,policy_id:uid(),policy_pin:{memory_id:uid(),memory_revision:1,content_hash:hash},approval_receipt:{proposal_id:uid(),approval_request_id:uid(),committed_request_id:uid(),accepted_project_revision:13,memory_revision:1,content_hash:hash},task_id:uid(),task_pin:{memory_id:uid(),memory_revision:4,content_hash:hash},handoff:{handoff_revision:10,handoff_hash:hash,execution_identity:hash},engine:ENGINE,scope:scope(),issued_at:now,expires_at:now+60000,max_uses:1}};}
export async function smoke({mode,python,root=null,lock=null,ownerConfirmed=false}){
 const runner=fileURLToPath(new URL('./sdk-child.py',import.meta.url)),binary=await realpath(python);
 const transport=new SdkTransport({enabled:true,mode,allowSdkExecution:ownerConfirmed,python,pythonSha256:sha(await readFile(binary)),runner,runnerSha256:sha(await readFile(runner)),sdkRoot:root,requirementsLock:lock,requirementsSha256:LOCK_SHA});
 const r=await transport.execute(syntheticContext());return {format:'gptmax.sdk-transport-smoke.v1',status:r.sdk_runtime_executed?'PASS_PINNED_SDK_TRANSPORT_SYNTHETIC':'PASS_CONTRACT_TRANSPORT_NOT_SDK',SDK_executed:r.sdk_runtime_executed,real_llm_executed:false,actual_owner_approval:false,production:false,provider_calls:0,request:transport.requests[0],child_response:r,transport_receipt:transport.receipts[0],OS_isolation_verified:false};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 try{
  const a=process.argv.slice(2);let options;
  if(a.length===1&&a[0]==='--contract-fixture')options={mode:'contract_fixture',python:execFileSync('python3',['-I','-c','import sys;print(sys.executable)'],{encoding:'utf8'}).trim()};
  else {must(a.length===7&&a[0]==='--sdk-root'&&a[2]==='--python'&&a[4]==='--lock'&&a[6]==='--owner-confirmed-synthetic-run','sdk_smoke_owner_gate');options={mode:'pinned_sdk_scripted',root:a[1],python:a[3],lock:a[5],ownerConfirmed:true};}
  console.log(JSON.stringify(await smoke(options),null,2));
 }catch(e){console.log(JSON.stringify({format:'gptmax.sdk-transport-smoke.v1',status:'BLOCKED_OR_REJECTED',SDK_executed:false,real_llm_executed:false,production:false,error_code:e.code||'sdk_transport_preflight_failed'}));process.exitCode=78;}
}
