// Synthetic adversarial proofs only. No SDK/LLM, real owner credential, production data or account changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {secretLike} from '../worker/data-guard.mjs';
import {commitFailure} from '../worker/write-failure.mjs';
import {writeTool,exportHistory,restoreHistory} from '../worker/p31.mjs';
import {sourceInput} from '../worker/source-rules.mjs';
import {sourceTool} from '../worker/sources.mjs';
import {grantFixture,pid,actor} from './fixtures/execution-grant-fixture.mjs';
import {unit,temp,cleanup,PEER} from './protected-broker/fixture.mjs';
import {recoveryFixture} from './protected-broker/recovery-fixture.mjs';
import {Core} from '../experimental/protected-execution/core.mjs';
import {Broker} from '../experimental/protected-execution/broker.mjs';
import {RecoveryAnchor,recoveryPolicyAuthority} from '../experimental/protected-execution/recovery.mjs';
import {OwnerConfirmation,OWNER_DOMAIN} from '../experimental/protected-execution/owner-confirmation.mjs';
import {ContinuityWitness,WITNESS_DOMAIN} from '../experimental/protected-execution/continuity-witness.mjs';
import {prepareAuditCheckpoint,verifyAuditCheckpoint,AUDIT_DOMAIN} from '../experimental/protected-execution/audit-integrity.mjs';
import {sha,uid,signed,CAP_DOMAIN,scope} from '../experimental/protected-execution/contract.mjs';
const pair=()=>generateKeyPairSync('ed25519');
const sdkProfile={format:'gptmax.sdk-execution-profile.v2',mode:'pinned_sdk_scripted',source:{runner_sha256:'71bcf4e8400c7bd0bb9a01a47273380f34d977840f8c3a16062fe2d08f4774d3',python_sha256:'1'.repeat(64),requirements_sha256:'92090ef8f97fe22a8c9bb2a27c2daee3b81cde413ee9be502de772bfa9189df9',sdk_commit:'0dc4cf152bff1f50bdc0e41f28808563406545b2'}};
async function ownerFixture(fn){const root=temp(),key=pair(),witnessKey=pair().publicKey,gate=new OwnerConfirmation(join(root,'owner.db'),key.publicKey),f=unit({sdkV2Enabled:true,sdkProfile:sdkProfile,ownerConfirmation:gate});f.cfg.authority.continuityProtected=true;f.cfg.authority.continuityWitnessKey=()=>witnessKey;const challenge=()=>f.core.approvalChallenge({project_id:pid,policy_id:f.current.policy.grant_id});const decision=(q,change={},signer=key.privateKey)=>signed({...q,format:'gptmax.owner-decision.v1',decision:'approve',...change},signer,OWNER_DOMAIN);try{await fn({root,key,gate,f,challenge,decision});}finally{f.dispose();gate.close();cleanup(root);}}
test('browser session alone can approve a synthetic policy but new SDK issuance is fail-closed',async()=>{
 await grantFixture(async g=>{const p=await g.prepare(g.issue());await g.approve(p);assert.equal((await g.policies()).grants[0].policy_current,true);});
 const f=unit({sdkV2Enabled:true,sdkProfile});try{await assert.rejects(f.issue(),/independent_owner_confirmation_required/);}finally{f.dispose();}
});
test('separate owner key signs exact digest; agent/Core signing key cannot approve itself',async()=>ownerFixture(async({f,challenge,decision})=>{
 const q=await challenge();await assert.rejects(f.issue({owner_assertion:decision(q,{},f.keys.privateKey)}),/bad_signature/);const c=await f.issue({owner_assertion:decision(q)});assert.equal(c.payload.execution_profile.mode,'pinned_sdk_scripted');assert.ok(c.payload.expires_at<=q.expires_at);assert.equal(f.core.status(c.payload.capability_id).state,'ISSUED');
}));
for(const [name,mutate]of [ ['digest',q=>q.intent_sha256='0'.repeat(64)],['expiry',q=>q.expires_at+=1],['nonce',q=>q.nonce=uid()],['deny',q=>q.decision='deny'],['future assertion',q=>q.issued_at=Date.now()+10000] ])test('owner gate refuses '+name,async()=>ownerFixture(async({f,challenge,decision})=>{const q=await challenge(),copy=structuredClone(q);mutate(copy);const change=Object.fromEntries(Object.entries(copy).filter(([k,v])=>v!==q[k]));await assert.rejects(f.issue({owner_assertion:decision(q,change)}));assert.equal(f.core.store.all().length,0);}));
test('approval replay after verifier restart, expiry and explicit revocation are denied',async()=>ownerFixture(async({root,key,gate,f,challenge,decision})=>{
 const q=await challenge(),envelope=decision(q),c=await f.issue({owner_assertion:envelope}),again=new OwnerConfirmation(join(root,'owner.db'),key.publicKey);
 try{assert.throws(()=>again.consume(envelope,JSON.parse(gate.db.prepare('SELECT intent FROM decisions WHERE nonce=?').get(q.nonce).intent),uid()),/binding_or_expiry/);}finally{again.close();}
 gate.revoke(q.nonce);await assert.rejects(f.core.operation('claim',{capability_id:c.payload.capability_id,run_id:uid(),capability_hash:sha(c)},PEER),/independent_owner_confirmation_required/);
}));
test('owner timeout and stale policy cannot consume a challenge for new authority',async()=>ownerFixture(async({f,gate,challenge,decision})=>{const q=await challenge();f.current={...f.current,revision:f.current.revision+1};await assert.rejects(f.issue({owner_assertion:decision(q)}),/binding_or_expiry/);const next=await challenge();gate.clock=()=>next.expires_at;await assert.rejects(f.issue({owner_assertion:decision(next)}),/binding_or_expiry/);}));
test('SDK requires a separately configured witness and rejects owner key shared with Core',async()=>ownerFixture(async({f,gate})=>{f.cfg.authority.continuityProtected=false;await assert.rejects(f.issue(),/independent_continuity_witness_required/);f.cfg.authority.continuityProtected=true;gate.publicKey=f.keys.publicKey;await assert.rejects(f.issue(),/owner_key_must_be_independent/);}));
test('changing the independently configured owner public key invalidates old consumed approvals',async()=>ownerFixture(async({f,gate,challenge,decision})=>{const q=await challenge(),c=await f.issue({owner_assertion:decision(q)});gate.publicKey=pair().publicKey;await assert.rejects(f.core.current(c.payload),/independent_owner_confirmation_required/);}));
function witnessServer(pin){const key=pair(),spent=new Set();let drop=false;const request=async q=>{let accepted=JSON.stringify(q.pin)===JSON.stringify({project_id:pin.project_id,actor_id:pin.actor_id,store_id:pin.store_id,generation:pin.generation,epoch:pin.epoch});if(q.operation==='consume_execution'&&accepted){accepted=!spent.has(q.binding.identity);if(accepted)spent.add(q.binding.identity);if(drop){drop=false;throw Error('synthetic_lost_ack');}}return signed({format:'gptmax.witness-response.v1',request_sha256:sha(q),nonce:q.nonce,accepted,observed_at:Date.now()},key.privateKey,WITNESS_DOMAIN);};return {key,spent,request,dropNext:()=>drop=true};}
test('externally retained consume survives loss of acknowledgement and rollback of all local host ledgers',async()=>{
 await recoveryFixture(async r=>{
  const pin=r.anchor.get(),server=witnessServer(pin),witness=new ContinuityWitness({publicKey:server.key.publicKey,request:server.request});r.anchor.witness=witness;
  const c=await r.issue(),run=uid(),lease=await r.f.core.operation('claim',{capability_id:c.payload.capability_id,run_id:run,capability_hash:sha(c)},PEER);server.dropNext();
  await assert.rejects(r.f.core.operation('start',{capability_id:c.payload.capability_id,run_id:run,lease_id:lease.lease_id},PEER),/lost_ack/);assert.equal(server.spent.size,1);assert.equal(r.anchor.db.prepare('SELECT count(*) AS n FROM spent').get().n,0);
  // Simulated privileged rollback: fresh unspent local anchor/hosts with the original identity/generation.
  const rolled=new RecoveryAnchor(join(r.root,'rolled-anchor.sqlite'),actor,pid,{syntheticFixture:true,witness});rolled.put(pin);
  const authority=recoveryPolicyAuthority(r.g.db,actor,pid,r.g.env,rolled),core=new Core({...r.f.cfg,path:join(r.root,'rolled-core.sqlite'),authority});let calls=0;
  const broker=new Broker({path:join(r.root,'rolled-broker.sqlite'),enabled:true,project:pid,peer:PEER,capabilityKey:r.f.keys.publicKey,resultKey:r.f.result.privateKey,coreClient:(p,a)=>core.operation(p.slice(1),a,PEER),tool:async()=>{calls++;throw Error('must_not_run');}});
  try{const again=await core.issue({project_id:pid,policy_id:r.proposal.grant_id,idempotency_key:'p0_rollback_after_unknown_start'});assert.equal((await broker.submit({capability:again,run_id:uid(),idempotency_key:'p0_rolled_submit_once'})).state,'DENIED');assert.equal(calls,0);assert.equal(server.spent.size,1);}finally{broker.close();core.close();rolled.close();}
 });
});
test('witness rejects old generation and unavailable service, not a local fallback',async()=>{
 await recoveryFixture(async r=>{const pin=r.anchor.get(),s=witnessServer({...pin,generation:pin.generation+1});r.anchor.witness=new ContinuityWitness({publicKey:s.key.publicKey,request:s.request});await assert.rejects(r.anchor.assert(r.g.db),/binding_or_stale/);r.anchor.witness=new ContinuityWitness({publicKey:s.key.publicKey,request:async()=>new Promise(()=>{}),timeoutMs:10});await assert.rejects(r.anchor.assert(r.g.db),/witness_unavailable/);});
});
test('fresh nonce blocks replay of a previously signed witness response',async()=>{const pin={project_id:pid,actor_id:actor,store_id:uid(),generation:1,epoch:uid()},s=witnessServer(pin);let saved;const w=new ContinuityWitness({publicKey:s.key.publicKey,request:async q=>saved??=await s.request(q)});await w.assertPin(pin);await assert.rejects(w.assertPin(pin),/binding_or_stale/);});
test('audit candidate migration blocks DB-writer UPDATE/DELETE; external pin catches DDL-admin forgery',async()=>{
 await grantFixture(async g=>{
  const sql=await readFile(new URL('../drizzle/0004_security_audit.sql',import.meta.url),'utf8');await g.db.batch(sql.split('--> statement-breakpoint').filter(x=>x.trim()).map(x=>g.db.prepare(x)));
  const row=await g.db.prepare('SELECT * FROM gpt_p2_audit WHERE project_id=? LIMIT 1').bind(pid).first();
  await assert.rejects(g.db.prepare("UPDATE gpt_p2_audit SET outcome='forged' WHERE request_id=?").bind(row.request_id).run(),/immutable_audit/);await assert.rejects(g.db.prepare('DELETE FROM gpt_p2_audit WHERE request_id=?').bind(row.request_id).run(),/immutable_audit/);
  await assert.rejects(g.db.prepare('INSERT OR REPLACE INTO gpt_p2_audit VALUES(?,?,?,?,?,?)').bind(row.request_id,row.actor_id,row.project_id,'synthetic_replace',row.outcome,row.created_at).run(),/immutable_audit/);
  const key=pair(),payload=await prepareAuditCheckpoint(g.db,actor,pid,{keyId:'owner-offline-1',generation:1}),checkpoint=signed(payload,key.privateKey,AUDIT_DOMAIN),trust={publicKey:key.publicKey,expectedSha256:sha(checkpoint),keyId:'owner-offline-1',generation:1};assert.equal((await verifyAuditCheckpoint(g.db,actor,pid,checkpoint,trust)).status,'PASS_EXTERNALLY_PINNED_AUDIT_PREFIX');
  await g.db.prepare('DROP TRIGGER gpt_audit_no_update').run();await g.db.prepare("UPDATE gpt_p2_audit SET outcome='forged' WHERE request_id=?").bind(row.request_id).run();await assert.rejects(verifyAuditCheckpoint(g.db,actor,pid,checkpoint,trust),/checkpoint_mismatch/);
  await g.db.prepare('DROP TRIGGER gpt_audit_no_delete').run();await g.db.prepare('DELETE FROM gpt_p2_audit WHERE request_id=?').bind(row.request_id).run();await assert.rejects(verifyAuditCheckpoint(g.db,actor,pid,checkpoint,trust),/checkpoint_mismatch/);
 });
});
test('audit checkpoint rollback, wrong key/generation and expired checkpoint fail closed',async()=>grantFixture(async g=>{const key=pair(),p=await prepareAuditCheckpoint(g.db,actor,pid,{keyId:'independent',generation:2}),e=signed(p,key.privateKey,AUDIT_DOMAIN),trust={publicKey:key.publicKey,expectedSha256:sha(e),keyId:'independent',generation:2};for(const x of [{expectedSha256:'0'.repeat(64)},{publicKey:pair().publicKey},{generation:3},{clock:()=>p.created_at+60001}])await assert.rejects(verifyAuditCheckpoint(g.db,actor,pid,e,{...trust,...x}));}));
const syntheticTokens={AWS:'AKIA'+'X'.repeat(16),temporaryAWS:'ASIA'+'Z'.repeat(16),Slack:'xoxb-'+('0'.repeat(12)+'-').repeat(2)+'A'.repeat(24),Google:'AIza'+'X'.repeat(35),JWT:'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJzeW50aGV0aWMifQ.'+'A'.repeat(30),PEM:'-----BEGIN PRIVATE KEY----- synthetic -----END PRIVATE KEY-----',generic:'api_key='+'A'.repeat(25)};
for(const name of Object.keys(syntheticTokens))test('credential guard blocks synthetic '+name+' in raw/encoded/split representations',()=>{const token=syntheticTokens[name];for(const s of [token,Buffer.from(token).toString('base64'),encodeURIComponent(token),token.slice(0,5)+'\u200b \n'+token.slice(5)])assert.equal(secretLike(s),true,name);});
test('public source pins, signatures, innocuous prose and public PEM remain admissible',()=>{assert.equal(secretLike({source_hash:'a'.repeat(64),body:'Documentation: secrets require rotation.',signature:Buffer.alloc(64,3).toString('base64url'),public_key:pair().publicKey.export({type:'spki',format:'pem'})}),false);});
test('guard rejects synthetic credential BEFORE immutable proposal insertion and source admission',async()=>grantFixture(async g=>{const before=(await g.db.prepare('SELECT count(*) AS n FROM gpt_p31_proposals').first()).n;await assert.rejects(writeTool(g.db,actor,{phase:'prepare',project_id:pid,base_revision:12,title:'Synthetic',body:syntheticTokens.AWS,source_ids:[],idempotency_key:'p0_secret_guard_request'},g.uid(),g.snapshot,g.env),/invalid_or_secret/);assert.equal((await g.db.prepare('SELECT count(*) AS n FROM gpt_p31_proposals').first()).n,before);assert.throws(()=>sourceInput({title:'Synthetic',url:'https://fixture.invalid/public',content:syntheticTokens.Slack,version:'v1',captured_at:'2026-10-28T00:00:00Z'},new Set(['https://fixture.invalid/public'])),/secret_like/);}));
test('legacy synthetic credential in immutable proposal blocks history, backup and restore export paths',async()=>recoveryFixture(async r=>{
 const record=JSON.stringify({title:'Synthetic legacy record',body:syntheticTokens.AWS,source_ids:[],source_pins:[],valid_until:null,created_at:new Date().toISOString()});
 await r.g.db.prepare('INSERT INTO gpt_p31_proposals VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(uid(),actor,pid,uid(),13,0,record,sha(record),sha('synthetic'),uid(),new Date().toISOString(),new Date(Date.now()+60000).toISOString(),null).run();
 await assert.rejects(exportHistory(r.g.db,actor,pid),/history_secret_export_blocked/);await assert.rejects(r.backup(),/history_secret_export_blocked/);await assert.rejects(restoreHistory(r.g.db,{payload:{credential:syntheticTokens.AWS}},'0'.repeat(64)),/history_secret_restore_blocked/);
}));
test('commit failures distinguish permanent denial and unknown outcome without leaking DB text',()=>{assert.deepEqual(commitFailure(Error('source_revision_changed')),{code:'source_revision_changed',status:409,retry_policy:'new_proposal_and_owner_approval'});assert.equal(commitFailure(Error('commit_approval_or_stale_revision')).status,409);const x=commitFailure(Error('synthetic confidential DB transport error'));assert.equal(x.status,503);assert.equal(x.retry_policy,'status_readback_only_no_automatic_write_retry');assert.ok(!JSON.stringify(x).includes('confidential'));});
test('legacy source read remains available for public bytes and refuses recognized stored credentials',async()=>grantFixture(async g=>{
 const sql=await readFile(new URL('../drizzle/0002_source_import.sql',import.meta.url),'utf8');await g.db.batch(sql.split('--> statement-breakpoint').filter(x=>x.trim()).map(x=>g.db.prepare(x)));
 for(const body of ['Synthetic public source',syntheticTokens.AWS]){const id=uid(),record=JSON.stringify({content:body});await g.db.prepare('INSERT INTO gpt_p31_source_revisions VALUES(?,?,?,?,?)').bind(pid,id,1,record,sha(record)).run();const read=()=>sourceTool(g.db,actor,'source_read',{project_id:pid,source_id:id,source_revision:1,project_revision:12},g.uid(),g.env);if(body===syntheticTokens.AWS)await assert.rejects(read(),/stored_secret_access_blocked/);else assert.equal((await read()).source.content,body);}
}));
test('actual Worker commit path labels unknown DB outcome as status-only reconciliation',async()=>grantFixture(async g=>{
 const p=await writeTool(g.db,actor,{phase:'prepare',project_id:pid,base_revision:12,title:'Synthetic safe',body:'Public synthetic text',source_ids:[],idempotency_key:'p0_commit_error_prepare'},g.uid(),g.snapshot,g.env),v=await g.view({...p,approval_url:p.approval_url.replace('&save=1','')});assert.equal((await g.confirm(v)).status,200);
 const db={prepare(sql){const st=g.db.prepare(sql);return new Proxy(st,{get(target,key){if(key==='bind')return (...a)=>{const bound=st.bind(...a);if(sql.startsWith('INSERT INTO gpt_p31_changes'))return {run:async()=>{throw Error('synthetic_transport_unknown');}};return bound;};const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;}});}};
 await assert.rejects(writeTool(db,actor,{phase:'commit',project_id:pid,proposal_id:p.proposal_id,idempotency_key:'p0_commit_unknown_outcome'},g.uid(),g.snapshot,g.env),e=>e.message==='commit_outcome_unknown'&&e.status===503&&e.retry_policy==='status_readback_only_no_automatic_write_retry');
}));
test('signed prompt-injection tool escalation never enters Broker executor',async()=>{const f=unit();let calls=0;const b=new Broker({path:join(f.root,'injection.sqlite'),enabled:true,project:pid,peer:PEER,capabilityKey:f.keys.publicKey,resultKey:f.result.privateKey,coreClient:(p,a)=>f.core.operation(p.slice(1),a,PEER),tool:async()=>{calls++;}});try{const c=await f.issue();for(const operation of ['shell','http_post','memory_save','approve_self']){const p=structuredClone(c.payload);p.scope.allowed_operations=[operation];assert.throws(()=>b.accept({capability:signed(p,f.keys.privateKey,CAP_DOMAIN),run_id:uid(),idempotency_key:'synthetic_injection_request'}));}assert.equal(calls,0);}finally{b.close();f.dispose();}});
