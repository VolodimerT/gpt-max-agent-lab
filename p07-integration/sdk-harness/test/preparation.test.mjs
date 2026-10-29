// ALL GitHub objects in this test are labelled fixtures, not actual workflow evidence.
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm,writeFile,cp,symlink,unlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {smoke,parseOptions} from '../smoke.mjs';
import {emitRecord} from '../emit-evidence.mjs';
import {verifyPackage,ROOT} from '../verify-package.mjs';
import {verifyProof,verifyJobEnvelope,verifySdkBrokerJob,CORE,REPO,WORKFLOW,MARKER,canonical,sha} from '../verify-job.mjs';
let dir,proof,roots,base,review,pins;
const blob=s=>createHash('sha1').update(Buffer.from('blob '+Buffer.byteLength(s)+'\0')).update(s).digest('hex');
function record(e,p=proof){const bytes=Buffer.from(JSON.stringify(p,null,2)+'\n'),r={format:'gptmax.p0-sdk-broker-job-record.v1',github:{repository:REPO,run_id:101,run_attempt:1,sha:'a'.repeat(40),ref:'refs/heads/main',job:'sdk-broker-p0'},core_candidate:CORE,package_manifest_sha256:review.package_manifest_sha256,public_roots_sha256:review.public_roots_sha256,proof_sha256:sha(bytes),proof_base64:bytes.toString('base64')};const text='2026-10-27T00:00:00.000Z '+MARKER+Buffer.from(canonical(r)).toString('base64')+'\n';e.log={job_id:202,encoding:'base64_utf8_decoded_job_log',sha256:sha(text),base64:Buffer.from(text).toString('base64')};}
before(async()=>{
 dir=await mkdtemp(join(tmpdir(),'gptmax-broker-harness-fixture-'));({proof,roots}=await smoke({mode:'contract_fixture',output:dir,transportEnabled:true,brokerEnabled:true,sdkEnabled:false}));
 // Public proof only. This optional path persists no keys, D1 data, credentials or fake run metadata.
 if(process.env.P0_SDK_HARNESS_EVIDENCE_DIR){const {mkdir}=await import('node:fs/promises');await mkdir(process.env.P0_SDK_HARNESS_EVIDENCE_DIR,{recursive:true});for(const[n,v]of Object.entries({'p0-sdk-broker-fixture.json':proof,'fixture-public-roots.json':roots,'verification.json':verifyProof(proof,roots)}))await writeFile(join(process.env.P0_SDK_HARNESS_EVIDENCE_DIR,n),JSON.stringify(v,null,2)+'\n');}
 const manifest=await readFile(join(ROOT,'source-pins.json'),'utf8'),workflow='// FIXTURE ONLY: no registered workflow or GitHub evidence\n';pins=JSON.parse(manifest);
 review={registered_commit:'a'.repeat(40),registered_tree:'b'.repeat(40),workflow_sha256:sha(workflow),package_manifest_sha256:sha(manifest),public_roots_sha256:sha(JSON.stringify(roots,null,2)+'\n')};
 const now=Date.now(),job={id:202,run_id:101,name:'sdk-broker-p0',status:'completed',conclusion:'success',labels:['ubuntu-24.04'],started_at:new Date(proof.execution_audit.authorization.wire.capability.payload.issued_at-1000).toISOString(),completed_at:new Date(now+1000).toISOString(),steps:[{name:'Run one reviewed P0 synthetic SDK Broker cycle',conclusion:'success'}]};
 base={format:'gptmax.p0-sdk-broker-job-readback.v1',run:{id:101,repository:{full_name:REPO,private:true},actor:{login:'VolodimerT'},triggering_actor:{login:'VolodimerT'},head_sha:review.registered_commit,head_branch:'main',path:WORKFLOW,event:'workflow_dispatch',run_number:1,run_attempt:1,status:'completed',conclusion:'success'},jobs:{total_count:1,jobs:[job]},commit:{sha:review.registered_commit,tree:{sha:review.registered_tree}},runs:{total_count:5,workflow_runs:[101,40419365384,40457743047,40460257583,40558397092].map(id=>({id,conclusion:'success'}))},files:{commit:review.registered_commit,manifest,workflow},tree:{sha:review.registered_tree,truncated:false,tree:[...Object.entries(pins.files).map(([p,pin])=>({path:'p07-integration/sdk-harness/'+p,mode:'100644',type:'blob',sha:pin.git_blob})),{path:'p07-integration/sdk-harness/source-pins.json',mode:'100644',type:'blob',sha:blob(manifest)},{path:WORKFLOW,mode:'100644',type:'blob',sha:blob(workflow)}]}};record(base);
});
after(async()=>{if(dir)await rm(dir,{recursive:true,force:true});});
test('new packaged stdlib fixture has real synthetic D1/mTLS signed receipt, one child and unchanged task',()=>{assert.equal(verifyProof(proof,roots).SDK_execution_reported,false);assert.equal(proof.observations.authority_results,1);});
test('package verifies exact source bytes and Git blob pins',async()=>assert.equal((await verifyPackage()).core_candidate,CORE));
test('CLI has no default SDK execution or implicit fifth-job consent',()=>{assert.throws(()=>parseOptions([]));assert.throws(()=>parseOptions(['--sdk-root','x','--python','y','--output','z']));assert.equal(parseOptions(['--contract-fixture','out']).sdkEnabled,false);});
test('programmatic transport and Broker gates default off',async()=>{await assert.rejects(smoke(),/transport_default_off/);await assert.rejects(smoke({transportEnabled:true}),/broker_default_off/);});
test('SDK gate fails before interpreter/source/authority access',async()=>{await assert.rejects(smoke({mode:'pinned_sdk_scripted',transportEnabled:true,brokerEnabled:true,python:'/does-not-exist'}),/harness_unknown_option|sdk_p0_security_hold/);});
test('emitter refuses real fixture proof instead of claiming SDK',async()=>{await assert.rejects(emitRecord(Buffer.from(JSON.stringify(proof,null,2)+'\n'),roots),/fixture_not_sdk/);});
test('fixture metadata envelope passes correlation only; final SDK verifier refuses it',()=>{const v=verifyJobEnvelope(base,review,roots);assert.equal(v.status,'PASS_JOB_RECORD_BINDINGS_ONLY');assert.equal(v.SDK_execution_reported,false);assert.throws(()=>verifySdkBrokerJob(base,review,roots),/fixture_not_sdk/);});
for(const [name,mutate]of [
 ['wrong commit',e=>e.run.head_sha='f'.repeat(40)],
 ['rerun attempt',e=>e.run.run_attempt=2],
 ['non-owner actor',e=>e.run.actor.login='fixture-intruder'],
 ['public repository',e=>e.run.repository.private=false],
 ['second job',e=>e.jobs.total_count=2],
 ['job id substitution',e=>e.jobs.jobs[0].id=303],
 ['over ten minutes',e=>e.jobs.jobs[0].completed_at=new Date(Date.parse(e.jobs.jobs[0].started_at)+600001).toISOString()],
 ['unexpected run history',e=>e.runs.workflow_runs[1].id=999],
 ['changed manifest',e=>e.files.manifest+=' '],
 ['changed workflow',e=>e.files.workflow+=' '],
 ['changed Git source blob',e=>e.tree.tree[0].sha='f'.repeat(40)],
 ['extra runtime import',e=>e.tree.tree.push({path:'p07-integration/sdk-harness/runtime/worker/extra.mjs',mode:'100644',type:'blob',sha:'f'.repeat(40)})],
 ['truncated tree',e=>e.tree.truncated=true],
 ['log byte tamper',e=>e.log.base64=Buffer.from('tampered').toString('base64')],
 ['duplicate evidence marker',e=>{const b=Buffer.from(e.log.base64,'base64'),bytes=Buffer.concat([b,b]);e.log.base64=bytes.toString('base64');e.log.sha256=sha(bytes);}],
 ['receipt signature substitution',e=>{const p=structuredClone(proof);p.execution_audit.authorization.wire.receipt.signature='A'.repeat(86);record(e,p);}],
 ['SDK relabel of signed fixture',e=>{const p=structuredClone(proof);p.mode='pinned_sdk_scripted';p.execution_audit.authorization.wire.SDK_executed=true;record(e,p);}],
 ['task transition claim',e=>{const p=structuredClone(proof);p.observations.synthetic_task_head_unchanged=false;record(e,p);}],
])test('independent readback rejects '+name,()=>{const e=structuredClone(base);mutate(e);assert.throws(()=>verifyJobEnvelope(e,review,roots));});
test('preparation plan is non-executable, SDK held and no workflow is registered',async()=>{
 const p=JSON.parse(await readFile(join(ROOT,'preparation-plan.json'),'utf8'));assert.equal(p.SDK_execution_authorized,false);assert.equal(p.workflow_registration_authorized,false);assert.equal(p.workflow_candidate_created,false);assert.equal(p.job_limit.standard_linux_minutes,10);assert.equal(p.job_limit.jobs,1);assert.equal(p.gate.required_included_minutes,10);assert.equal(p.gate.paid_overages_must_be_blocked,true);assert.equal('jobs' in p,false);assert.equal('on' in p,false);
});
test('all SDK CLI forms including historical owner-confirmed flag are rejected',()=>{
 for(const a of [['--sdk-root','x','--python','y','--output','z','--owner-confirmed-fifth-synthetic-job'],['--contract-fixture','out','--owner-confirmed-fifth-synthetic-job'],['--owner-confirmed-fifth-synthetic-job']])assert.throws(()=>parseOptions(a),/sdk_p0_security_hold/);
});
test('programmatic SDK mode and enabling flag cannot bypass the hold',async()=>{
 for(const o of [{mode:'pinned_sdk_scripted',sdkEnabled:true},{mode:'contract_fixture',sdkEnabled:true},{mode:'pinned_sdk_scripted',sdkEnabled:false}])await assert.rejects(smoke({...o,output:'/does-not-exist',transportEnabled:true,brokerEnabled:true}),/sdk_p0_security_hold/);
});
test('public roots must be supplied separately and keep synthetic provenance',()=>{
 assert.throws(()=>verifyProof(proof));for(const mutate of [r=>r.real_owner_attested=true,r=>r.external_services_attested=true,r=>r.origin='independent_owner_device',r=>r.trust.audit.expected_checkpoint_sha256='0'.repeat(64)]){const x=structuredClone(roots);mutate(x);assert.throws(()=>verifyProof(proof,x));}
});
test('current owner,witness,audit proofs are mandatory and tamper rejects',()=>{
 for(const change of [p=>delete p.execution_audit.authorization.authorization.owner,p=>p.execution_audit.authorization.authorization.owner.decision.signature='A'.repeat(86),p=>p.execution_audit.authorization.authorization.witness.response.signature='A'.repeat(86),p=>p.execution_audit.audit.checkpoint.signature='A'.repeat(86),p=>p.execution_audit.audit.marker.event+='changed',p=>p.observations.owner_starts=2,p=>p.observations.approval_not_sent_to_child=false,p=>p.execution_audit.external_audit_service_attested=true]){const x=structuredClone(proof);change(x);assert.throws(()=>verifyProof(x,roots));}
});
test('correlator rejects root substitution, omitted independent roots and old workflow identity',()=>{
 const other=structuredClone(roots);other.trust.audit.generation++;assert.throws(()=>verifyJobEnvelope(base,review,other));assert.throws(()=>verifyJobEnvelope(base,review));const e=structuredClone(base);e.run.path='.github/workflows/sdk-broker-v2.yml';assert.throws(()=>verifyJobEnvelope(e,review,roots));
});

test('package rejects modified pinned bytes, ignored imports and symlink aliases',async()=>{
 const root=await mkdtemp(join(tmpdir(),'gptmax-p0-package-negative-'));
 try{
  await cp(ROOT,root,{recursive:true,filter:p=>!p.endsWith('/node_modules')});const path=join(root,'runtime/experimental/protected-execution/core.mjs'),bytes=await readFile(path);await writeFile(path,Buffer.concat([bytes,Buffer.from('\n// synthetic_tamper')]));await assert.rejects(verifyPackage(root),/package_source_bytes/);await writeFile(path,bytes);
  const extra=join(root,'runtime/.ignored-extra.mjs');await writeFile(extra,'// synthetic ignored import');await assert.rejects(verifyPackage(root),/package_extra_runtime/);await unlink(extra);await unlink(path);await symlink(join(ROOT,'runtime/experimental/protected-execution/core.mjs'),path);await assert.rejects(verifyPackage(root),/package_symlink/);
 }finally{await rm(root,{recursive:true,force:true});}
});
