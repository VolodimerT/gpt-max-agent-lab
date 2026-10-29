import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,cp,readFile,writeFile,rm,mkdir,symlink,unlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {ROOT,verifyPackage} from '../verify-package.mjs';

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
   if(code){assert.notEqual(r.status,0);assert.ok(!r.stdout.includes('PASS_PARTIAL_SOURCE_PIPELINE'));assert.ok(r.stderr.includes(code),r.stderr);}
   else{assert.equal(r.status,0,r.stderr);assert.equal(JSON.parse(r.stdout).status,'PASS_PARTIAL_SOURCE_PIPELINE');}
  }
 }finally{await rm(dir,{recursive:true,force:true});}
}
async function alterPins(root,fn){const path=join(root,'source-pins.json'),pins=JSON.parse(await readFile(path,'utf8'));fn(pins);await writeFile(path,JSON.stringify(pins));}
test('source verifier validates original bytes with normal, -O and PYTHONOPTIMIZE interpreters',()=>check(async()=>{}));
test('optimized source verifier rejects runtime byte tampering',()=>check(async root=>{const path=join(root,'runtime/worker/sources.mjs');await writeFile(path,(await readFile(path,'utf8'))+'\n// synthetic tamper\n');},'runtime_source_bytes:'));
test('optimized source verifier rejects mismatched archive digest',()=>check(root=>alterPins(root,p=>p.source_provenance.candidate_archive_sha256='0'.repeat(64)),'candidate_archive_hash'));
test('optimized source verifier rejects stale candidate commit',()=>check(root=>alterPins(root,p=>p.core_candidate='b2a40653b86983bc3bfa0b0829eea250abbbe9f5'),'candidate_commit'));
test('source verifier cannot silently skip a runtime entry missing Core provenance',()=>check(root=>alterPins(root,p=>delete p.files['runtime/worker/sources.mjs'].core_path),'runtime_core_path:'));
test('both verifiers reject empty runtime manifest',()=>check(async root=>{await alterPins(root,p=>p.files={});await assert.rejects(verifyPackage(root),/package_extra_runtime/);},'runtime_manifest_closure'));
test('both verifiers reject one omitted runtime pin',()=>check(async root=>{await alterPins(root,p=>delete p.files['runtime/worker/sources.mjs']);await assert.rejects(verifyPackage(root),/package_extra_runtime/);},'runtime_manifest_closure'));
test('source verifier rejects removal of both runtime file and pin',()=>check(async root=>{await alterPins(root,p=>delete p.files['runtime/worker/sources.mjs']);await unlink(join(root,'runtime/worker/sources.mjs'));},'runtime_manifest_closure'));
test('both verifiers reject an unlisted runtime import',()=>check(async root=>{await writeFile(join(root,'runtime/worker/unlisted.mjs'),'// synthetic');await assert.rejects(verifyPackage(root),/package_extra_runtime/);},'runtime_disk_closure'));
test('both verifiers reject runtime symlink aliases',()=>check(async root=>{const path=join(root,'runtime/worker/sources.mjs');await unlink(path);await symlink(join(ROOT,'runtime/worker/sources.mjs'),path);await assert.rejects(verifyPackage(root),/package_symlink/);},'runtime_symlink'));
test('source verifier rejects alternate archive path even with matching bytes',()=>check(root=>alterPins(root,p=>p.source_provenance.candidate_archive_path='p0-security-remediation/../p0-security-remediation/GPT-MAX-P1-SOURCE-WRITE-REVIEW-2026-10-28.zip'),'candidate_archive_path'));
test('source verifier rejects substituted candidate manifest digest',()=>check(root=>alterPins(root,p=>p.source_provenance.candidate_manifest_sha256='0'.repeat(64)),'candidate_manifest_hash'));
test('source verifier rejects altered historical SDK source archive',()=>check(async root=>{const path=resolve(root,'../p0-security-remediation/GPT-MAX-P0-SDK-HARNESS-SOURCE-2026-10-28.zip');await writeFile(path,Buffer.concat([await readFile(path),Buffer.from('synthetic archive tamper')]));},'historical_archive_hash'));
