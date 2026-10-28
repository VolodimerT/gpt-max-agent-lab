// Synthetic local D1/mTLS/Python fixture; no deployed owner or external service.
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {join} from 'node:path';
import {OwnerConfirmation,OWNER_DOMAIN} from '../../experimental/protected-execution/owner-confirmation.mjs';
import {ContinuityWitness,WITNESS_DOMAIN} from '../../experimental/protected-execution/continuity-witness.mjs';
import {Core} from '../../experimental/protected-execution/core.mjs';
import {Broker} from '../../experimental/protected-execution/broker.mjs';
import {SdkTransport} from '../../experimental/protected-execution/sdk-transport.mjs';
import {recoveryPolicyAuthority} from '../../experimental/protected-execution/recovery.mjs';
import {serve,client} from '../../experimental/protected-execution/transport.mjs';
import {coreHandler,brokerHandler} from '../../experimental/protected-execution/routes.mjs';
import {sha,uid,signed,certPin} from '../../experimental/protected-execution/contract.mjs';
import {pki} from './fixture.mjs';
import {recoveryFixture} from './recovery-fixture.mjs';
import {config} from '../sdk-transport/fixture.mjs';
const pair=()=>generateKeyPairSync('ed25519'),pem=k=>k.export({type:'spki',format:'pem'});
export async function wireFixture(fn,options={}){
 await recoveryFixture(async r=>{
  const certs=pki(),key=pair(),witnessKey=pair(),gate=new OwnerConfirmation(join(r.root,'independent-owner.sqlite'),key.publicKey),cfg=await config(),profile={format:'gptmax.sdk-execution-profile.v2',mode:'contract_fixture',source:{runner_sha256:cfg.runnerSha256,python_sha256:cfg.pythonSha256,requirements_sha256:null,sdk_commit:null}},pin=r.anchor.get(),spent=new Set();let lost=false,nonce;
  const authorityPin={project_id:pin.project_id,actor_id:pin.actor_id,store_id:pin.store_id,generation:pin.generation,epoch:pin.epoch};
  const witness=new ContinuityWitness({publicKey:witnessKey.publicKey,request:async q=>{
   let accepted=JSON.stringify(q.pin)===JSON.stringify(authorityPin);if(q.operation==='consume_execution'&&accepted){accepted=!spent.has(q.binding.identity);if(accepted)spent.add(q.binding.identity);if(options.revokeAtConsume)gate.revoke(nonce);if(options.loseAck&&!lost){lost=true;throw Error('synthetic_witness_ack_lost');}}
   return signed({format:'gptmax.witness-response.v1',request_sha256:sha(q),nonce:q.nonce,accepted,observed_at:Date.now()},witnessKey.privateKey,WITNESS_DOMAIN);
  }});r.anchor.witness=witness;
  const brokerPeer=certPin(certs.broker.cert),corePeer=certPin(certs.core.cert),authority=recoveryPolicyAuthority(r.g.db,'synthetic-grant-owner','1'.repeat(32),r.g.env,r.anchor),core=new Core({...r.f.cfg,path:join(r.root,'wire-core.sqlite'),authority,brokerPeer,sdkV2Enabled:true,sdkProfile:profile,ownerConfirmation:gate,requireIndependentAuthorization:true});
  let cs,bs,broker;const transport=new SdkTransport(cfg);
  try{
   cs=await serve({credentials:certs.core,peerPin:brokerPeer,handler:coreHandler(core),enabled:true});const callCore=client({credentials:certs.broker,port:cs.port,servername:'core.test',peerPin:corePeer,timeoutMs:5000});
   broker=new Broker({path:join(r.root,'wire-broker.sqlite'),enabled:true,project:'1'.repeat(32),peer:brokerPeer,capabilityKey:r.f.keys.publicKey,resultKey:r.f.result.privateKey,coreClient:callCore,sdkV2Enabled:true,sdkProfile:profile,tool:transport.asBrokerV2Tool({enabled:true})});
   bs=await serve({credentials:certs.broker,peerPin:corePeer,handler:brokerHandler(broker),enabled:true});const call=client({credentials:certs.core,port:bs.port,servername:'broker.test',peerPin:brokerPeer});
   const review=await core.approvalReview({project_id:'1'.repeat(32),policy_id:r.proposal.grant_id});nonce=review.challenge.nonce;const decision=signed({...review.challenge,format:'gptmax.owner-decision.v1',decision:'approve'},key.privateKey,OWNER_DOMAIN),capability=await core.issue({project_id:'1'.repeat(32),policy_id:r.proposal.grant_id,idempotency_key:'authorization_fixture_issue_once',owner_assertion:decision}),args={capability,run_id:uid(),idempotency_key:'authorization_fixture_submit_once'};
   const trust={core_public_pem:pem(r.f.keys.publicKey),broker_public_pem:pem(r.f.result.publicKey),owner_public_pem:pem(key.publicKey),witness_public_pem:pem(witnessKey.publicKey),owner_key_id:gate.keyId,authority_pin:authorityPin};
   await fn({r,gate,core,broker,transport,call,args,trust,review,decision,spent});
  }finally{if(broker)await Promise.allSettled([...broker.pending.values()]);await bs?.close();await cs?.close();broker?.close();core.close();gate.close();certs.close();}
 });
}
export async function submit(call,args){let status=await call('/submit',args),end=Date.now()+20000;while(!['FINISHED','DENIED','TIMED_OUT','INDETERMINATE','AWAITING_RECEIPT','CANCELLED'].includes(status.state)){assert.ok(Date.now()<end,'fixture_poll_deadline');await new Promise(ok=>setTimeout(ok,20));status=await call('/status',{capability_id:args.capability.payload.capability_id,run_id:args.run_id});}return status;}
