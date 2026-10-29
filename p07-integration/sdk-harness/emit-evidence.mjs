// Encode public-only synthetic proof in one stdout marker; never serialize host private keys.
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {verifyPackage} from './verify-package.mjs';
import {verifyProof,CORE,REPO,MARKER,canonical,sha} from './verify-job.mjs';
export async function emitRecord(bytes,roots,env=process.env){
 const check=(v,m)=>{if(!v)throw Error(m);};check(Buffer.isBuffer(bytes)&&bytes.length<=128*1024,'proof_bound');
 const p=JSON.parse(bytes.toString('utf8'));check(JSON.stringify(p,null,2)+'\n'===bytes.toString('utf8'),'proof_serialization');check(verifyProof(p,roots).mode==='pinned_sdk_scripted','fixture_not_sdk');
 check(env.GITHUB_REPOSITORY===REPO&&env.GITHUB_REF==='refs/heads/main'&&/^[a-f0-9]{40}$/.test(env.GITHUB_SHA)&&/^[1-9][0-9]*$/.test(env.GITHUB_RUN_ID)&&Number.isSafeInteger(Number(env.GITHUB_RUN_ID))&&env.GITHUB_RUN_ATTEMPT==='1'&&env.GITHUB_JOB==='sdk-broker-p0','job_identity');
 await verifyPackage();const manifest=await readFile(new URL('./source-pins.json',import.meta.url));
 const record={format:'gptmax.p0-sdk-broker-job-record.v1',github:{repository:REPO,run_id:Number(env.GITHUB_RUN_ID),run_attempt:1,sha:env.GITHUB_SHA,ref:env.GITHUB_REF,job:env.GITHUB_JOB},core_candidate:CORE,package_manifest_sha256:sha(manifest),public_roots_sha256:sha(JSON.stringify(roots,null,2)+'\n'),proof_sha256:sha(bytes),proof_base64:bytes.toString('base64')};
 const encoded=Buffer.from(canonical(record));check(encoded.length<=256*1024,'record_bound');return MARKER+encoded.toString('base64');
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 try{if(process.argv.length!==4)throw Error('usage');console.log(await emitRecord(await readFile(process.argv[2]),JSON.parse(await readFile(process.argv[3],'utf8'))));}
 catch(e){console.error(JSON.stringify({status:'REJECTED',code:e.message}));process.exitCode=1;}
}
