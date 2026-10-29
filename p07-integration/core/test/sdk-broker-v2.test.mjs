import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
import {Core} from '../experimental/protected-execution/core.mjs';
import {Broker} from '../experimental/protected-execution/broker.mjs';
import {SdkTransport} from '../experimental/protected-execution/sdk-transport.mjs';
import {canonical,sha,uid,signed,checked,capDomain,resultDomain,receiptDomain,SDK_CAP_DOMAIN,SDK_RESULT_DOMAIN,SDK_RECEIPT_DOMAIN,CAP_DOMAIN,RESULT_DOMAIN,RECEIPT_DOMAIN,validateExecutionResult,validateSdkReceipt,certPin} from '../experimental/protected-execution/contract.mjs';
import {verifyEvidence} from '../experimental/protected-execution/verify.mjs';
import {verifySdkBrokerEvidence} from '../experimental/protected-execution/verify-sdk-broker.mjs';
import {evidence,coreHandler,brokerHandler} from '../experimental/protected-execution/routes.mjs';
import {serve,client} from '../experimental/protected-execution/transport.mjs';
import {Store} from '../experimental/protected-execution/store.mjs';
import {createRecoveryBackup,validateRecoveryBackup} from '../experimental/protected-execution/recovery.mjs';
import {verifyRecoveryEvidence} from '../experimental/protected-execution/verify-recovery.mjs';
import {unit,pki,PEER,cleanup} from './protected-broker/fixture.mjs';
import {recoveryFixture} from './protected-broker/recovery-fixture.mjs';
import {config,faultRunner} from './sdk-transport/fixture.mjs';
let certs;before(()=>{certs=pki();});after(()=>certs.close());
const profile=cfg=>({format:'gptmax.sdk-execution-profile.v2',mode:'contract_fixture',source:{runner_sha256:cfg.runnerSha256,python_sha256:cfg.pythonSha256,requirements_sha256:null,sdk_commit:null}});
const args=c=>({capability:c,run_id:uid(),idempotency_key:'sdk_broker_v2_submit_key'});
function brokerConfig(f,transport,p,extra={}){return {path:join(f.root,'v2-broker.sqlite'),enabled:true,project:'1'.repeat(32),peer:PEER,capabilityKey:f.keys.publicKey,resultKey:f.result.privateKey,coreClient:(path,a)=>f.core.operation(path.slice(1),a,PEER),sdkV2Enabled:true,sdkProfile:p,tool:transport.asBrokerV2Tool({enabled:true}),...extra};}
async function fixture(fn,extra={}){const cfg=await config(),p=profile(cfg),f=unit({sdkV2Enabled:true,sdkProfile:p}),transport=new SdkTransport({...cfg,...extra.transport}),broker=new Broker(brokerConfig(f,transport,p,extra.broker));try{await fn({f,transport,broker,p,cfg,issue:f.issue});}finally{await Promise.allSettled([...broker.pending.values()]);broker.close();f.dispose();}}
test('v2 adapter, Core and Broker are independently default-off; legacy fixture API still refuses SDK',async()=>{
 const cfg=await config(),t=new SdkTransport(cfg),p=profile(cfg),f=unit();
 try{
  assert.throws(()=>t.asBrokerV2Tool(),/sdk_broker_v2_disabled/);assert.equal((await f.issue()).payload.format,'gptmax.execution-capability.v1');
  assert.throws(()=>new Core({...f.cfg,sdkProfile:p,sdkV2Enabled:false}),/sdk_profile_flag_mismatch/);
  assert.throws(()=>new Broker({...brokerConfig(f,t,p),sdkV2Enabled:false}),/unactivated_executor_profile/);assert.equal(t.spawned,0);
  const sdk=new SdkTransport({...cfg,mode:'pinned_sdk_scripted'});assert.throws(()=>sdk.asBrokerFixtureTool(),/sdk_broker_profile_not_activated/);await assert.rejects(sdk.preflight(),/sdk_transport_owner_run_gate/);assert.equal(sdk.spawned,0);
 }finally{f.dispose();}
});
test('real stdlib Python v2 fixture signs separate capability/result/receipt without claiming SDK execution',async()=>{
 await fixture(async({f,transport,broker,p})=>{
  const c=await f.issue(),a=args(c);assert.equal(c.payload.format,'gptmax.execution-capability.v2');assert.deepEqual(c.payload.execution_profile,p);
  assert.throws(()=>checked(c,f.keys.publicKey,CAP_DOMAIN),/bad_signature/);assert.equal((await broker.submit(a)).state,'FINISHED');
  const e=evidence(f.core,broker,c.payload.capability_id),v=verifySdkBrokerEvidence(e,f.keys.publicKey,f.result.publicKey);
  assert.equal(v.mode,'contract_fixture');assert.equal(v.SDK_execution_reported,false);assert.equal(e.result.payload.requested_engine_executed,false);assert.equal(e.SDK_executed,false);assert.equal(transport.spawned,1);
  for(const [env,key,domain]of [[e.result,f.result.publicKey,RESULT_DOMAIN],[e.receipt,f.keys.publicKey,RECEIPT_DOMAIN]])assert.throws(()=>checked(env,key,domain),/bad_signature/);
  assert.throws(()=>verifyEvidence(e,f.keys.publicKey,f.result.publicKey),/provenance/);
  assert.equal((await broker.submit(a)).state,'FINISHED');assert.equal(transport.spawned,1);assert.equal(f.core.store.journal(c.payload.capability_id).filter(x=>JSON.parse(x.body).event==='result_verified').length,1);
 });
});
test('capability source/profile mode cannot be changed after issue, even with valid Core signature',async()=>{
 await fixture(async({f,transport,broker})=>{const c=await f.issue();for(const change of [c=>c.execution_profile.source.python_sha256='0'.repeat(64),c=>c.execution_profile.mode='pinned_sdk_scripted',c=>c.project_id='f'.repeat(32)]){const bad=structuredClone(c.payload);change(bad);assert.throws(()=>broker.accept(args(signed(bad,f.keys.privateKey,SDK_CAP_DOMAIN))));}assert.equal(transport.spawned,0);});
});
test('old v1 capability cannot authorize v2 tool and v2 capability cannot enter old Broker',async()=>{
 const old=unit(),cfg=await config(),t=new SdkTransport(cfg),p=profile(cfg);
 try{const b=new Broker(brokerConfig(old,t,p));try{const c=await old.issue();assert.throws(()=>b.accept(args(c)),/broker_execution_profile_denied/);}finally{b.close();}}finally{old.dispose();}
 await fixture(async({f,transport})=>{const c=await f.issue(),b=new Broker({...brokerConfig(f,transport,profile(cfg)),path:join(f.root,'old.sqlite'),sdkV2Enabled:false,tool:async()=>{throw Error('not called');}});try{assert.throws(()=>b.accept(args(c)),/broker_execution_profile_denied/);}finally{b.close();}assert.equal(transport.spawned,0);});
});
test('Core profile revalidation rejects a stale profile before claim or child execution',async()=>{
 await fixture(async({f,transport,broker})=>{const c=await f.issue();assert.equal(Reflect.set(f.core.sdkProfile.source,'python_sha256','0'.repeat(64)),false);
  const changed=structuredClone(f.core.sdkProfile);changed.source.python_sha256='0'.repeat(64);
  const rotated=new Core({...f.cfg,sdkV2Enabled:true,sdkProfile:changed});f.core=rotated;
  try{assert.equal((await broker.submit(args(c))).state,'DENIED');assert.equal(transport.spawned,0);}finally{rotated.close();}
 });
});
test('v2 replay after Broker restart cannot reexecute the child or create a second receipt',async()=>{
 await fixture(async({f,transport,broker,p})=>{const c=await f.issue(),a=args(c);await broker.submit(a);const another=new Broker(brokerConfig(f,transport,p));try{assert.equal((await another.submit(a)).state,'FINISHED');assert.equal(transport.spawned,1);const conflict={...a,run_id:uid()};assert.throws(()=>another.accept(conflict),/idempotency_conflict/);}finally{another.close();}});
});
test('receipt v2 binds lease, profile, transcript and signed result; old signature domain is rejected',async()=>{
 await fixture(async({f,broker})=>{const c=await f.issue(),a=args(c);await broker.submit(a);const e=evidence(f.core,broker,c.payload.capability_id);for(const key of ['lease_id','result_hash','profile_sha256','transcript_sha256']){const r=structuredClone(e.receipt.payload);r[key]='0'.repeat(key==='lease_id'?32:64);assert.throws(()=>validateSdkReceipt(r,c.payload,a.run_id,e.result.payload.lease_id,e.result),/sdk_receipt_binding/);}assert.throws(()=>verifySdkBrokerEvidence({...e,receipt:signed(e.receipt.payload,f.keys.privateKey,RECEIPT_DOMAIN)},f.keys.publicKey,f.result.publicKey),/signature_invalid/);});
});
for(const [name,mutate]of [
 ['request nonce',e=>e.result.payload.transcript.request.invocation_id=uid()],
 ['request run',e=>e.result.payload.transcript.request.run_id=uid()],
 ['source',e=>e.result.payload.transcript.request.source.python_sha256='0'.repeat(64)],
 ['handoff',e=>e.result.payload.transcript.request.handoff_hash='0'.repeat(64)],
 ['output',e=>e.result.payload.transcript.response.output_sha256='0'.repeat(64)],
 ['SDK relabel',e=>e.result.payload.requested_engine_executed=true],
 ['provider effect',e=>e.result.payload.transcript.response.provider_calls=1],
 ['transcript receipt',e=>e.result.payload.transcript.receipt.response_sha256='0'.repeat(64)]
])test('independent verifier rejects '+name+' substitution, even when re-signed by the fixture Broker',async()=>{
 await fixture(async({f,broker})=>{const c=await f.issue(),a=args(c);await broker.submit(a);const e=evidence(f.core,broker,c.payload.capability_id);mutate(e);e.result.payload.transcript_sha256=sha(e.result.payload.transcript);e.result=signed(e.result.payload,f.result.privateKey,SDK_RESULT_DOMAIN);assert.throws(()=>verifySdkBrokerEvidence(e,f.keys.publicKey,f.result.publicKey));assert.throws(()=>validateExecutionResult(e.result.payload,c.payload,a.run_id,e.result.payload.lease_id));});
});
test('cancel before submission launches no child',async()=>{
 await fixture(async({f,transport,broker})=>{const c=await f.issue();f.core.cancel(c.payload.capability_id,'synthetic-grant-owner','1'.repeat(32));assert.equal((await broker.submit(args(c))).state,'DENIED');assert.equal(transport.spawned,0);});
});
for(const reason of ['cancel','timeout','stale'])test('v2 '+reason+' after Python output but before Core acceptance prevents a receipt and retry',async()=>{
 await fixture(async({f,transport,broker})=>{
  const c=await f.issue(),a=args(c),call=broker.coreClient;let changed=false;
  broker.coreClient=async(path,x)=>{if(path==='/complete'&&!changed){changed=true;if(reason==='cancel')f.core.cancel(c.payload.capability_id,'synthetic-grant-owner','1'.repeat(32));else if(reason==='timeout')f.core.clock=()=>c.payload.expires_at+1;else f.current={...f.current,revision:f.current.revision+1};}return call(path,x);};
  const r=await broker.submit(a);assert.equal(r.receipt,null);assert.equal(transport.spawned,1);assert.equal(f.core.store.get(c.payload.capability_id).receipt,null);
  // Remove an expired capability from the host validation clock; reconcile is status-only.
  assert.ok(['CANCELLED','TIMED_OUT','DENIED'].includes((await broker.reconcile(c.payload.capability_id)).state));assert.equal(transport.spawned,1);
 });
});
test('v2 complete response lost: reconcile retrieves the same signed receipt without another child',async()=>{
 await fixture(async({f,transport,broker})=>{const call=broker.coreClient;let lost=false;broker.coreClient=async(path,a)=>{const r=await call(path,a);if(path==='/complete'&&!lost){lost=true;throw Error('synthetic_lost_response');}return r;};const c=await f.issue(),a=args(c);assert.equal((await broker.submit(a)).state,'AWAITING_RECEIPT');assert.equal((await broker.reconcile(c.payload.capability_id)).state,'FINISHED');assert.equal(transport.spawned,1);verifySdkBrokerEvidence(evidence(f.core,broker,c.payload.capability_id),f.keys.publicKey,f.result.publicKey);});
});
for(const reason of ['cancel','timeout','stale'])test('in-flight inert Node fault fixture: '+reason+' is terminal and does not create a v2 receipt',async()=>{
 const cfg=await config(),p=profile(cfg),f=unit({sdkV2Enabled:true,sdkProfile:p}),transport=new SdkTransport(cfg);let calls=0;
 const tool=({signal})=>new Promise((_,reject)=>{calls++;const stop=()=>reject(Object.assign(Error('sdk_transport_cancelled'),{code:'sdk_transport_cancelled'}));signal.addEventListener('abort',stop,{once:true});if(signal.aborted)stop();});tool.executorKind='source_pinned_python_transport_v2';
 const broker=new Broker(brokerConfig(f,transport,p,{tool,heartbeatMs:20,timeoutMs:reason==='timeout'?30:1000}));let watch;
 try{const c=await f.issue(),a=args(c);if(reason!=='timeout')watch=setInterval(()=>{if(calls){if(reason==='cancel')f.core.cancel(c.payload.capability_id,'synthetic-grant-owner','1'.repeat(32));else f.current={...f.current,revision:f.current.revision+1};clearInterval(watch);}},5);
  const r=await broker.submit(a);assert.ok(['DENIED','TIMED_OUT','INDETERMINATE'].includes(r.state));assert.equal(r.receipt,null);await broker.submit(a);assert.equal(calls,1);assert.equal(transport.spawned,0);
 }finally{clearInterval(watch);await Promise.allSettled([...broker.pending.values()]);broker.close();f.dispose();}
});
test('crash boundary after a v2 start never reauthorizes execution on reconcile',async()=>{
 await fixture(async({f,transport,broker})=>{const c=await f.issue(),a=args(c),row=broker.accept(a),id=c.payload.capability_id;
  const claim=await f.core.operation('claim',{capability_id:id,run_id:a.run_id,capability_hash:sha(c)},PEER);await f.core.operation('start',{capability_id:id,run_id:a.run_id,lease_id:claim.lease_id},PEER);
  row.state='RUNNING';row.lease_id=claim.lease_id;broker.store.transaction(()=>{broker.store.save(id,row);broker.store.event(id,'synthetic_crash_boundary');});
  assert.equal((await broker.reconcile(id)).state,'INDETERMINATE');assert.equal(transport.spawned,0);await broker.submit(a);assert.equal(transport.spawned,0);
 });
});
test('unknown claims added to a signed v2 result are rejected by both implementations',async()=>{
 await fixture(async({f,broker})=>{const c=await f.issue(),a=args(c);await broker.submit(a);const e=evidence(f.core,broker,c.payload.capability_id);e.result.payload.OS_isolation_verified=true;e.result=signed(e.result.payload,f.result.privateKey,SDK_RESULT_DOMAIN);assert.throws(()=>verifySdkBrokerEvidence(e,f.keys.publicKey,f.result.publicKey),/record_shape/);assert.throws(()=>validateExecutionResult(e.result.payload,c.payload,a.run_id,e.result.payload.lease_id));});
});
test('real local mTLS + recovery anchor + D1 fence + Python fixture + independent v2 signatures and history backup',async()=>{
 await recoveryFixture(async r=>{
  const cfg=await config(),p=profile(cfg),brokerPeer=certPin(certs.broker.cert),corePeer=certPin(certs.core.cert),core=new Core({...r.f.cfg,brokerPeer,sdkV2Enabled:true,sdkProfile:p});
  const server=await serve({credentials:certs.core,peerPin:brokerPeer,handler:coreHandler(core),enabled:true}),coreClient=client({credentials:certs.broker,port:server.port,servername:'core.test',peerPin:corePeer,timeoutMs:5000});
  const transport=new SdkTransport(cfg),broker=new Broker({...brokerConfig(r.f,transport,p),path:join(r.f.root,'v2-wire.sqlite'),peer:brokerPeer,coreClient});
  const bserver=await serve({credentials:certs.broker,peerPin:corePeer,handler:brokerHandler(broker),enabled:true}),call=client({credentials:certs.core,port:bserver.port,servername:'broker.test',peerPin:brokerPeer});
  try{const c=await core.issue({project_id:'1'.repeat(32),policy_id:r.proposal.grant_id,idempotency_key:'sdk_v2_wire_issue_key'}),a=args(c);let s=await call('/submit',a);const deadline=Date.now()+15000;
   while(!['FINISHED','DENIED','TIMED_OUT','INDETERMINATE','AWAITING_RECEIPT'].includes(s.state)){assert.ok(Date.now()<deadline);await new Promise(ok=>setTimeout(ok,20));s=await call('/status',{capability_id:c.payload.capability_id,run_id:a.run_id});}
   assert.equal(s.state,'FINISHED',JSON.stringify(s));assert.equal(transport.spawned,1);assert.equal((await call('/submit',a)).state,'FINISHED');assert.equal(transport.spawned,1);
   const e=evidence(core,broker,c.payload.capability_id),v=verifySdkBrokerEvidence(e,r.f.keys.publicKey,r.f.result.publicKey);assert.equal(v.SDK_execution_reported,false);assert.equal(r.anchor.db.prepare('SELECT count(*) AS n FROM spent').get().n,1);
   const backup=await createRecoveryBackup(r.g.db,r.anchor,core.store,broker.store,r.backupKeys.privateKey,{quiesced:true,...r.trust});assert.equal(validateRecoveryBackup(backup,r.backupKeys.publicKey,'synthetic-grant-owner','1'.repeat(32),r.trust).format,'gptmax.synthetic-recovery-backup.v1');assert.equal(verifyRecoveryEvidence(backup,r.backupKeys.publicKey,r.f.keys.publicKey,r.f.result.publicKey).SDK_executed,false);
   const rolledCore=new Core({...r.f.cfg,path:join(r.f.root,'empty-rolled-core.sqlite'),brokerPeer,sdkV2Enabled:true,sdkProfile:p}),again=new SdkTransport(cfg),rolledBroker=new Broker({...brokerConfig(r.f,again,p),path:join(r.f.root,'empty-rolled-broker.sqlite'),peer:brokerPeer,coreClient:(path,x)=>rolledCore.operation(path.slice(1),x,brokerPeer)});
   try{const replay=await rolledCore.issue({project_id:'1'.repeat(32),policy_id:r.proposal.grant_id,idempotency_key:'v2_after_both_hosts_lost'});assert.equal((await rolledBroker.submit(args(replay))).state,'DENIED');assert.equal(again.spawned,0);assert.equal(r.anchor.db.prepare('SELECT count(*) AS n FROM spent').get().n,1);}finally{rolledBroker.close();rolledCore.close();}
   if(process.env.SDK_BROKER_V2_EVIDENCE_DIR){const dir=process.env.SDK_BROKER_V2_EVIDENCE_DIR;await mkdir(dir,{recursive:true});await writeFile(join(dir,'synthetic-v2-wire.json'),JSON.stringify(e,null,2)+'\n');await writeFile(join(dir,'independent-verifier.json'),JSON.stringify(v,null,2)+'\n');await writeFile(join(dir,'core-public.pem'),r.f.keys.publicKey.export({type:'spki',format:'pem'}));await writeFile(join(dir,'broker-public.pem'),r.f.result.publicKey.export({type:'spki',format:'pem'}));}
  }finally{await Promise.allSettled([...broker.pending.values()]);await bserver.close();await server.close();broker.close();core.close();}
 });
});
