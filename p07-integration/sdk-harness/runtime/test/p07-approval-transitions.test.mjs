import test from 'node:test';
import assert from 'node:assert/strict';
import {authorityDB,inventory,sample,insert,changed} from './p06/immutability-fixture.mjs';
for(const engine of ['sqlite','d1'])for(const table of ['gpt_p31_approvals','gpt_p33_source_approvals'])test('P07 '+engine+' '+table+' UPDATE OR REPLACE cannot erase another approval; consumption stays legal',async()=>{
 const f=await authorityDB(engine);
 try{
  const meta=await inventory(f.db,table),first={...sample(meta),used_at:null},second={...changed(first,meta),used_at:null};
  await insert(f.db,table,first);await insert(f.db,table,second);
  const sql='UPDATE OR REPLACE '+table+' SET request_id=? WHERE id=?';
  let denied;try{await f.db.run(sql,[first.request_id,second.id]);}catch(e){denied=e;}
  assert.equal((await f.db.all('SELECT count(*) n FROM '+table))[0].n,2);
  assert.match(denied?.message??'',/immutable/);
  for(const column of meta.columns.filter(c=>c.name!=='used_at')){
   const name=column.name;
   await assert.rejects(f.db.run('UPDATE '+table+' SET "'+name+'"=? WHERE id=?',[typeof first[name]==='number'?first[name]+99:'synthetic_changed',first.id]),/immutable/);
  }
  const used='2026-10-29T13:00:00Z';
  await f.db.run('UPDATE '+table+' SET used_at=? WHERE id=?',[used,first.id]);
  await f.db.run('UPDATE '+table+' SET used_at=? WHERE id=?',[used,first.id]);
  await assert.rejects(f.db.run('UPDATE '+table+' SET used_at=NULL WHERE id=?',[first.id]),/immutable/);
  assert.equal((await f.db.all('SELECT used_at FROM '+table+" WHERE id='"+first.id+"'"))[0].used_at,used);
 }finally{await f.cleanup();}
});
