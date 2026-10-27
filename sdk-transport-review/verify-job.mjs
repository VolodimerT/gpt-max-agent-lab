// Offline correlation of separately fetched GitHub readbacks. No dispatch, SDK import or Broker activation.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {verifyTransportSmoke} from '../sdk-transport-adapter/runtime/verify-sdk-transport.mjs';
export const CORE='96f89d992dcb0f65f69758a08d7e94030b06030f';
export const REVIEWED_LAB='feb3ca8a7b44f14ce9fb0013cecdaa3d7dac35c0';
export const SDK='0dc4cf152bff1f50bdc0e41f28808563406545b2';
export const REPO='VolodimerT/gpt-max-agent-lab';
export const WORKFLOW='.github/workflows/sdk-transport.yml';
export const MARKER='GPTMAX_SDK_TRANSPORT_EVIDENCE_V1 ';
export const SOURCE_PINS=Object.freeze({
 'contract.mjs':'d7fb4afa8b784df549bc3b8e0efc97e83564271762b8ebd3ff738a2f2a7d2858',
 'requirements-sdk.lock':'92090ef8f97fe22a8c9bb2a27c2daee3b81cde413ee9be502de772bfa9189df9',
 'sdk-child.py':'71bcf4e8400c7bd0bb9a01a47273380f34d977840f8c3a16062fe2d08f4774d3',
 'sdk-transport-smoke.mjs':'a6096c47f8ccf314141e43c6eadebbf662a91b24ebc6e5e84d66fc80617d3bb4',
 'sdk-transport.mjs':'029483cd2f39dd421723f7051469c43c65b398a5640b93e1f1b4e8a560a37825',
 'verify-sdk-transport.mjs':'b92aefd3b349e40827aa944780165b343b5f31e9b15ba4b4368a01c839ddc0f8'
});
export const canonical=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
export const sha=x=>createHash('sha256').update(typeof x==='string'||Buffer.isBuffer(x)?x:canonical(x)).digest('hex');
const check=(x,code)=>{if(!x)throw Error(code);};
const equal=(x,y)=>canonical(x)===canonical(y);
const h=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const commit=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const id=x=>Number.isSafeInteger(x)&&x>0;
const shape=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&equal(Object.keys(x).sort(),keys.sort());
function decode(s,max){
 check(typeof s==='string'&&s.length<=Math.ceil(max/3)*4&&/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(s),'base64');
 const b=Buffer.from(s,'base64');check(b.length<=max&&b.toString('base64')===s,'base64');return b;
}
function parseCanonical(b){const s=b.toString('utf8'),v=JSON.parse(s);check(canonical(v)===s,'noncanonical_json');return v;}
export function verifyJobReadback(e,review){
 // review is trusted operator input from a fresh exact-commit review, NEVER taken from the log/bundle.
 check(shape(review,['registered_commit','registered_tree','workflow_sha256','emitter_sha256','verifier_sha256'])&&commit(review.registered_commit)&&commit(review.registered_tree)&&h(review.workflow_sha256)&&h(review.emitter_sha256)&&h(review.verifier_sha256),'review_pins');
 check(e.format==='gptmax.sdk-transport-job-readback.v1'&&e.broker_receipt===null,'readback_scope');
 const r=e.run,j=e.jobs?.jobs?.[0];
 check(id(r?.id)&&r.repository?.full_name===REPO&&r.repository.private===true&&r.actor?.login==='VolodimerT'&&r.triggering_actor?.login==='VolodimerT','repository_actor');
 check(r.head_sha===review.registered_commit&&r.head_branch==='main'&&r.path===WORKFLOW&&r.event==='workflow_dispatch'&&r.run_number===1&&r.run_attempt===1&&r.status==='completed'&&r.conclusion==='success','run_identity');
 check(e.commit?.sha===review.registered_commit&&e.commit.tree?.sha===review.registered_tree,'commit_tree');
 check(e.jobs.total_count===1&&e.jobs.jobs.length===1&&id(j?.id)&&j.run_id===r.id&&j.status==='completed'&&j.conclusion==='success'&&j.name==='sdk-transport'&&j.labels?.includes('ubuntu-24.04'),'job_identity');
 const start=Date.parse(j.started_at),end=Date.parse(j.completed_at);
 check(Number.isFinite(start)&&Number.isFinite(end)&&end>=start&&end-start<=600000,'job_duration');
 check(j.steps?.filter(s=>s.name==='Run only new synthetic SDK transport,never old smoke/bridge'&&s.conclusion==='success').length===1&&j.steps.every(s=>['success','skipped'].includes(s.conclusion)),'job_steps');
 check(e.prior_runs?.total_count===4&&e.prior_runs.workflow_runs?.length===4,'prior_runs');
 const prior=e.prior_runs.workflow_runs.filter(x=>x.id!==r.id);
 check(equal(prior.map(x=>x.id).sort(),[40419365384,40457743047,40460257583].sort())&&e.prior_runs.workflow_runs.filter(x=>x.id===r.id).length===1&&prior.every(x=>x.conclusion==='success'),'prior_runs');
 check(e.files?.commit===review.registered_commit&&shape(e.files.runtime,Object.keys(SOURCE_PINS)),'source_snapshot');
 for(const [p,pin]of Object.entries(SOURCE_PINS))check(typeof e.files.runtime[p]==='string'&&sha(e.files.runtime[p])===pin,'reviewed_runtime_source');
 check(typeof e.files.workflow==='string'&&sha(e.files.workflow)===review.workflow_sha256&&typeof e.files.emitter==='string'&&sha(e.files.emitter)===review.emitter_sha256&&typeof e.files.verifier==='string'&&sha(e.files.verifier)===review.verifier_sha256,'reviewed_job_source');
 check(e.log?.job_id===j.id&&e.log.encoding==='base64_utf8_decoded_job_log'&&h(e.log.sha256),'log_identity');
 const bytes=decode(e.log.base64,4*1024*1024);check(sha(bytes)===e.log.sha256,'log_hash');
 const text=bytes.toString('utf8');check(Buffer.from(text).equals(bytes),'log_utf8');
 // Accept only the unique stdout record, not commands echoed in the job setup log.
 const records=text.split(/\r?\n/).map(line=>line.replace(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d+Z /,'')).filter(line=>line.startsWith(MARKER));
 check(records.length===1,'log_record_count');
 const record=parseCanonical(decode(records[0].slice(MARKER.length),65536));
 check(shape(record,['format','github','core_candidate','sdk_commit','runtime_sha256','smoke_sha256','smoke_base64'])&&record.format==='gptmax.sdk-transport-job-record.v1','record_shape');
 check(equal(record.github,{repository:REPO,run_id:r.id,run_attempt:1,sha:review.registered_commit,ref:'refs/heads/main',job:'sdk-transport'})&&record.core_candidate===CORE&&record.sdk_commit===SDK,'record_identity');
 check(equal(record.runtime_sha256,SOURCE_PINS),'record_source');
 const smokeBytes=decode(record.smoke_base64,65536);check(sha(smokeBytes)===record.smoke_sha256,'smoke_hash');
 const smokeText=smokeBytes.toString('utf8');check(Buffer.from(smokeText).equals(smokeBytes),'smoke_utf8');const smoke=JSON.parse(smokeText);
 check(JSON.stringify(smoke,null,2)+'\n'===smokeText,'smoke_serialization'); // Exact stdout encoding; rejects duplicate JSON keys.
 // Existing independent format algorithm, never the transport's implementation validators.
 const format=verifyTransportSmoke(smoke);check(format.mode==='pinned_sdk_scripted','fixture_not_sdk');
 const p=smoke.request;
 check(shape(p.source,['runner_sha256','python_sha256','requirements_sha256','sdk_commit'])&&p.source.runner_sha256===SOURCE_PINS['sdk-child.py']&&p.source.requirements_sha256===SOURCE_PINS['requirements-sdk.lock']&&p.source.sdk_commit===SDK&&h(p.source.python_sha256),'smoke_source');
 for(const k of ['invocation_id','capability_id','task_id','run_id','lease_id'])check(typeof p[k]==='string'&&/^[a-f0-9]{32}$/.test(p[k]),'transport_identity');
 check(h(p.execution_identity)&&h(p.handoff_hash)&&Number.isSafeInteger(p.source_revision)&&Number.isSafeInteger(p.handoff_revision)&&p.handoff_revision>=0&&p.handoff_revision<=p.source_revision,'handoff_identity');
 check(Number.isSafeInteger(p.expires_at)&&p.expires_at>=start&&p.expires_at<=end+30000,'smoke_time');
 return {status:'PASS_REVIEWED_JOB_TRANSPORT_BINDINGS',verification_scope:'offline_correlation_of_operator_fetched_GitHub_readbacks_not_host_attestation',
  github_run_id:r.id,github_job_id:j.id,registered_commit:review.registered_commit,registered_tree:review.registered_tree,core_candidate:CORE,reviewed_lab_source:REVIEWED_LAB,
  log_sha256:e.log.sha256,log_hash_scope:'fetched_decoded_UTF8_job_log',source_sha256:sha({core_candidate:CORE,runtime:SOURCE_PINS,workflow_sha256:review.workflow_sha256,emitter_sha256:review.emitter_sha256,verifier_sha256:review.verifier_sha256}),evidence_sha256:sha(e),smoke_sha256:record.smoke_sha256,
  transport_run_id:p.run_id,transport_request_sha256:format.request_sha256,transport_response_sha256:format.response_sha256,
  SDK_execution_reported:true,SDK_execution_attested:false,provider_calls_reported:0,broker_acceptance:false,broker_receipt_sha256:null,production_task_transition:false,
  owner_permission_verified:false,billing_verified:false,OS_isolation_verified:false};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 try{check(process.argv.length===4,'usage: verify-job.mjs FETCHED_READBACK_JSON TRUSTED_REVIEW_JSON');console.log(JSON.stringify(verifyJobReadback(JSON.parse(readFileSync(process.argv[2],'utf8')),JSON.parse(readFileSync(process.argv[3],'utf8'))),null,2));}
 catch(e){console.error(JSON.stringify({status:'REJECTED',code:e.message}));process.exitCode=1;}
}
