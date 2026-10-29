import test from 'node:test';
import assert from 'node:assert/strict';
import {hostDB} from './p06/immutability-fixture.mjs';
test('P07 host Store UPDATE OR REPLACE cannot erase a capability through identity keys; save stays legal',async()=>{
 const f=hostDB('store');try{
  f.host.db.exec('PRAGMA recursive_triggers=OFF');
  f.host.insert('a'.repeat(32),'identity-a','request-a',{state:'ISSUED'});
  f.host.insert('b'.repeat(32),'identity-b','request-b',{state:'ISSUED'});
  for(const [column,value]of [['id','a'.repeat(32)],['identity','identity-a'],['request_key','request-a']]){
   let denied;try{f.host.db.prepare('UPDATE OR REPLACE entries SET '+column+'=? WHERE id=?').run(value,'b'.repeat(32));}catch(e){denied=e;}
   assert.equal(f.host.db.prepare('SELECT count(*) n FROM entries').get().n,2);
   assert.match(denied?.message??'',/immutable/);
  }
  f.host.save('b'.repeat(32),{state:'CLAIMED'});assert.equal(f.host.get('b'.repeat(32)).state,'CLAIMED');
 }finally{f.cleanup();}
});
test('P07 host owner decision transition cannot REPLACE a consumed capability belonging to another nonce',async()=>{
 const f=hostDB('owner');try{
  const db=f.host.db;db.exec('PRAGMA recursive_triggers=OFF');
  const add=db.prepare('INSERT INTO decisions VALUES(?,?,?,?,?,?,?)');
  add.run('nonce-one','{}',Date.now()+60000,'CONSUMED','a'.repeat(32),'1'.repeat(64),'public-key-pin');
  add.run('nonce-two','{}',Date.now()+60000,'PENDING',null,null,'public-key-pin');
  let denied;try{db.prepare("UPDATE OR REPLACE decisions SET state='CONSUMED',capability_id=?,decision_hash=? WHERE nonce='nonce-two'").run('a'.repeat(32),'2'.repeat(64));}catch(e){denied=e;}
  assert.equal(db.prepare('SELECT count(*) n FROM decisions').get().n,2);
  assert.match(denied?.message??'',/immutable/);
  db.prepare("UPDATE decisions SET state='CONSUMED',capability_id=?,decision_hash=? WHERE nonce='nonce-two'").run('b'.repeat(32),'2'.repeat(64));
  db.prepare("UPDATE decisions SET state='REVOKED' WHERE nonce='nonce-two'").run();
  assert.equal(db.prepare("SELECT state FROM decisions WHERE nonce='nonce-two'").get().state,'REVOKED');
 }finally{f.cleanup();}
});
