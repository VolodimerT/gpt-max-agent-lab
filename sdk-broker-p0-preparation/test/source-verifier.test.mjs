import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,cp,readFile,writeFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {ROOT} from '../verify-package.mjs';

const modes=[{args:[],optimization:'0'},{args:['-O'],optimization:'0'},{args:[],optimization:'1'}];
async function check(mutate,code){
 const dir=await mkdtemp(join(tmpdir(),'p0-source-verifier-')),root=join(dir,'package');
 try{
  await cp(ROOT,root,{recursive:true,filter:p=>!p.endsWith('/node_modules')});
  const archives=join(dir,'p0-security-remediation');await mkdir(archives);
  for(const name of ['GPT-MAX-P1-SOURCE-WRITE-REVIEW-2026-10-28.zip','GPT-MAX-P0-SDK-HARNESS-SOURCE-2026-10-28.zip'])await cp(resolve(ROOT,'../p0-security-remediation',name),join(archives,name));
  await mutate(root);
  for(const mode of modes){
   const r=spawnSync('python3',[...mode.args,'verify-source.py'],{cwd:root,env:{...process.env,PYTHONOPTIMIZE:mode.optimization},encoding:'utf8'});
   assert.ifError(r.error);assert.equal(r.signal,null);
   if(code){assert.notEqual(r.status,0);assert.ok(!r.stdout.includes('PASS_ARCHIVE_SOURCE_BYTES'));assert.ok(r.stderr.includes(code),r.stderr);}
   else{assert.equal(r.status,0,r.stderr);assert.equal(JSON.parse(r.stdout).status,'PASS_ARCHIVE_SOURCE_BYTES');}
  }
 }finally{await rm(dir,{recursive:true,force:true});}
}
async function alterPins(root,fn){const path=join(root,'source-pins.json'),pins=JSON.parse(await readFile(path,'utf8'));fn(pins);await writeFile(path,JSON.stringify(pins));}
test('source verifier validates original bytes with normal, -O and PYTHONOPTIMIZE interpreters',()=>check(async()=>{}));
test('optimized source verifier rejects runtime byte tampering',()=>check(async root=>{const path=join(root,'runtime/worker/sources.mjs');await writeFile(path,(await readFile(path,'utf8'))+'\n// synthetic tamper\n');},'runtime_source_bytes:'));
test('optimized source verifier rejects mismatched archive digest',()=>check(root=>alterPins(root,p=>p.source_provenance.candidate_archive_sha256='0'.repeat(64)),'candidate_archive_hash'));
test('optimized source verifier rejects stale candidate commit',()=>check(root=>alterPins(root,p=>p.core_candidate='b2a40653b86983bc3bfa0b0829eea250abbbe9f5'),'candidate_commit'));
test('source verifier cannot silently skip a runtime entry missing Core provenance',()=>check(root=>alterPins(root,p=>delete p.files['runtime/worker/sources.mjs'].core_path),'runtime_core_path:'));
