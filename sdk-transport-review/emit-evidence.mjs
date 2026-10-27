// Log-only correlation record. No SDK import, signature, provider or task mutation.
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {verifyTransportSmoke} from '../sdk-transport-adapter/runtime/verify-sdk-transport.mjs';
import {CORE,SDK,SOURCE_PINS,REPO,MARKER,canonical,sha} from './verify-job.mjs';
const check=(x,m)=>{if(!x)throw Error(m);};
export async function emitRecord(smokeBytes,env=process.env){
 check(Buffer.isBuffer(smokeBytes)&&smokeBytes.length<=65536,'smoke_bound');
 const smoke=JSON.parse(smokeBytes.toString('utf8'));check(verifyTransportSmoke(smoke).mode==='pinned_sdk_scripted','fixture_not_sdk');
 check(env.GITHUB_REPOSITORY===REPO&&env.GITHUB_REF==='refs/heads/main'&&/^[a-f0-9]{40}$/.test(env.GITHUB_SHA)&&/^[1-9][0-9]*$/.test(env.GITHUB_RUN_ID)&&Number.isSafeInteger(Number(env.GITHUB_RUN_ID))&&env.GITHUB_RUN_ATTEMPT==='1'&&env.GITHUB_JOB==='sdk-transport','job_identity');
 for(const [file,pin]of Object.entries(SOURCE_PINS))check(sha(await readFile(new URL('../sdk-transport-adapter/runtime/'+file,import.meta.url)))===pin,'runtime_pin');
 const record={format:'gptmax.sdk-transport-job-record.v1',github:{repository:REPO,run_id:Number(env.GITHUB_RUN_ID),run_attempt:1,sha:env.GITHUB_SHA,ref:env.GITHUB_REF,job:env.GITHUB_JOB},core_candidate:CORE,sdk_commit:SDK,runtime_sha256:SOURCE_PINS,smoke_sha256:sha(smokeBytes),smoke_base64:smokeBytes.toString('base64')};
 const encoded=Buffer.from(canonical(record));check(encoded.length<=65536,'record_bound');
 return MARKER+encoded.toString('base64');
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 try{check(process.argv.length===3,'usage: emit-evidence.mjs SMOKE_JSON');console.log(await emitRecord(await readFile(process.argv[2])));}
 catch{console.error('transport_evidence_emission_rejected');process.exitCode=1;}
}
