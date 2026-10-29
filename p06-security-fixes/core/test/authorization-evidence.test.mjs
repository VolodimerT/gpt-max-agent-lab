// Author-written synthetic regression/evidence tests, NOT independent owner or deployed service attestation.
import test,{before} from 'node:test';
import {wireFixture,submit} from './protected-broker/authorization-fixture.mjs';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
import {OwnerConfirmation,OWNER_DOMAIN} from '../experimental/protected-execution/owner-confirmation.mjs';
import {authorizationEvidence} from '../experimental/protected-execution/routes.mjs';
import {verifyAuthorizationEvidence} from '../experimental/protected-execution/verify-authorization.mjs';
import {sha,uid,signed} from '../experimental/protected-execution/contract.mjs';
import {temp,cleanup,unit} from './protected-broker/fixture.mjs';
import {config} from './sdk-transport/fixture.mjs';
const pair=()=>generateKeyPairSync('ed25519'),pem=k=>k.export({type:'spki',format:'pem'});
async function owner(fn){const root=temp(),key=pair(),gate=new OwnerConfirmation(join(root,'owner.sqlite'),key.publicKey),intent={actor_id:'synthetic-grant-owner',project_id:'1'.repeat(32),policy_expires_at:new Date(Date.now()+60000).toISOString()},challenge=gate.challenge(intent),id=uid(),decision=signed({...challenge,format:'gptmax.owner-decision.v1',decision:'approve'},key.privateKey,OWNER_DOMAIN);try{gate.consume(decision,intent,id);await fn({root,key,gate,intent,challenge,id,decision});}finally{gate.close();cleanup(root);}}
test('owner revocation cannot be undone with UPDATE, REPLACE, deletion or a nonce alias',async()=>owner(async({gate,intent,challenge,id})=>{
 gate.revoke(challenge.nonce);assert.throws(()=>gate.assertCapability({capability_id:id},intent),/independent_owner/);
 assert.throws(()=>gate.db.prepare("UPDATE decisions SET state='CONSUMED' WHERE nonce=?").run(challenge.nonce),/immutable_owner/);
 const row=gate.db.prepare('SELECT * FROM decisions WHERE nonce=?').get(challenge.nonce);
 for(const nonce of [challenge.nonce,uid()])assert.throws(()=>gate.db.prepare('INSERT OR REPLACE INTO decisions VALUES(?,?,?,?,?,?,?)').run(nonce,row.intent,row.expires,'CONSUMED',id,row.decision_hash,row.key_pin),/immutable_owner/);
 assert.throws(()=>gate.db.prepare('DELETE FROM decisions WHERE nonce=?').run(challenge.nonce),/immutable_owner/);assert.throws(()=>gate.assertCapability({capability_id:id},intent),/independent_owner/);
}));
test('completed owner binding and public proofs cannot be altered by SQL DML',async()=>owner(async({gate,intent,id})=>{
 for(const [field,value]of [['intent','{}'],['expires',Date.now()+300000],['key_pin','0'.repeat(64)],['capability_id',uid()],['decision_hash','0'.repeat(64)]])assert.throws(()=>gate.db.prepare('UPDATE decisions SET '+field+'=? WHERE capability_id=?').run(value,id),/immutable_owner/);
 const proof=gate.db.prepare('SELECT * FROM owner_proofs WHERE capability_id=?').get(id);assert.throws(()=>gate.db.prepare("UPDATE owner_proofs SET decision='{}'").run(),/immutable_owner/);assert.throws(()=>gate.db.prepare('DELETE FROM owner_proofs').run(),/immutable_owner/);assert.throws(()=>gate.db.prepare('INSERT OR REPLACE INTO owner_proofs VALUES(?,?,?,?,?)').run(id,uid(),proof.intent,proof.decision,proof.key_pin),/immutable_owner/);assert.equal(gate.assertCapability({capability_id:id},intent),true);
}));
test('public signed decision is reverified even after a DDL-capable writer tampers with proof bytes',async()=>owner(async({gate,intent,id})=>{gate.db.exec('DROP TRIGGER owner_proofs_update');gate.db.prepare("UPDATE owner_proofs SET decision=? WHERE capability_id=?").run(JSON.stringify({payload:{decision:'approve'},signature:'A'.repeat(86)}),id);assert.throws(()=>gate.assertCapability({capability_id:id},intent));}));
test('owner-start fence is one-shot across verifier restart and cannot be replaced',async()=>owner(async({root,key,gate,intent,id})=>{
 const c={capability_id:id},start=gate.authorizeStart(c,intent,uid(),uid()),other=new OwnerConfirmation(join(root,'owner.sqlite'),key.publicKey);try{assert.throws(()=>other.authorizeStart(c,intent,start.run_id,start.lease_id),/owner_start_already_consumed/);assert.throws(()=>other.db.prepare('INSERT OR REPLACE INTO owner_starts VALUES(?,?)').run(id,'{}'),/immutable_owner/);}finally{other.close();}
}));
test('legacy hash-only owner approval is preserved but denied, never silently upgraded',async()=>{
 const root=temp(),key=pair(),path=join(root,'legacy.sqlite'),intent={policy_expires_at:new Date(Date.now()+60000).toISOString()},id=uid(),db=new DatabaseSync(path);db.exec('CREATE TABLE decisions(nonce TEXT PRIMARY KEY,intent TEXT NOT NULL,expires INTEGER NOT NULL,state TEXT NOT NULL,capability_id TEXT UNIQUE,decision_hash TEXT,key_pin TEXT NOT NULL)');db.prepare('INSERT INTO decisions VALUES(?,?,?,?,?,?,?)').run(uid(),JSON.stringify(intent),Date.now()+60000,'CONSUMED',id,'0'.repeat(64),sha(pem(key.publicKey)));db.close();const gate=new OwnerConfirmation(path,key.publicKey);try{assert.throws(()=>gate.assertCapability({capability_id:id},intent),/owner_evidence_missing/);assert.equal(gate.db.prepare('SELECT count(*) AS n FROM decisions').get().n,1);}finally{gate.close();cleanup(root);}
});
test('pinned SDK cannot reuse Core, Broker or owner key as witness, or omit its key pin',async()=>{
 const cfg=await config(),profile={format:'gptmax.sdk-execution-profile.v2',mode:'pinned_sdk_scripted',source:{runner_sha256:cfg.runnerSha256,python_sha256:cfg.pythonSha256,requirements_sha256:'92090ef8f97fe22a8c9bb2a27c2daee3b81cde413ee9be502de772bfa9189df9',sdk_commit:'0dc4cf152bff1f50bdc0e41f28808563406545b2'}},root=temp(),key=pair(),gate=new OwnerConfirmation(join(root,'owner.sqlite'),key.publicKey),f=unit({sdkV2Enabled:true,sdkProfile:profile,ownerConfirmation:gate});f.cfg.authority.continuityProtected=true;
 try{await assert.rejects(f.issue(),/witness_public_key/);for(const pub of [f.keys.publicKey,f.result.publicKey,key.publicKey]){f.cfg.authority.continuityWitnessKey=()=>pub;await assert.rejects(f.issue(),/key_must_be_independent/);}}finally{f.dispose();gate.close();cleanup(root);}
});
test('fixture-to-SDK configuration change still requires independent authorization',async()=>{const cfg=await config(),p={format:'gptmax.sdk-execution-profile.v2',mode:'contract_fixture',source:{runner_sha256:cfg.runnerSha256,python_sha256:cfg.pythonSha256,requirements_sha256:null,sdk_commit:null}},f=unit({sdkV2Enabled:true,sdkProfile:p});try{
 assert.equal(Reflect.set(f.core.sdkProfile,'mode','pinned_sdk_scripted'),false);
 assert.equal(Reflect.set(f.core.sdkProfile.source,'requirements_sha256','92090ef8f97fe22a8c9bb2a27c2daee3b81cde413ee9be502de772bfa9189df9'),false);
 assert.equal(Reflect.set(f.core.sdkProfile.source,'sdk_commit','0dc4cf152bff1f50bdc0e41f28808563406545b2'),false);
 assert.equal((await f.issue()).payload.execution_profile.mode,'contract_fixture');
}finally{f.dispose();}});
let baseEvidence,baseTrust;
before(async()=>wireFixture(async({core,broker,transport,call,args,trust,decision,spent})=>{
 const status=await submit(call,args);assert.equal(status.state,'FINISHED',JSON.stringify(status));assert.equal(transport.spawned,1);assert.equal(spent.size,1);assert.equal((await call('/submit',args)).state,'FINISHED');assert.equal(transport.spawned,1);
 baseEvidence=authorizationEvidence(core,broker,args.capability.payload.capability_id);baseTrust=trust;
 assert.ok(!JSON.stringify(transport.requests[0]).includes(decision.signature));assert.ok(!JSON.stringify(transport.requests[0]).includes(decision.payload.nonce));
 const verified=verifyAuthorizationEvidence(baseEvidence,trust);assert.equal(verified.SDK_execution_reported,false);
 if(process.env.AUTHORIZATION_EVIDENCE_DIR){const dir=process.env.AUTHORIZATION_EVIDENCE_DIR;await mkdir(dir,{recursive:true});for(const [name,value]of Object.entries({'authorization.json':baseEvidence,'public-trust.json':trust,'verification.json':verified}))await writeFile(join(dir,name),JSON.stringify(value,null,2)+'\n');}
}));
test('independent verifier validates owner/witness signatures and signed Core receipt in a real fixture wire cycle',()=>{const v=verifyAuthorizationEvidence(baseEvidence,baseTrust);assert.equal(v.status,'PASS_SYNTHETIC_AUTHORIZATION_CHAIN');assert.equal(v.real_owner_attested,false);assert.equal(v.external_witness_deployment_attested,false);assert.equal(v.revocation_currently_verified,false);assert.equal(v.audit_checkpoint_verified,false);});
for(const [name,mutate]of [
 ['owner signature',e=>e.authorization.owner.decision.signature='A'.repeat(86)],
 ['owner scope',e=>e.authorization.owner.intent.scope.allowed_operations=['shell']],
 ['owner nonce',e=>e.authorization.owner.decision.payload.nonce=uid()],
 ['owner capability',e=>e.authorization.owner.capability_id=uid()],
 ['owner start lease',e=>e.authorization.owner_start.lease_id=uid()],
 ['witness signature',e=>e.authorization.witness.response.signature='A'.repeat(86)],
 ['witness operation',e=>e.authorization.witness.request.operation='assert_generation'],
 ['witness nonce',e=>e.authorization.witness.request.nonce=uid()],
 ['witness generation',e=>e.authorization.witness.request.pin.generation++],
 ['witness run',e=>e.authorization.witness.request.binding.run_id=uid()],
 ['Core receipt',e=>e.wire.receipt.signature='A'.repeat(86)],
 ['journal authorization pin',e=>e.wire.core_events.find(x=>JSON.parse(x.body).event==='started').body+=' '],
 ['real-owner relabel',e=>e.real_owner_attested=true],
 ['SDK relabel',e=>e.wire.SDK_executed=true]
])test('public evidence rejects '+name,()=>{const e=structuredClone(baseEvidence);mutate(e);assert.throws(()=>verifyAuthorizationEvidence(e,baseTrust));});
test('verifier requires separately supplied owner/witness keys and generation pin',()=>{for(const change of [{owner_public_pem:baseTrust.core_public_pem},{witness_public_pem:baseTrust.broker_public_pem},{owner_key_id:'unreviewed'},{authority_pin:{...baseTrust.authority_pin,generation:baseTrust.authority_pin.generation+1}}])assert.throws(()=>verifyAuthorizationEvidence(baseEvidence,{...baseTrust,...change}));});
test('offline trust input rejects private PEM even though crypto could derive its public key',()=>{assert.throws(()=>verifyAuthorizationEvidence(baseEvidence,{...baseTrust,owner_public_pem:pair().privateKey.export({type:'pkcs8',format:'pem'})}),/public_key_required/);});
test('unknown witness acknowledgement burns owner start and never starts Python',async()=>wireFixture(async({core,transport,call,args,spent,gate})=>{
 const status=await submit(call,args);assert.notEqual(status.state,'FINISHED');assert.equal(transport.spawned,0);assert.equal(spent.size,1);const row=core.store.get(args.capability.payload.capability_id);await assert.rejects(core.operation('start',{capability_id:args.capability.payload.capability_id,run_id:args.run_id,lease_id:row.lease_id},core.brokerPeer));assert.equal(gate.db.prepare('SELECT count(*) AS n FROM owner_starts').get().n,1);assert.equal(transport.spawned,0);
},{loseAck:true}));
test('owner revocation observed during witness consume prevents child dispatch and signed acceptance',async()=>wireFixture(async({core,broker,transport,call,args})=>{
 const status=await submit(call,args);assert.notEqual(status.state,'FINISHED');assert.equal(transport.spawned,0);assert.equal(core.store.get(args.capability.payload.capability_id).receipt,null);assert.throws(()=>authorizationEvidence(core,broker,args.capability.payload.capability_id),/evidence_missing/);
},{revokeAtConsume:true}));
