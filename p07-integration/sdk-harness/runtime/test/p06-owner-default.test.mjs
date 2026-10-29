import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {join} from 'node:path';
import {Core} from '../experimental/protected-execution/core.mjs';
import {OwnerConfirmation,OWNER_DOMAIN} from '../experimental/protected-execution/owner-confirmation.mjs';
import {signed} from '../experimental/protected-execution/contract.mjs';
import {unit,temp,cleanup} from './protected-broker/fixture.mjs';
const sdk={format:'gptmax.sdk-execution-profile.v2',mode:'pinned_sdk_scripted',source:{runner_sha256:'71bcf4e8400c7bd0bb9a01a47273380f34d977840f8c3a16062fe2d08f4774d3',python_sha256:'1'.repeat(64),requirements_sha256:'92090ef8f97fe22a8c9bb2a27c2daee3b81cde413ee9be502de772bfa9189df9',sdk_commit:'0dc4cf152bff1f50bdc0e41f28808563406545b2'}};
test('FIX-03 constructor default denies unsigned v1 execution; false flag cannot opt out',async()=>{
 const f=unit();let core;
 try{const {requireIndependentAuthorization,syntheticFixture,...cfg}=f.cfg;core=new Core({...cfg,path:join(f.root,'default.sqlite')});await assert.rejects(core.issue({project_id:f.cfg.project,policy_id:f.current.policy.grant_id,idempotency_key:'unsigned_default_denied'}),/independent_owner/);assert.throws(()=>new Core({...cfg,requireIndependentAuthorization:false,path:join(f.root,'optout.sqlite')}),/fixture|authorization/);}finally{core?.close();f.dispose();}
});
test('FIX-03 SDK and unknown/inconsistent profiles cannot be enabled as unsigned fixtures',()=>{
 const f=unit();try{
  assert.throws(()=>new Core({...f.cfg,syntheticFixture:true,requireIndependentAuthorization:false,sdkV2Enabled:true,sdkProfile:sdk}),/fixture|authorization/);
  assert.throws(()=>new Core({...f.cfg,sdkProfile:sdk,sdkV2Enabled:false}),/profile/);
  assert.throws(()=>new Core({...f.cfg,sdkV2Enabled:true,sdkProfile:{...sdk,mode:'unreviewed_profile'}}),/profile/);
  assert.throws(()=>new Core({...f.cfg,syntheticFixture:true,requireIndependentAuthorization:false,actor:'untrusted-real-owner'}),/fixture/);
 }finally{f.dispose();}
});
test('FIX-03 explicit local fixture stays confined and authorization/profile flags cannot change',async()=>{
 const f=unit({syntheticFixture:true,requireIndependentAuthorization:false});try{
  const c=await f.issue();assert.deepEqual(c.payload.scope.allowed_operations,['sha256_synthetic_text']);assert.equal(c.payload.scope.limits.provider_calls,0);assert.equal(c.payload.scope.limits.network_calls,0);assert.equal(c.payload.scope.private_memory_export,false);
  for(const [key,value]of [['requireIndependentAuthorization',false],['syntheticFixture',false],['sdkProfile',sdk],['actor','untrusted-real-owner']])assert.equal(Reflect.set(f.core,key,value),false);
 }finally{f.dispose();}
});
test('FIX-03 independent v1 owner signatures enforce missing/wrong signer TTL revocation and replay',async()=>{
 const f=unit(),root=temp(),key=generateKeyPairSync('ed25519'),witness=generateKeyPairSync('ed25519'),gate=new OwnerConfirmation(join(root,'owner.sqlite'),key.publicKey);let core,now=Date.now();
 try{
  f.cfg.authority.continuityProtected=true;f.cfg.authority.continuityWitnessKey=()=>witness.publicKey;
  core=new Core({...f.cfg,path:join(root,'core.sqlite'),requireIndependentAuthorization:true,syntheticFixture:false,ownerConfirmation:gate});
  const challenge=()=>core.approvalChallenge({project_id:f.cfg.project,policy_id:f.current.policy.grant_id});
  const issue=assertion=>core.issue({project_id:f.cfg.project,policy_id:f.current.policy.grant_id,idempotency_key:'independent_default_once',owner_assertion:assertion});
  await assert.rejects(issue(null),/independent_owner_assertion/);
  const q=await challenge(),sign=(q,k=key.privateKey)=>signed({...q,format:'gptmax.owner-decision.v1',decision:'approve'},k,OWNER_DOMAIN);
  await assert.rejects(issue(sign(q,f.keys.privateKey)),/bad_signature/);
  const stale=await challenge();gate.revoke(stale.nonce);await assert.rejects(issue(sign(stale)),/binding_or_expiry/);
  const expired=await challenge();await assert.rejects(issue(sign({...expired,issued_at:now-120000,expires_at:now-60000})),/binding_or_expiry/);
  const c=await issue(sign(q));assert.equal(c.payload.format,'gptmax.execution-capability.v1');
  const proof=gate.publicEvidence(c.payload.capability_id);assert.equal(proof.intent.execution_profile,null);
  gate.revoke(q.nonce);await assert.rejects(core.current(c.payload),/independent_owner/);
  await assert.rejects(issue(sign(q)),/independent_owner|binding_or_expiry/);
 }finally{core?.close();gate.close();f.dispose();cleanup(root);}
});
