import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ROOT,verifyPackage} from '../verify-package.mjs';
import {wireFixture,submit} from '../runtime/test/protected-broker/authorization-fixture.mjs';

for(const atConsume of [false,true])test('owner revocation '+(atConsume?'during witness consume':'before submit')+' prevents child execution',async()=>{
 await wireFixture(async({gate,decision,transport,call,args})=>{
  if(!atConsume)gate.revoke(decision.payload.nonce);
  const result=await submit(call,args);
  assert.notEqual(result.state,'FINISHED');assert.equal(transport.spawned,0);
 },{revokeAtConsume:atConsume});
});
test('lost witness acknowledgement never starts or retries a child',async()=>{
 await wireFixture(async({transport,call,args,spent})=>{
  const result=await submit(call,args);assert.notEqual(result.state,'FINISHED');
  await call('/submit',args);assert.equal(transport.spawned,0);assert.equal(spent.size,1);
 },{loseAck:true});
});
for(const core of ['eafd75c9243c12657255564cabdf3642b0ac8dbe','b2a40653b86983bc3bfa0b0829eea250abbbe9f5','2df6394bebd4e514df80e531f772be5929f2a891'])test('reject stale or downgraded Core pin '+core,async()=>{
 const dir=await mkdtemp(join(tmpdir(),'p0-stale-pin-'));
 try{await cp(ROOT,dir,{recursive:true,filter:p=>!p.endsWith('/node_modules')});const path=join(dir,'source-pins.json'),pins=JSON.parse(await readFile(path,'utf8'));pins.core_candidate=core;await writeFile(path,JSON.stringify(pins));await assert.rejects(verifyPackage(dir));}finally{await rm(dir,{recursive:true,force:true});}
});
