// Author-written synthetic proof/regression only; no actual owner or external audit signer.
import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {wireFixture,submit} from './protected-broker/authorization-fixture.mjs';
import {grantFixture,actor,pid} from './fixtures/execution-grant-fixture.mjs';
import {authorizationEvidence} from '../experimental/protected-execution/routes.mjs';
import {prepareExecutionAuditProof} from '../experimental/protected-execution/execution-audit.mjs';
import {verifyExecutionAuditEvidence} from '../experimental/protected-execution/verify-execution-audit.mjs';
import {verifyAuditCheckpoint,AUDIT_DOMAIN} from '../experimental/protected-execution/audit-integrity.mjs';
import {signed,sha,uid} from '../experimental/protected-execution/contract.mjs';
const pair=()=>generateKeyPairSync('ed25519'),pem=k=>k.export({type:'spki',format:'pem'}),zero='0'.repeat(64);
let base,trust,signer,dbVerified;
async function guards(db){const sql=await readFile(new URL('../drizzle/0004_security_audit.sql',import.meta.url),'utf8');await db.batch(sql.split('--> statement-breakpoint').filter(s=>s.trim()).map(s=>db.prepare(s)));}
const config=()=>({request_id:uid(),key_id:'synthetic-audit-root',generation:2,previous_checkpoint_sha256:zero,created_at:Date.now()});
function seal(auth,prepared,key=signer){return {format:'gptmax.synthetic-execution-audit-evidence.v1',authorization:auth,audit:{...prepared,checkpoint:signed(prepared.checkpoint,key.privateKey,AUDIT_DOMAIN)},production:false,external_audit_service_attested:false};}
before(async()=>wireFixture(async({r,core,broker,transport,call,args,trust:authTrust})=>{
 assert.equal((await submit(call,args)).state,'FINISHED');assert.equal(transport.spawned,1);await guards(r.g.db);
 const auth=authorizationEvidence(core,broker,args.capability.payload.capability_id),cfg=config(),prepared=await prepareExecutionAuditProof(r.g.db,auth,authTrust,cfg);signer=pair();base=seal(auth,prepared);
 trust={authorization:authTrust,audit:{public_pem:pem(signer.publicKey),key_id:cfg.key_id,generation:cfg.generation,expected_checkpoint_sha256:sha(base.audit.checkpoint),previous_checkpoint_sha256:zero,as_of:Date.now(),max_age_ms:60000}};
 const observed=await verifyAuditCheckpoint(r.g.db,actor,pid,base.audit.checkpoint,{publicKey:signer.publicKey,expectedSha256:trust.audit.expected_checkpoint_sha256,keyId:cfg.key_id,generation:cfg.generation});dbVerified={...observed,scope:'ACTUAL_LOCAL_SYNTHETIC_D1_PREFIX_ONLY',production:false};
 const verified=verifyExecutionAuditEvidence(base,trust);assert.equal(verified.SDK_execution_reported,false);
 // A privileged DB writer can remove DML guards. External pin catches current-prefix damage.
 await r.g.db.prepare('DROP TRIGGER gpt_audit_no_update').run();await r.g.db.prepare("UPDATE gpt_p2_audit SET outcome='synthetic_tamper' WHERE request_id=?").bind(prepared.marker.request_id).run();
 await assert.rejects(verifyAuditCheckpoint(r.g.db,actor,pid,base.audit.checkpoint,{publicKey:signer.publicKey,expectedSha256:trust.audit.expected_checkpoint_sha256,keyId:cfg.key_id,generation:cfg.generation}),/checkpoint_mismatch/);
 assert.equal(verifyExecutionAuditEvidence(base,trust).audit_freshness_currently_verified,false);
 if(process.env.EXECUTION_AUDIT_EVIDENCE_DIR){const dir=process.env.EXECUTION_AUDIT_EVIDENCE_DIR;await mkdir(dir,{recursive:true});for(const[name,value]of Object.entries({'execution-audit.json':base,'public-trust.json':trust,'verification.json':verified,'local-db-observation.json':dbVerified}))await writeFile(join(dir,name),JSON.stringify(value,null,2)+'\n');}
}));
test('signed audit prefix proves the receipt marker without exporting historical audit rows',()=>{const v=verifyExecutionAuditEvidence(base,trust);assert.equal(v.status,'PASS_SYNTHETIC_RECEIPT_AUDIT_CHAIN');assert.equal(v.audit_checkpoint_verified,true);assert.equal(v.historical_rows_independently_recomputed,false);assert.equal(v.audit_freshness_currently_verified,false);assert.equal(v.external_audit_service_attested,false);assert.equal(v.admin_immutable,false);assert.equal(v.SDK_execution_reported,false);assert.equal(v.real_owner_attested,false);assert.equal(dbVerified.status,'PASS_EXTERNALLY_PINNED_AUDIT_PREFIX');assert.equal('rows' in base.audit,false);});
for(const[name,change]of [
 ['checkpoint signature',e=>e.audit.checkpoint.signature='A'.repeat(86)],
 ['receipt marker digest',e=>e.audit.marker.event='synthetic.execution.receipt.'+zero],
 ['marker actor',e=>e.audit.marker.actor_id='other-synthetic-actor'],
 ['marker project',e=>e.audit.marker.project_id='f'.repeat(32)],
 ['marker request',e=>e.audit.marker.request_id=uid()],
 ['marker outcome',e=>e.audit.marker.outcome='ok'],
 ['prefix predecessor',e=>e.audit.prefix_head=zero],
 ['checkpoint generation',e=>e.audit.checkpoint.payload.generation++],
 ['checkpoint chain predecessor',e=>e.audit.checkpoint.payload.previous_checkpoint_sha256='f'.repeat(64)],
 ['checkpoint count',e=>e.audit.checkpoint.payload.count=0],
 ['checkpoint timestamp',e=>e.audit.checkpoint.payload.created_at++],
 ['Core receipt signature',e=>e.authorization.wire.receipt.signature='A'.repeat(86)],
 ['owner proof',e=>e.authorization.authorization.owner.decision.signature='A'.repeat(86)],
 ['production relabel',e=>e.production=true],
 ['external service relabel',e=>e.external_audit_service_attested=true],
 ['extra exported history',e=>e.audit.rows=[{private_memory:'synthetic-inert'}]]
])test('public execution-audit proof rejects '+name,()=>{const e=structuredClone(base);change(e);assert.throws(()=>verifyExecutionAuditEvidence(e,trust));});
test('independent audit root, checkpoint digest, generation and previous checkpoint are mandatory',()=>{
 for(const change of [{public_pem:pem(pair().publicKey)},{public_pem:trust.authorization.core_public_pem},{public_pem:signer.privateKey.export({type:'pkcs8',format:'pem'})},{key_id:'unreviewed'},{generation:3},{expected_checkpoint_sha256:zero},{previous_checkpoint_sha256:'f'.repeat(64)}])assert.throws(()=>verifyExecutionAuditEvidence(base,{...trust,audit:{...trust.audit,...change}}));
 for(const name of ['broker','owner','witness'])assert.throws(()=>verifyExecutionAuditEvidence(base,{...trust,audit:{...trust.audit,public_pem:trust.authorization[name+'_public_pem']}}));
});
test('stale, future-dated and unbounded freshness policies are rejected',()=>{
 for(const change of [{as_of:base.audit.checkpoint.payload.created_at+60001},{as_of:base.audit.checkpoint.payload.created_at-1},{max_age_ms:Infinity},{max_age_ms:60001},{max_age_ms:-1},{as_of:NaN}])assert.throws(()=>verifyExecutionAuditEvidence(base,{...trust,audit:{...trust.audit,...change}}));
});
test('even a valid signer cannot detach the marker from receipt or extend claimed time',()=>{
 for(const mutate of [e=>e.audit.marker.event='synthetic.execution.receipt.'+zero,e=>e.audit.checkpoint.payload.created_at=e.authorization.authorization.owner_start.authorized_at-1,e=>e.audit.checkpoint.payload.actor_id='other-synthetic-actor',e=>{e.audit.checkpoint.payload.count=1;e.audit.prefix_head='f'.repeat(64);}]){
  const e=structuredClone(base);mutate(e);e.audit.checkpoint=signed(e.audit.checkpoint.payload,signer.privateKey,AUDIT_DOMAIN);const t=structuredClone(trust);t.audit.expected_checkpoint_sha256=sha(e.audit.checkpoint);assert.throws(()=>verifyExecutionAuditEvidence(e,t));
 }
});
test('invalid authorization is rejected before any D1 audit write',async()=>grantFixture(async g=>{const before=(await g.db.prepare('SELECT COUNT(*) AS n FROM gpt_p2_audit').first()).n,e=structuredClone(base.authorization);e.wire.receipt.signature='A'.repeat(86);await assert.rejects(prepareExecutionAuditProof(g.db,e,trust.authorization,config()));assert.equal((await g.db.prepare('SELECT COUNT(*) AS n FROM gpt_p2_audit').first()).n,before);}));
test('unknown audit write acknowledgement is propagated without retrying insert or execution',async()=>grantFixture(async g=>{
 await guards(g.db);const cfg=config();let attempts=0;const db={prepare(sql){const stmt=g.db.prepare(sql);return {bind(...args){const q=stmt.bind(...args);return {async run(){attempts++;await q.run();throw Error('synthetic_audit_ack_lost');}};}};}};
 await assert.rejects(prepareExecutionAuditProof(db,base.authorization,trust.authorization,cfg),/audit_ack_lost/);assert.equal(attempts,1);assert.equal((await g.db.prepare('SELECT count(*) AS n FROM gpt_p2_audit WHERE request_id=?').bind(cfg.request_id).first()).n,1);
 await assert.rejects(prepareExecutionAuditProof(g.db,base.authorization,trust.authorization,cfg),/immutable_audit/);
}));
test('a concurrently appended tail fails proof preparation instead of claiming the marker is last',async()=>grantFixture(async g=>{
 const cfg=config();let injected=false;const db={prepare(sql){const stmt=g.db.prepare(sql);return {bind(...args){const q=stmt.bind(...args);return {run:()=>q.run(),async all(){if(!injected){injected=true;await g.db.prepare('INSERT INTO gpt_p2_audit VALUES(?,?,?,?,?,?)').bind(uid(),actor,pid,'synthetic_concurrent_tail','ok',new Date(cfg.created_at+1).toISOString()).run();}return q.all();}};}};}};
 await assert.rejects(prepareExecutionAuditProof(db,base.authorization,trust.authorization,cfg),/marker_not_last/);
}));

test('a valid audit checkpoint for one receipt cannot be attached to a second authentic run',async()=>wireFixture(async({core,broker,transport,call,args,trust:otherTrust})=>{
 assert.equal((await submit(call,args)).state,'FINISHED');assert.equal(transport.spawned,1);const e=structuredClone(base);e.authorization=authorizationEvidence(core,broker,args.capability.payload.capability_id);assert.throws(()=>verifyExecutionAuditEvidence(e,{...trust,authorization:otherTrust}),/receipt_binding/);
}));
