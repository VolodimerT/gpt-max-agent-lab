// One synthetic cycle only. No SDK/authority import or constructor before explicit local gates.
import assert from 'node:assert/strict';
import {readFile,realpath,mkdir,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {generateKeyPairSync} from 'node:crypto';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {verifyPackage} from './verify-package.mjs';
export function parseOptions(a){
 if(a.length===2&&a[0]==='--contract-fixture')return {mode:'contract_fixture',output:resolve(a[1]),transportEnabled:true,sdkEnabled:false,brokerEnabled:true};
 assert.ok(a.length===7&&a[0]==='--sdk-root'&&a[2]==='--python'&&a[4]==='--output'&&a[6]==='--owner-confirmed-fifth-synthetic-job','owner_fifth_job_gate');
 return {mode:'pinned_sdk_scripted',sdkRoot:resolve(a[1]),python:resolve(a[3]),output:resolve(a[5]),transportEnabled:true,sdkEnabled:true,brokerEnabled:true};
}
export async function smoke({mode,output,python,sdkRoot,transportEnabled=false,sdkEnabled=false,brokerEnabled=false}={}){
 assert.equal(transportEnabled,true,'transport_default_off');assert.equal(brokerEnabled,true,'broker_default_off');
 assert.ok(['contract_fixture','pinned_sdk_scripted'].includes(mode),'mode');if(mode==='pinned_sdk_scripted')assert.equal(sdkEnabled,true,'sdk_default_off');else assert.equal(sdkEnabled,false,'fixture_sdk_denied');
 await verifyPackage();
 const [{grantFixture,pid,actor,mid},{pki,temp,cleanup},{Core},{Broker},{SdkTransport,LOCK_SHA},{RecoveryAnchor,recoveryPolicyAuthority},{installSyntheticAuthorityFence},{serve,client},{coreHandler,brokerHandler,evidence},{sha,uid,certPin},{verifySdkBrokerEvidence}]=await Promise.all([
  import('./runtime/test/fixtures/execution-grant-fixture.mjs'),import('./runtime/test/protected-broker/fixture.mjs'),import('./runtime/experimental/protected-execution/core.mjs'),import('./runtime/experimental/protected-execution/broker.mjs'),import('./runtime/experimental/protected-execution/sdk-transport.mjs'),import('./runtime/experimental/protected-execution/recovery.mjs'),import('./runtime/experimental/protected-execution/authority-fence.mjs'),import('./runtime/experimental/protected-execution/transport.mjs'),import('./runtime/experimental/protected-execution/routes.mjs'),import('./runtime/experimental/protected-execution/contract.mjs'),import('./runtime/experimental/protected-execution/verify-sdk-broker.mjs')]);
 const runner=fileURLToPath(new URL('./runtime/experimental/protected-execution/sdk-child.py',import.meta.url)),lock=fileURLToPath(new URL('./runtime/experimental/protected-execution/requirements-sdk.lock',import.meta.url));
 python??=execFileSync('python3',['-I','-c','import sys;print(sys.executable)'],{encoding:'utf8'}).trim();
 const cfg={enabled:transportEnabled,mode,allowSdkExecution:sdkEnabled,python,pythonSha256:sha(await readFile(await realpath(python))),runner,runnerSha256:sha(await readFile(runner)),sdkRoot,requirementsLock:lock,requirementsSha256:LOCK_SHA,timeoutMs:10000};
 const profile={format:'gptmax.sdk-execution-profile.v2',mode,source:{runner_sha256:cfg.runnerSha256,python_sha256:cfg.pythonSha256,requirements_sha256:mode==='pinned_sdk_scripted'?LOCK_SHA:null,sdk_commit:mode==='pinned_sdk_scripted'?'0dc4cf152bff1f50bdc0e41f28808563406545b2':null}};
 // The reviewed fixture creates synthetic D1 state and simulates owner UI approval; no owner grant.
 let proof;
 await grantFixture(async g=>{
  const root=temp(),certs=pki(),keys=generateKeyPairSync('ed25519'),resultKeys=generateKeyPairSync('ed25519'),transport=new SdkTransport(cfg);
  let anchor,core,broker,cs,bs;
  try{
   anchor=new RecoveryAnchor(join(root,'outside-backups-anchor.sqlite'),actor,pid,{syntheticFixture:true});
   await installSyntheticAuthorityFence(g.db,actor,pid,{syntheticFixture:true});await anchor.initialise(g.db);
   const proposal=await g.prepare(g.issue());await g.approve(proposal);
   const task=async()=>g.db.prepare('SELECT h.revision,r.content_hash,r.record FROM gpt_p31_memory_heads h JOIN gpt_p31_memory_revisions r ON r.project_id=h.project_id AND r.memory_id=h.memory_id AND r.revision=h.revision WHERE h.project_id=? AND h.memory_id=?').bind(pid,mid).first();
   const before=await task(),brokerPeer=certPin(certs.broker.cert),corePeer=certPin(certs.core.cert);
   core=new Core({path:join(root,'core.sqlite'),authority:recoveryPolicyAuthority(g.db,actor,pid,g.env,anchor),actor,project:pid,enabled:true,capabilityKey:keys.privateKey,brokerResultKey:resultKeys.publicKey,brokerPeer,leaseMs:5000,sdkV2Enabled:brokerEnabled,sdkProfile:profile});
   cs=await serve({credentials:certs.core,peerPin:brokerPeer,handler:coreHandler(core),enabled:true});
   const coreClient=client({credentials:certs.broker,port:cs.port,servername:'core.test',peerPin:corePeer,timeoutMs:5000});
   broker=new Broker({path:join(root,'broker.sqlite'),enabled:true,project:pid,peer:brokerPeer,capabilityKey:keys.publicKey,resultKey:resultKeys.privateKey,coreClient,sdkV2Enabled:brokerEnabled,sdkProfile:profile,tool:transport.asBrokerV2Tool({enabled:brokerEnabled})});
   bs=await serve({credentials:certs.broker,peerPin:corePeer,handler:brokerHandler(broker),enabled:true});
   const call=client({credentials:certs.core,port:bs.port,servername:'broker.test',peerPin:brokerPeer}),capability=await core.issue({project_id:pid,policy_id:proposal.grant_id,idempotency_key:'sdk_broker_job_issue_once'}),args={capability,run_id:uid(),idempotency_key:'sdk_broker_job_submit_once'};
   let status=await call('/submit',args);const deadline=Date.now()+40000;
   while(!['FINISHED','CANCELLED','DENIED','TIMED_OUT','INDETERMINATE','AWAITING_RECEIPT'].includes(status.state)){assert.ok(Date.now()<deadline,'poll_deadline');await new Promise(ok=>setTimeout(ok,25));status=await call('/status',{capability_id:capability.payload.capability_id,run_id:args.run_id});}
   assert.equal(status.state,'FINISHED',JSON.stringify(status));assert.equal(transport.spawned,1);
   const wire=evidence(core,broker,capability.payload.capability_id),verified=verifySdkBrokerEvidence(wire,keys.publicKey,resultKeys.publicKey);
   assert.equal(verified.SDK_execution_reported,mode==='pinned_sdk_scripted');
   assert.equal((await call('/submit',args)).state,'FINISHED');assert.equal(transport.spawned,1,'replay_child_count');
   assert.deepEqual(await task(),before,'synthetic_task_changed');
   const fences=await g.db.prepare('SELECT count(*) AS n FROM gpt_synthetic_execution_fences').first(),results=await g.db.prepare('SELECT count(*) AS n FROM gpt_synthetic_execution_results').first();
   assert.equal(fences.n,1);assert.equal(results.n,1);assert.equal(anchor.db.prepare('SELECT count(*) AS n FROM spent').get().n,1);
   proof={format:'gptmax.sdk-broker-smoke.v1',mode,wire,core_public_pem:keys.publicKey.export({type:'spki',format:'pem'}),broker_public_pem:resultKeys.publicKey.export({type:'spki',format:'pem'}),verification:verified,observations:{child_count:transport.spawned,replay_child_count:transport.spawned,authority_fences:fences.n,authority_results:results.n,retained_anchor_spent:1,synthetic_task_head_unchanged:true},owner_approval:'synthetic_fixture_only',production:false,LLM_executed:false,SDK_execution_attested:false};
  }finally{
   if(broker)await Promise.allSettled([...broker.pending.values()]);await bs?.close();await cs?.close();broker?.close();core?.close();anchor?.close();certs.close();cleanup(root);
  }
 });
 await mkdir(output,{recursive:true});await writeFile(join(output,'sdk-broker-smoke.json'),JSON.stringify(proof,null,2)+'\n');return proof;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 try{const p=await smoke(parseOptions(process.argv.slice(2)));console.log(JSON.stringify({status:p.verification.status,mode:p.mode,SDK_execution_reported:p.verification.SDK_execution_reported,broker_acceptance:true,production_task_transition:false}));}
 catch(e){console.error(JSON.stringify({status:'BLOCKED_OR_REJECTED',code:e.code||e.message}));process.exitCode=78;}
}
