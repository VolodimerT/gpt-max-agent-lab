// INERT JSON FIXTURES ONLY. No SDK/ScriptedModel, provider, workflow or Broker execution.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyJobReadback,CORE,SDK,SOURCE_PINS,REPO,WORKFLOW,MARKER,canonical,sha} from './verify-job.mjs';
import {emitRecord} from './emit-evidence.mjs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const registered='a'.repeat(40),tree='b'.repeat(40),runId=90000000001,jobId=90000000002;
function fixture(){
 const runtime=Object.fromEntries(Object.keys(SOURCE_PINS).map(p=>[p,read('../sdk-transport-adapter/runtime/'+p)]));
 const files={commit:registered,runtime,workflow:read('workflow.candidate.json'),emitter:read('emit-evidence.mjs'),verifier:read('verify-job.mjs')};
 const review={registered_commit:registered,registered_tree:tree,workflow_sha256:sha(files.workflow),emitter_sha256:sha(files.emitter),verifier_sha256:sha(files.verifier)};
 // This is deliberately fabricated verifier input, NEVER SDK execution evidence.
 const smoke=JSON.parse(read('../sdk-transport-adapter/contract-smoke.json')),p=smoke.request,r=smoke.child_response,t=smoke.transport_receipt;
 smoke.status='PASS_PINNED_SDK_TRANSPORT_SYNTHETIC';smoke.SDK_executed=true;
 p.mode=r.mode=t.mode='pinned_sdk_scripted';p.source.sdk_commit=SDK;p.source.requirements_sha256=SOURCE_PINS['requirements-sdk.lock'];p.expires_at=Date.parse('2026-10-27T20:00:25Z');
 r.sdk_runtime_executed=t.sdk_runtime_executed=true;r.scripted_model_calls=2;
 r.source=structuredClone(p.source);t.source=structuredClone(p.source);r.request_sha256=t.request_sha256=sha(p);t.response_sha256=sha(r);
 const run={id:runId,repository:{full_name:REPO,private:true},actor:{login:'VolodimerT'},triggering_actor:{login:'VolodimerT'},head_sha:registered,head_branch:'main',path:WORKFLOW,event:'workflow_dispatch',run_number:1,run_attempt:1,status:'completed',conclusion:'success'};
 const job={id:jobId,run_id:runId,status:'completed',conclusion:'success',name:'sdk-transport',labels:['ubuntu-24.04'],started_at:'2026-10-27T20:00:00Z',completed_at:'2026-10-27T20:00:30Z',steps:[{name:'Run only new synthetic SDK transport,never old smoke/bridge',conclusion:'success'}]};
 const e={format:'gptmax.sdk-transport-job-readback.v1',run,jobs:{total_count:1,jobs:[job]},commit:{sha:registered,tree:{sha:tree}},files,prior_runs:{total_count:4,workflow_runs:[run,...[40419365384,40457743047,40460257583].map(id=>({id,conclusion:'success'}))]},broker_receipt:null};
 const f={e,review,smoke,record:{format:'gptmax.sdk-transport-job-record.v1',github:{repository:REPO,run_id:runId,run_attempt:1,sha:registered,ref:'refs/heads/main',job:'sdk-transport'},core_candidate:CORE,sdk_commit:SDK,runtime_sha256:SOURCE_PINS}};
 rebind(f);return f;
}
function rebind(f){
 const bytes=Buffer.from(JSON.stringify(f.smoke,null,2)+'\n');f.record.smoke_sha256=sha(bytes);f.record.smoke_base64=bytes.toString('base64');
 setLog(f,'2026-10-27T20:00:24.1234567Z '+MARKER+Buffer.from(canonical(f.record)).toString('base64')+'\n');
}
function setLog(f,text){const b=Buffer.from(text);f.e.log={job_id:jobId,encoding:'base64_utf8_decoded_job_log',sha256:sha(b),base64:b.toString('base64')};}
const reject=(f,code)=>assert.throws(()=>verifyJobReadback(f.e,f.review),new RegExp(code));
test('inert records correlate, while SDK attestation, Broker acceptance and billing stay false',()=>{
 const f=fixture(),r=verifyJobReadback(f.e,f.review);assert.equal(r.status,'PASS_REVIEWED_JOB_TRANSPORT_BINDINGS');
 for(const k of ['SDK_execution_attested','broker_acceptance','production_task_transition','owner_permission_verified','billing_verified','OS_isolation_verified'])assert.equal(r[k],false);
 assert.equal(r.broker_receipt_sha256,null);assert.equal(r.github_job_id,jobId);assert.equal(r.evidence_sha256,sha(f.e));
});
const cases=[
 ['unreviewed commit',f=>{f.e.run.head_sha='c'.repeat(40);},'run_identity'],
 ['different tree',f=>{f.e.commit.tree.sha='c'.repeat(40);},'commit_tree'],
 ['another repository',f=>{f.e.run.repository.full_name='Other/repo';},'repository_actor'],
 ['public repository',f=>{f.e.run.repository.private=false;},'repository_actor'],
 ['rerun attempt',f=>{f.e.run.run_attempt=2;},'run_identity'],
 ['old workflow',f=>{f.e.run.path='.github/workflows/bridge-offline.yml';},'run_identity'],
 ['extra job',f=>{f.e.jobs.total_count=2;},'job_identity'],
 ['failed step despite job label',f=>{f.e.jobs.jobs[0].steps[0].conclusion='failure';},'job_steps'],
 ['job exceeds ten minutes',f=>{f.e.jobs.jobs[0].completed_at='2026-10-27T20:11:00Z';},'job_duration'],
 ['unexpected prior run',f=>{f.e.prior_runs.workflow_runs[1].id=123;},'prior_runs'],
 ['runtime changes with unchanged reported source',f=>{f.e.files.runtime['sdk-child.py']+='\n#changed';},'reviewed_runtime_source'],
 ['changed workflow',f=>{f.e.files.workflow+=' ';},'reviewed_job_source'],
 ['changed emitter',f=>{f.e.files.emitter+=' ';},'reviewed_job_source'],
 ['changed verifier imported by emitter',f=>{f.e.files.verifier+=' ';},'reviewed_job_source'],
 ['log from another job',f=>{f.e.log.job_id++;},'log_identity'],
 ['raw log byte changed',f=>{f.e.log.base64=Buffer.from('changed').toString('base64');},'log_hash'],
 ['fake Broker acceptance supplied',f=>{f.e.broker_receipt={SDK_executed:true};},'readback_scope'],
 ['missing independent registration pins',f=>{delete f.review.registered_tree;},'review_pins'],
 ['result bound to different run',f=>{f.smoke.child_response.run_id='f'.repeat(32);rebind(f);},'response_identity'],
 ['wrong runner even after internal hashes are rebuilt',f=>{f.smoke.request.source.runner_sha256='0'.repeat(64);f.smoke.child_response.source=f.smoke.request.source;f.smoke.transport_receipt.source=f.smoke.request.source;f.smoke.child_response.request_sha256=f.smoke.transport_receipt.request_sha256=sha(f.smoke.request);f.smoke.transport_receipt.response_sha256=sha(f.smoke.child_response);rebind(f);},'smoke_source'],
 ['copied evidence from another GitHub run with recomputed hashes',f=>{f.record.github.run_id++;rebind(f);},'record_identity'],
 ['stale smoke packet',f=>{f.smoke.request.expires_at=1;f.smoke.child_response.request_sha256=f.smoke.transport_receipt.request_sha256=sha(f.smoke.request);f.smoke.transport_receipt.response_sha256=sha(f.smoke.child_response);rebind(f);},'smoke_time'],
 ['provider effects relabeled as synthetic',f=>{f.smoke.child_response.provider_calls=1;rebind(f);},'hash_binding|effects'],
 ['fake source report',f=>{f.record.runtime_sha256={};rebind(f);},'record_source']
];
for(const [name,change,code]of cases)test('reject '+name,()=>{const f=fixture();change(f);reject(f,code);});
test('reject duplicate transcript records, even with valid updated log digest',()=>{const f=fixture(),s=Buffer.from(f.e.log.base64,'base64').toString();setLog(f,s+s);reject(f,'log_record_count');});
test('reject noncanonical record with duplicate JSON keys',()=>{const f=fixture(),s=canonical(f.record).replace(/}$/,',"core_candidate":"'+CORE+'"}');setLog(f,MARKER+Buffer.from(s).toString('base64'));reject(f,'noncanonical_json');});
test('emitter refuses fixture relabel and wrong GitHub identity without launching anything',async()=>{
 const f=fixture(),fixtureBytes=Buffer.from(read('../sdk-transport-adapter/contract-smoke.json'));
 await assert.rejects(emitRecord(fixtureBytes,{}),/fixture_not_sdk/);
 await assert.rejects(emitRecord(Buffer.from(JSON.stringify(f.smoke)),{}),/job_identity/);
});
test('emitter creates a verifiable inert record from inert JSON only',async()=>{
 const f=fixture(),bytes=Buffer.from(JSON.stringify(f.smoke,null,2)+'\n'),env={GITHUB_REPOSITORY:REPO,GITHUB_REF:'refs/heads/main',GITHUB_SHA:registered,GITHUB_RUN_ID:String(runId),GITHUB_RUN_ATTEMPT:'1',GITHUB_JOB:'sdk-transport'};
 setLog(f,await emitRecord(bytes,env));assert.equal(verifyJobReadback(f.e,f.review).smoke_sha256,sha(bytes));
});
test('reject duplicate smoke JSON keys even after every outer digest is recomputed',()=>{
 const f=fixture(),s=JSON.stringify(f.smoke,null,2).replace(/}$/,',"SDK_executed":true}')+'\n',b=Buffer.from(s);
 f.record.smoke_base64=b.toString('base64');f.record.smoke_sha256=sha(b);
 setLog(f,MARKER+Buffer.from(canonical(f.record)).toString('base64'));reject(f,'smoke_serialization');
});
test('dormant template retains manual-only, one-job, first-attempt, default-off execution gates',()=>{
 const w=JSON.parse(read('workflow.candidate.json')),j=w.jobs['sdk-transport'];
 assert.deepEqual(Object.keys(w.on),['workflow_dispatch']);assert.deepEqual(Object.keys(w.jobs),['sdk-transport']);
 assert.deepEqual(w.permissions,{contents:'read',actions:'read'});assert.equal(j['timeout-minutes'],10);assert.equal(j['runs-on'],'ubuntu-24.04');
 for(const k of ['free_only_confirmed','sdk_transport_stage_confirmed'])assert.equal(w.on.workflow_dispatch.inputs[k].default,false);
 for(const clause of ["github.run_attempt == 1","github.run_number == 1","github.sha == inputs.lab_commit","github.ref == 'refs/heads/main'"])assert.ok(j.if.includes(clause));
 assert.ok(j.steps.filter(s=>s.uses).every(s=>/@[a-f0-9]{40}$/.test(s.uses)));
 const s=JSON.stringify(w);assert.ok(!s.includes('secrets.'));assert.ok(!s.includes('upload-artifact'));assert.ok(!s.includes('actions/cache'));
 assert.ok(j.steps.at(-1).run.includes('sdk-transport-review/emit-evidence.mjs'));
});
test('emitter refuses oversized material before parsing or producing a log record',async()=>{
 await assert.rejects(emitRecord(Buffer.alloc(65537),{}),/smoke_bound/);
});
