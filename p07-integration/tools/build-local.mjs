// Deterministic in-memory Worker bundle check. No Site metadata, saving or deployment.
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const require=createRequire(new URL('../core/package.json',import.meta.url)),esbuild=require('esbuild');
const options={absWorkingDir:fileURLToPath(new URL('../core/',import.meta.url)),entryPoints:[fileURLToPath(new URL('../core/worker/index.js',import.meta.url))],bundle:true,format:'esm',platform:'browser',target:'es2022',write:false,logLevel:'silent'};
const one=await esbuild.build(options),two=await esbuild.build(options),digest=x=>createHash('sha256').update(x).digest('hex');
const first=one.outputFiles[0].contents,second=two.outputFiles[0].contents;
if(!Buffer.from(first).equals(Buffer.from(second)))throw Error('Worker build bytes differ');
console.log(JSON.stringify({scope:'local in-memory Worker bundle only; not original full Core release build/deployment',esbuild_version:esbuild.version,builds:2,byte_identical:true,sha256:digest(first),bytes:first.length,source_release_attestation_updated:false,production_changed:false},null,2));
