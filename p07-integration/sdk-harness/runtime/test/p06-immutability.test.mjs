import test from 'node:test';
import assert from 'node:assert/strict';
import {authorityDB,hostDB,inventory,sample,insert,changed,d1Tables} from './p06/immutability-fixture.mjs';
async function exercise(t,db,table,{mutable=false}={}){
 const meta=await inventory(db,table),row=sample(meta);
 if(table==='gpt_p2_check_receipts')await db.run('INSERT INTO gpt_p2_audit VALUES(?,?,?,?,?,?)',[row.request_id,row.actor_id,row.project_id,'synthetic_fixture','ok','2026-10-29']);
 await insert(db,table,row);
 const beforeCount=(await db.all('SELECT count(*) n FROM "'+table+'"'))[0].n;
 if(!mutable){
  const field=meta.columns.find(c=>!meta.keys.flat().includes(c.name))?.name??meta.columns[0].name;
  await t.test(table+' UPDATE denied',async()=>assert.rejects(db.run('UPDATE "'+table+'" SET "'+field+'"=?',[field==='intent'?'changed intent':'synthetic_mutation'])));
  await t.test(table+' DELETE denied',async()=>assert.rejects(db.run('DELETE FROM "'+table+'"')));
 }
 for(const fields of meta.keys)await t.test(table+' REPLACE conflict '+fields.join('+'),async()=>{
  const replacement=changed(row,meta,fields);let accepted=false;
  try{await insert(db,table,replacement,true);accepted=true;}catch{}
  if(accepted)await insert(db,table,row,true); // Original vulnerable baseline only; restore fixture for next probe.
  assert.equal(accepted,false,'REPLACE must be denied independently of DELETE triggers');
 });
 await t.test(table+' ordinary INSERT works',async()=>{
  const next=changed(row,meta);
  if(table==='gpt_p2_check_receipts')await db.run('INSERT INTO gpt_p2_audit VALUES(?,?,?,?,?,?)',[next.request_id,next.actor_id,next.project_id,'synthetic_fixture','ok','2026-10-29']);
  await insert(db,table,next);assert.equal((await db.all('SELECT count(*) n FROM "'+table+'"'))[0].n,beforeCount+1);
 });
}
for(const engine of ['sqlite','d1'])test('FIX-01 '+engine+' every immutable PK/UNIQUE rejects REPLACE',async t=>{
 const f=await authorityDB(engine);try{for(const table of d1Tables)await exercise(t,f.db,table,{mutable:table.endsWith('_approvals')});}finally{await f.cleanup();}
});
for(const [kind,tables] of [['store',['events','entries']],['anchor',['spent','results','requests','events']],['owner',['decisions','owner_proofs','owner_starts']]])test('FIX-01 host '+kind+' insert guards work with recursive_triggers OFF',async t=>{
 const f=hostDB(kind);try{await t.test('recursive triggers defense in depth',()=>assert.equal(f.host.db.prepare('PRAGMA recursive_triggers').get().recursive_triggers,1));await f.db.exec('PRAGMA recursive_triggers=OFF');for(const table of tables)await exercise(t,f.db,table,{mutable:table==='entries'});}finally{f.cleanup();}
});
