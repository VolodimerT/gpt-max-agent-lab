// Fixture-only successor to historical PR10 harness. SDK execution is unconditionally on HOLD.
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {generateKeyPairSync} from 'node:crypto';
import {verifyPackage} from './verify-package.mjs';
export function parseOptions(args){
 assert.ok(args.length===2&&args[0]==='--contract-fixture','sdk_p0_security_hold');
 return {mode:'contract_fixture',output:resolve(args[1]),transportEnabled:true,brokerEnabled:true,sdkEnabled:false};
}
export async function smoke(options={}){
 const {mode,output,transportEnabled=false,brokerEnabled=false,sdkEnabled=false}=options;
 assert.ok(Object.keys(options).every(k=>['mode','output','transportEnabled','brokerEnabled','sdkEnabled'].includes(k)),'harness_unknown_option');
 assert.equal(transportEnabled,true,'transport_default_off');assert.equal(brokerEnabled,true,'broker_default_off');
 assert.equal(mode,'contract_fixture','sdk_p0_security_hold');assert.equal(sdkEnabled,false,'sdk_p0_security_hold');assert.equal(typeof output,'string','harness_output_required');
 await verifyPackage();
 const [{wireFixture,submit},{authorizationEvidence},{prepareExecutionAuditProof},{verifyAuditCheckpoint,AUDIT_DOMAIN},{signed,sha,uid},{verifyProof}]=await Promise.all([
  import('./runtime/test/protected-broker/authorization-fixture.mjs'),import('./runtime/experimental/protected-execution/routes.mjs'),import('./runtime/experimental/protected-execution/execution-audit.mjs'),import('./runtime/experimental/protected-execution/audit-integrity.mjs'),import('./runtime/experimental/protected-execution/contract.mjs'),import('./verify-job.mjs')]);
 let proof,roots;
 await wireFixture(async({r,core,broker,transport,call,args,trust,decision,spent})=>{
  const db=r.g.db,task=()=>db.prepare('SELECT h.revision,r.content_hash,r.record FROM gpt_p31_memory_heads h JOIN gpt_p31_memory_revisions r ON r.project_id=h.project_id AND r.memory_id=h.memory_id AND r.revision=h.revision WHERE h.project_id=? AND h.memory_id=?').bind('1'.repeat(32),'3'.repeat(32)).first(),before=await task();
  assert.equal((await submit(call,args)).state,'FINISHED');assert.equal(transport.spawned,1);
  assert.equal((await call('/submit',args)).state,'FINISHED');assert.equal(transport.spawned,1);assert.deepEqual(await task(),before);
  assert.ok(!JSON.stringify(transport.requests[0]).includes(decision.signature));assert.ok(!JSON.stringify(transport.requests[0]).includes(decision.payload.nonce));
  const sql=await readFile(new URL('./runtime/drizzle/0004_security_audit.sql',import.meta.url),'utf8');await db.batch(sql.split('--> statement-breakpoint').filter(s=>s.trim()).map(s=>db.prepare(s)));
  const auth=authorizationEvidence(core,broker,args.capability.payload.capability_id),auditKey=generateKeyPairSync('ed25519'),config={request_id:uid(),key_id:'synthetic-offline-audit-root',generation:1,previous_checkpoint_sha256:'0'.repeat(64),created_at:Date.now()},prepared=await prepareExecutionAuditProof(db,auth,trust,config),checkpoint=signed(prepared.checkpoint,auditKey.privateKey,AUDIT_DOMAIN);
  const verificationTrust={authorization:trust,audit:{public_pem:auditKey.publicKey.export({type:'spki',format:'pem'}),key_id:config.key_id,generation:config.generation,expected_checkpoint_sha256:sha(checkpoint),previous_checkpoint_sha256:config.previous_checkpoint_sha256,as_of:Date.now(),max_age_ms:60000}};
  await verifyAuditCheckpoint(db,auth.wire.capability.payload.actor_id,auth.wire.capability.payload.project_id,checkpoint,{publicKey:auditKey.publicKey,keyId:config.key_id,generation:config.generation,expectedSha256:sha(checkpoint)});
  const fences=await db.prepare('SELECT count(*) AS n FROM gpt_synthetic_execution_fences').first(),results=await db.prepare('SELECT count(*) AS n FROM gpt_synthetic_execution_results').first(),ownerStarts=core.ownerConfirmation.db.prepare('SELECT count(*) AS n FROM owner_starts').get();
  assert.equal(fences.n,1);assert.equal(results.n,1);assert.equal(ownerStarts.n,1);assert.equal(spent.size,1);assert.equal(r.anchor.db.prepare('SELECT count(*) AS n FROM spent').get().n,1);
  proof={format:'gptmax.p0-sdk-broker-preparation.v1',mode,execution_audit:{format:'gptmax.synthetic-execution-audit-evidence.v1',authorization:auth,audit:{...prepared,checkpoint},production:false,external_audit_service_attested:false},observations:{child_count:1,replay_child_count:1,authority_fences:1,authority_results:1,retained_anchor_spent:1,owner_starts:1,witness_consumed:1,synthetic_task_head_unchanged:true,local_db_prefix_recomputed:true,approval_not_sent_to_child:true},owner_approval:'synthetic_fixture_only',production:false,LLM_executed:false,SDK_execution_attested:false};
  roots={format:'gptmax.synthetic-harness-public-roots.v1',origin:'synthetic_host_generated_test_roots',trust:verificationTrust,real_owner_attested:false,external_services_attested:false};
  verifyProof(proof,roots);
 });
 await mkdir(output,{recursive:true});await writeFile(join(output,'p0-sdk-broker-fixture.json'),JSON.stringify(proof,null,2)+'\n');await writeFile(join(output,'fixture-public-roots.json'),JSON.stringify(roots,null,2)+'\n');return {proof,roots};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 try{const {proof,roots}=await smoke(parseOptions(process.argv.slice(2)));const {verifyProof}=await import('./verify-job.mjs');console.log(JSON.stringify(verifyProof(proof,roots)));}
 catch(e){console.error(JSON.stringify({status:'BLOCKED_OR_REJECTED',code:e.code||e.message}));process.exitCode=78;}
}
