import {readFile,readdir,lstat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import assert from 'node:assert/strict';
export const ROOT=fileURLToPath(new URL('.',import.meta.url));
export const canonical=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
export const sha=x=>createHash('sha256').update(typeof x==='string'||Buffer.isBuffer(x)?x:canonical(x)).digest('hex');
export async function verifyPackage(root=ROOT){
 const pins=JSON.parse(await readFile(join(root,'source-pins.json'),'utf8'));
 assert.equal(pins.core_candidate,'2df6394bebd4e514df80e531f772be5929f2a891');
 for(const [path,pin]of Object.entries(pins.files)){
  assert.match(path,/^[A-Za-z0-9][A-Za-z0-9_./-]*$/);assert.ok(!path.split('/').includes('..'));
  let current=root;for(const part of path.split('/')){current=join(current,part);assert.ok(!(await lstat(current)).isSymbolicLink(),'package_symlink');}
  const bytes=await readFile(current);assert.equal(sha(bytes),pin.sha256,'package_source_bytes:'+path);
  assert.equal(createHash('sha1').update(Buffer.from('blob '+bytes.length+'\0')).update(bytes).digest('hex'),pin.git_blob,'package_blob');
 }
 async function walk(path){const out=[];for(const e of await readdir(join(root,path),{withFileTypes:true})){assert.ok(!e.isSymbolicLink()&&(e.isDirectory()||e.isFile()),'package_source_type');const p=path+'/'+e.name;if(e.isDirectory())out.push(...await walk(p));else out.push(p);}return out;}
 assert.deepEqual((await walk('runtime')).sort(),Object.keys(pins.files).filter(p=>p.startsWith('runtime/')).sort(),'package_extra_runtime');return pins;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){await verifyPackage();console.log('PASS_PACKAGE_SOURCE_BYTES');}
