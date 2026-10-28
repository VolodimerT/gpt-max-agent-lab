// ALL GitHub objects in this test are labelled fixtures, not actual workflow evidence.
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {smoke,parseOptions} from '../smoke.mjs';
import {emitRecord} from '../emit-evidence.mjs';
import {verifyPackage,ROOT} from '../verify-package.mjs';
import {verifyProof,verifyJobEnvelope,verifySdkBrokerJob,CORE,REPO,WORKFLOW,MARKER,canonical,sha} from '../verify-job.mjs';
let dir,proof,base,review,pins;
const blob=s=>createHash('sha1').update(Buffer.from('blob '+Buffer.byteLength(s)+'\0')).update(s).digest('hex');
function record(e,p=proof){const bytes=Buffer.from(JSON.stringify(p,null,2)+'\n'),r={format:'gptmax.sdk-broker-job-record.v1',github:{repository:REPO,run_id:101,run_attempt:1,sha:'a'.repeat(40),ref:'refs/heads/main',job:'sdk-broker-v2'},core_candidate:CORE,package_manifest_sha256:review.package_manifest_sha256,proof_sha256:sha(bytes),proof_base64:bytes.toString('base64')};const text='2026-10-27T00:00:00.000Z '+MARKER+Buffer.from(canonical(r)).toString('base64')+'\n';e.log={job_id:202,encoding:'base64_utf8_decoded_job_log',sha256:sha(text),base64:Buffer.from(text).toString('base64')};}
before(async()=>{
 dir=await mkdtemp(join(tmpdir(),'gptmax-broker-harness-fixture-'));proof=await smoke({mode:'contract_fixture',output:dir,transportEnabled:true,brokerEnabled:true,sdkEnabled:false});
 // Public proof only. This optional path persists no keys, D1 data, credentials or fake run metadata.
 if(process.env.SDK_BROKER_HARNESS_PROOF)await writeFile(process.env.SDK_BROKER_HARNESS_PROOF,JSON.stringify(proof,null,2)+'\n');
 const manifest=await readFile(join(ROOT,'source-pins.json'),'utf8'),workflow=await readFile(join(ROOT,'workflow.candidate.json'),'utf8');pins=JSON.parse(manifest);
 review={registered_commit:'a'.repeat(40),registered_tree:'b'.repeat(40),workflow_sha256:sha(workflow),package_manifest_sha256:sha(manifest)};
 const now=Date.now(),job={id:202,run_id:101,name:'sdk-broker-v2',status:'completed',conclusion:'success',labels:['ubuntu-24.04'],started_at:new Date(proof.wire.capability.payload.issued_at-1000).toISOString(),completed_at:new Date(now+1000).toISOString(),steps:[{name:'Run one synthetic SDK Broker cycle',conclusion:'success'}]};
 base={format:'gptmax.sdk-broker-job-readback.v1',run:{id:101,repository:{full_name:REPO,private:true},actor:{login:'VolodimerT'},triggering_actor:{login:'VolodimerT'},head_sha:review.registered_commit,head_branch:'main',path:WORKFLOW,event:'workflow_dispatch',run_number:1,run_attempt:1,status:'completed',conclusion:'success'},jobs:{total_count:1,jobs:[job]},commit:{sha:review.registered_commit,tree:{sha:review.registered_tree}},runs:{total_count:5,workflow_runs:[101,40419365384,40457743047,40460257583,40558397092].map(id=>({id,conclusion:'success'}))},files:{commit:review.registered_commit,manifest,workflow},tree:{sha:review.registered_tree,truncated:false,tree:[...Object.entries(pins.files).map(([p,pin])=>({path:'sdk-broker-smoke/'+p,mode:'100644',type:'blob',sha:pin.git_blob})),{path:'sdk-broker-smoke/source-pins.json',mode:'100644',type:'blob',sha:blob(manifest)},{path:WORKFLOW,mode:'100644',type:'blob',sha:blob(workflow)}]}};record(base);
});
after(async()=>{if(dir)await rm(dir,{recursive:true,force:true});});
test('new packaged stdlib fixture has real synthetic D1/mTLS signed receipt, one child and unchanged task',()=>{assert.equal(verifyProof(proof).SDK_execution_reported,false);assert.equal(proof.observations.authority_results,1);});
test('package verifies exact source bytes and Git blob pins',async()=>assert.equal((await verifyPackage()).core_candidate,CORE));
test('CLI has no default SDK execution or implicit fifth-job consent',()=>{assert.throws(()=>parseOptions([]));assert.throws(()=>parseOptions(['--sdk-root','x','--python','y','--output','z']));assert.equal(parseOptions(['--contract-fixture','out']).sdkEnabled,false);});
test('programmatic transport and Broker gates default off',async()=>{await assert.rejects(smoke(),/transport_default_off/);await assert.rejects(smoke({transportEnabled:true}),/broker_default_off/);});
test('SDK gate fails before interpreter/source/authority access',async()=>{await assert.rejects(smoke({mode:'pinned_sdk_scripted',transportEnabled:true,brokerEnabled:true,python:'/does-not-exist'}),/sdk_default_off/);});
test('emitter refuses real fixture proof instead of claiming SDK',async()=>{await assert.rejects(emitRecord(Buffer.from(JSON.stringify(proof,null,2)+'\n')),/fixture_not_sdk/);});
test('fixture metadata envelope passes correlation only; final SDK verifier refuses it',()=>{const v=verifyJobEnvelope(base,review);assert.equal(v.status,'PASS_JOB_RECORD_BINDINGS_ONLY');assert.equal(v.SDK_execution_reported,false);assert.throws(()=>verifySdkBrokerJob(base,review),/fixture_not_sdk/);});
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
 ['extra runtime import',e=>e.tree.tree.push({path:'sdk-broker-smoke/runtime/worker/extra.mjs',mode:'100644',type:'blob',sha:'f'.repeat(40)})],
 ['truncated tree',e=>e.tree.truncated=true],
 ['log byte tamper',e=>e.log.base64=Buffer.from('tampered').toString('base64')],
 ['duplicate evidence marker',e=>{const b=Buffer.from(e.log.base64,'base64'),bytes=Buffer.concat([b,b]);e.log.base64=bytes.toString('base64');e.log.sha256=sha(bytes);}],
 ['receipt signature substitution',e=>{const p=structuredClone(proof);p.wire.receipt.signature='A'.repeat(86);record(e,p);}],
 ['SDK relabel of signed fixture',e=>{const p=structuredClone(proof);p.mode='pinned_sdk_scripted';p.wire.SDK_executed=true;record(e,p);}],
 ['task transition claim',e=>{const p=structuredClone(proof);p.observations.synthetic_task_head_unchanged=false;record(e,p);}],
])test('independent readback rejects '+name,()=>{const e=structuredClone(base);mutate(e);assert.throws(()=>verifyJobEnvelope(e,review));});
test('workflow is dormant, bounded, first-run-only and has exact four prior runs',async()=>{
 const w=JSON.parse(await readFile(join(ROOT,'workflow.candidate.json'),'utf8')),j=w.jobs['sdk-broker-v2'];assert.deepEqual(Object.keys(w.on),['workflow_dispatch']);assert.deepEqual(Object.keys(w.jobs),['sdk-broker-v2']);assert.equal(j['timeout-minutes'],10);assert.equal(j['runs-on'],'ubuntu-24.04');
 for(const s of ['github.run_attempt == 1','github.run_number == 1','inputs.free_only_confirmed == true','inputs.sdk_broker_v2_stage_confirmed == true','github.sha == inputs.lab_commit'])assert.ok(j.if.includes(s));
 assert.equal(w.on.workflow_dispatch.inputs.free_only_confirmed.default,false);assert.equal(w.on.workflow_dispatch.inputs.sdk_broker_v2_stage_confirmed.default,false);
 const prior=j.steps.find(s=>s.name==='Refuse any additional prior Lab runs').run;assert.ok(prior.includes("data['total_count']==5"));assert.ok(prior.includes('40419365384,40457743047,40460257583,40558397092'));
 assert.ok(j.steps.find(s=>s.name==='Run one synthetic SDK Broker cycle').run.includes('--owner-confirmed-fifth-synthetic-job'));assert.ok(!JSON.stringify(w).includes('secrets.'));
});
