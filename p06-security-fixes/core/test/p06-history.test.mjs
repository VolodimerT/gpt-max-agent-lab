import test from 'node:test';
import assert from 'node:assert/strict';
import {secretLike} from '../worker/data-guard.mjs';
import {exportHistory,restoreHistory} from '../worker/p31.mjs';
import {canonical,sha} from '../worker/index.js';
import {grantFixture,isolatedGrantRestore,pid,actor} from './fixtures/execution-grant-fixture.mjs';
import {seedSafeChanges} from './p06/history-fixture.mjs';
test('FIX-02 thousands of safe SHA256 UUID and idempotency tokens are not secrets',()=>{
 const text=Array.from({length:6000},(_,i)=>`${i.toString(16).padStart(64,'0')} ${crypto.randomUUID()} fixture_change_${i.toString().padStart(32,'0')}`).join('\n');
 assert.equal(secretLike(text),false);
});
test('FIX-02 510 real SQL-gated synthetic changes export and restore without false secret denial',async()=>grantFixture(async g=>{
 await seedSafeChanges(g);const history=await exportHistory(g.db,actor,pid);
 assert.equal(history.counts.changes,510);assert.ok(JSON.stringify(history).length<2097152);
 await isolatedGrantRestore(history,async(db,result)=>{
  assert.equal(result.approvals_reauthorisation_required,true);
  assert.equal((await db.prepare('SELECT count(*) n FROM gpt_p31_changes').first()).n,510);
  assert.equal((await db.prepare('SELECT count(*) n FROM gpt_p31_csrf').first()).n,0);
  assert.notEqual((await db.prepare('SELECT epoch FROM gpt_p31_epochs WHERE project_id=?').bind(pid).first()).epoch,(await g.db.prepare('SELECT epoch FROM gpt_p31_epochs WHERE project_id=?').bind(pid).first()).epoch);
 });
 const bad=structuredClone(history);bad.legacy.audit[0].event='AKIA'+'X'.repeat(16);
 await assert.rejects(restoreHistory(g.db,bad,await sha(canonical(bad))),/history_secret_restore_blocked/);
 const secretRecord=canonical({title:'Synthetic legacy credential',body:'AKIA'+'X'.repeat(16),source_ids:[],source_pins:[],created_at:new Date().toISOString(),valid_until:null});
 await g.db.prepare('INSERT INTO gpt_p31_proposals VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(g.uid(),actor,pid,g.uid(),522,0,secretRecord,await sha(secretRecord),await sha('synthetic_secret_probe'),g.uid(),new Date().toISOString(),new Date(Date.now()+60000).toISOString(),null).run();
 await assert.rejects(exportHistory(g.db,actor,pid),/history_secret_export_blocked/);
}));
test('FIX-02 known secret late in a large input is blocked; existing encoding and split detection retained',()=>{
 const safe='a'.repeat(64)+' ',large=safe.repeat(5000),token='AKIA'+'X'.repeat(16),b=s=>Buffer.from(s).toString('base64');
 for(const value of [large+token,large+b(token),large+b(b(token)),large+[...b(token)].map(c=>'%'+c.charCodeAt(0).toString(16)).join(''),large+b('AKIA'+'X'.repeat(11))+' '+b('        '+'X'.repeat(5)+'        ')])assert.equal(secretLike(value),true);
});
test('FIX-02 malformed or oversized history fails before hashing/restoring, with bounded failure',async()=>{
 const huge={body:'public '.repeat(700000)};
 await assert.rejects(restoreHistory({},huge,'0'.repeat(64)),e=>e.status===413&&e.message!=='history_secret_restore_blocked');
 const cyclic={};cyclic.self=cyclic;
 await assert.rejects(restoreHistory({},cyclic,'0'.repeat(64)),e=>e.status===400);
});
