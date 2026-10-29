// Offline correlation of operator-fetched GitHub metadata, exact source tree and log.
// Synthetic host keys are not PKI/OS/privileged-host attestation. No execution or dispatch.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {verifyExecutionAuditEvidence} from './runtime/experimental/protected-execution/verify-execution-audit.mjs';
export const CORE='p07-partial-closure-sha256:869b64065856bff03ee417c14dc0f9841b7cbab3a11e9476ef8e0c28349730fc',REPO='VolodimerT/gpt-max-agent-lab',WORKFLOW='.github/workflows/sdk-broker-p0.yml',MARKER='GPTMAX_P0_SDK_BROKER_EVIDENCE_V1 ';
export const canonical=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
export const sha=x=>createHash('sha256').update(typeof x==='string'||Buffer.isBuffer(x)?x:canonical(x)).digest('hex');
const check=(v,m)=>{if(!v)throw Error(m);},same=(a,b)=>canonical(a)===canonical(b),id=v=>Number.isSafeInteger(v)&&v>0,hex=(v,n)=>typeof v==='string'&&new RegExp('^[a-f0-9]{'+n+'}$').test(v);
const shape=(x,keys)=>check(x&&same(Object.keys(x).sort(),keys.split(',').sort()),'record_shape');
const blob=b=>createHash('sha1').update(Buffer.from('blob '+Buffer.byteLength(b)+'\0')).update(b).digest('hex');
function decode(s,max){check(typeof s==='string'&&s.length<=Math.ceil(max/3)*4,'base64_bound');const b=Buffer.from(s,'base64');check(b.length<=max&&b.toString('base64')===s,'base64');return b;}
function json(bytes,pretty=false){const s=bytes.toString('utf8'),x=JSON.parse(s);check((pretty?JSON.stringify(x,null,2)+'\n':canonical(x))===s,'noncanonical_json');return x;}
export function verifyProof(p,roots){
 shape(p,'format,mode,execution_audit,observations,owner_approval,production,LLM_executed,SDK_execution_attested');
 shape(roots,'format,origin,trust,real_owner_attested,external_services_attested');
 check(roots.format==='gptmax.synthetic-harness-public-roots.v1'&&roots.origin==='synthetic_host_generated_test_roots'&&roots.real_owner_attested===false&&roots.external_services_attested===false,'fixture_roots_provenance');
 check(p.format==='gptmax.p0-sdk-broker-preparation.v1'&&p.owner_approval==='synthetic_fixture_only'&&p.production===false&&p.LLM_executed===false&&p.SDK_execution_attested===false,'proof_scope');
 const v=verifyExecutionAuditEvidence(p.execution_audit,roots.trust);
 check(p.mode===v.mode&&same(p.observations,{child_count:1,replay_child_count:1,authority_fences:1,authority_results:1,retained_anchor_spent:1,owner_starts:1,witness_consumed:1,synthetic_task_head_unchanged:true,local_db_prefix_recomputed:true,approval_not_sent_to_child:true}),'proof_observations');
 return {...v,status:'PASS_LOCAL_P0_HARNESS_PROOF',trust_origin:roots.origin,observations_independently_attested:false,owner_permission_verified:false,billing_verified:false};
}
export function verifyJobEnvelope(e,review,roots){
 // review must be prepared independently AFTER registration. Never load it from a job/log.
 shape(review,'registered_commit,registered_tree,workflow_sha256,package_manifest_sha256,public_roots_sha256');
 check(hex(review.registered_commit,40)&&hex(review.registered_tree,40)&&hex(review.workflow_sha256,64)&&hex(review.package_manifest_sha256,64)&&hex(review.public_roots_sha256,64)&&sha(JSON.stringify(roots,null,2)+'\n')===review.public_roots_sha256,'review_pins');
 check(e.format==='gptmax.p0-sdk-broker-job-readback.v1','readback_format');const r=e.run,j=e.jobs?.jobs?.[0];
 check(id(r?.id)&&r.repository?.full_name===REPO&&r.repository.private===true&&r.actor?.login==='VolodimerT'&&r.triggering_actor?.login==='VolodimerT','repository_actor');
 check(r.head_sha===review.registered_commit&&r.head_branch==='main'&&r.path===WORKFLOW&&r.event==='workflow_dispatch'&&r.run_number===1&&r.run_attempt===1&&r.status==='completed'&&r.conclusion==='success','run_identity');
 check(e.commit?.sha===review.registered_commit&&e.commit.tree?.sha===review.registered_tree,'commit_tree');
 check(e.jobs.total_count===1&&e.jobs.jobs.length===1&&id(j?.id)&&j.run_id===r.id&&j.name==='sdk-broker-p0'&&j.status==='completed'&&j.conclusion==='success'&&same(j.labels,['ubuntu-24.04']),'job_identity');
 const start=Date.parse(j.started_at),end=Date.parse(j.completed_at);check(Number.isFinite(start)&&Number.isFinite(end)&&end>=start&&end-start<=600000,'job_duration');
 check(j.steps?.filter(s=>s.name==='Run one reviewed P0 synthetic SDK Broker cycle'&&s.conclusion==='success').length===1&&j.steps.every(s=>['success','skipped'].includes(s.conclusion)),'job_steps');
 const prior=e.runs?.workflow_runs;check(e.runs?.total_count===5&&prior?.length===5&&prior.filter(x=>x.id===r.id).length===1&&same(prior.filter(x=>x.id!==r.id).map(x=>x.id).sort(),[40419365384,40457743047,40460257583,40558397092].sort())&&prior.every(x=>x.conclusion==='success'),'five_runs_only');
 const files=e.files;check(files?.commit===review.registered_commit&&typeof files.manifest==='string'&&sha(files.manifest)===review.package_manifest_sha256&&typeof files.workflow==='string'&&sha(files.workflow)===review.workflow_sha256,'source_pins');
 const pins=JSON.parse(files.manifest);check(JSON.stringify(pins,null,2)+'\n'===files.manifest&&pins.core_candidate===CORE,'source_manifest');
 check(e.tree?.sha===review.registered_tree&&e.tree.truncated===false,'source_tree');const tree=new Map(e.tree.tree.map(x=>[x.path,x]));
 function pinned(path,oid){const x=tree.get(path);check(x?.type==='blob'&&x.mode==='100644'&&x.sha===oid,'source_tree_blob');}
 pinned('p07-integration/sdk-harness/source-pins.json',blob(files.manifest));pinned(WORKFLOW,blob(files.workflow));
 for(const [p,pin]of Object.entries(pins.files)){check(!p.split('/').includes('..')&&hex(pin.sha256,64)&&hex(pin.git_blob,40),'manifest_path');pinned('p07-integration/sdk-harness/'+p,pin.git_blob);}
 // An added importable source must not escape the reviewed runtime manifest.
 check(same(e.tree.tree.filter(x=>x.type==='blob'&&x.path.startsWith('p07-integration/sdk-harness/runtime/')).map(x=>x.path).sort(),Object.keys(pins.files).filter(p=>p.startsWith('runtime/')).map(p=>'p07-integration/sdk-harness/'+p).sort()),'source_tree_extra');
 check(e.log?.job_id===j.id&&e.log.encoding==='base64_utf8_decoded_job_log','log_identity');const bytes=decode(e.log.base64,4*1024*1024);check(sha(bytes)===e.log.sha256,'log_hash');const text=bytes.toString('utf8');check(Buffer.from(text).equals(bytes),'log_utf8');
 const records=text.split(/\r?\n/).map(s=>s.replace(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d+Z /,'')).filter(s=>s.startsWith(MARKER));check(records.length===1,'log_record_count');
 const record=json(decode(records[0].slice(MARKER.length),256*1024));shape(record,'format,github,core_candidate,package_manifest_sha256,public_roots_sha256,proof_sha256,proof_base64');
 check(record.format==='gptmax.p0-sdk-broker-job-record.v1'&&record.core_candidate===CORE&&record.package_manifest_sha256===review.package_manifest_sha256&&record.public_roots_sha256===review.public_roots_sha256&&same(record.github,{repository:REPO,run_id:r.id,run_attempt:1,sha:review.registered_commit,ref:'refs/heads/main',job:'sdk-broker-p0'}),'record_identity');
 const proofBytes=decode(record.proof_base64,128*1024);check(sha(proofBytes)===record.proof_sha256,'proof_hash');const proof=json(proofBytes,true),v=verifyProof(proof,roots),c=proof.execution_audit.authorization.wire.capability.payload;
 check(c.issued_at>=start&&c.issued_at<=end&&c.expires_at<=end+60000&&proof.execution_audit.authorization.wire.result.payload.transcript.request.expires_at<=end+30000,'proof_time');
 return {status:'PASS_JOB_RECORD_BINDINGS_ONLY',verification_scope:'offline_correlation_of_operator_fetched_GitHub_readbacks_not_host_attestation',github_run_id:r.id,github_job_id:j.id,registered_commit:review.registered_commit,registered_tree:review.registered_tree,core_candidate:CORE,log_sha256:e.log.sha256,source_sha256:sha({package_manifest_sha256:review.package_manifest_sha256,workflow_sha256:review.workflow_sha256}),evidence_sha256:sha(e),proof_sha256:record.proof_sha256,broker_result_sha256:sha(proof.execution_audit.authorization.wire.result),broker_receipt_sha256:v.core_receipt_sha256,authorization_sha256:v.authorization_sha256,audit_checkpoint_sha256:v.audit_checkpoint_sha256,public_roots_sha256:review.public_roots_sha256,transport_run_id:v.run_id,mode:v.mode,SDK_execution_reported:v.SDK_execution_reported,SDK_execution_attested:false,broker_acceptance:true,production_task_transition:false,billing_verified:false,owner_permission_verified:false,OS_isolation_verified:false};
}
export function verifySdkBrokerJob(e,review,roots){const v=verifyJobEnvelope(e,review,roots);check(v.mode==='pinned_sdk_scripted'&&v.SDK_execution_reported===true,'fixture_not_sdk');return {...v,status:'PASS_REVIEWED_JOB_SDK_BROKER_BINDINGS'};}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 try{check(process.argv.length===5,'usage: verify-job.mjs FETCHED_READBACK_JSON TRUSTED_REVIEW_JSON SEPARATE_PUBLIC_ROOTS_JSON');console.log(JSON.stringify(verifySdkBrokerJob(JSON.parse(readFileSync(process.argv[2],'utf8')),JSON.parse(readFileSync(process.argv[3],'utf8')),JSON.parse(readFileSync(process.argv[4],'utf8'))),null,2));}
 catch(e){console.error(JSON.stringify({status:'REJECTED',code:e.message}));process.exitCode=1;}
}
