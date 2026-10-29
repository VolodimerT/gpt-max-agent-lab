import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,cp,readFile,writeFile,rm,unlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {ROOT,verifyPackage,sha} from '../verify-package.mjs';
async function copy(fn){
 const dir=await mkdtemp(join(tmpdir(),'p07-provenance-'));try{
  const h=join(dir,'harness');await cp(ROOT,h,{recursive:true,filter:p=>!p.endsWith('/node_modules')});
  await cp(join(ROOT,'../p0-security-remediation'),join(dir,'p0-security-remediation'),{recursive:true});
  await fn(h);
 }finally{await rm(dir,{recursive:true,force:true});}
}
for(const file of ['pr13.delta.patch','p07.delta.patch','pr13-source-pins.json'])test('P07 all Python modes reject modified reviewed '+file,()=>copy(async root=>{
 const path=join(root,'provenance',file);await writeFile(path,Buffer.concat([await readFile(path),Buffer.from('\n ')]));
 for(const mode of [[],['-O']]){const r=spawnSync('python3',[...mode,'verify-source.py'],{cwd:root,encoding:'utf8'});assert.ifError(r.error);assert.equal(r.signal,null);assert.notEqual(r.status,0);assert.match(r.stderr,/reviewed_provenance/);}
 const r=spawnSync('python3',['verify-source.py'],{cwd:root,env:{...process.env,PYTHONOPTIMIZE:'1'},encoding:'utf8'});assert.ifError(r.error);assert.equal(r.signal,null);assert.notEqual(r.status,0);assert.match(r.stderr,/reviewed_provenance/);
}));
test('P07 Node also rejects removing both runtime source and manifest entry',()=>copy(async root=>{
 const file='runtime/worker/sources.mjs',path=join(root,'source-pins.json'),pins=JSON.parse(await readFile(path));delete pins.files[file];await unlink(join(root,file));await writeFile(path,JSON.stringify(pins));await assert.rejects(verifyPackage(root),/package_extra_runtime/);
}));
test('P07 Node rejects coordinated runtime byte and mutable manifest substitution',()=>copy(async root=>{
 const file='runtime/worker/sources.mjs',path=join(root,'source-pins.json'),pins=JSON.parse(await readFile(path));
 const data=Buffer.concat([await readFile(join(root,file)),Buffer.from('\n// synthetic tamper')]);await writeFile(join(root,file),data);pins.files[file].sha256=sha(data);await writeFile(path,JSON.stringify(pins));await assert.rejects(verifyPackage(root),/reviewed_runtime_bytes/);
}));
test('P07 partial closure cannot be relabelled a full verified Core',()=>copy(async root=>{
 const path=join(root,'source-pins.json'),pins=JSON.parse(await readFile(path));pins.full_core_git_verified=true;await writeFile(path,JSON.stringify(pins));await assert.rejects(verifyPackage(root),/partial_source_boundary/);
}));
