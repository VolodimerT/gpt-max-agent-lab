// Local public-proof verification only. Never runs Python, SDK or a GitHub job.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {verifyProof} from './verify-job.mjs';
if(process.argv[1]===fileURLToPath(import.meta.url)){
 try{if(process.argv.length!==4)throw Error('usage: verify-proof.mjs PROOF_JSON SEPARATE_PUBLIC_ROOTS_JSON');console.log(JSON.stringify(verifyProof(JSON.parse(readFileSync(process.argv[2],'utf8')),JSON.parse(readFileSync(process.argv[3],'utf8'))),null,2));}
 catch(e){console.error(JSON.stringify({status:'REJECTED',code:e.message}));process.exitCode=1;}
}
