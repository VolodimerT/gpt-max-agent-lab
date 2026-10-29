import test from 'node:test';
import assert from 'node:assert/strict';
import {commitFailure} from '../worker/write-failure.mjs';
import {withSource,faultDB} from './fixtures/source-write-outcome-fixture.mjs';
const retry='status_readback_only_no_automatic_write_retry';
for(const message of ['transport lost after commit; constraint status unknown','UNIQUE response unavailable after write','remote immutable_storage temporarily unavailable','source_head_changed readback unavailable'])test('P07 ambiguous adapter message remains unknown: '+message,()=>{
 const f=commitFailure(Error(message));assert.equal(f.status,503);assert.equal(f.retry_policy,retry);
});
for(const [message,code]of [['source_head_changed','source_head_changed'],['D1_ERROR: source_revision_changed: SQLITE_CONSTRAINT','source_revision_changed'],['commit_approval_or_stale_revision','approval_or_revision_denied'],['D1_ERROR: approval_binding_or_expiry: SQLITE_CONSTRAINT','approval_or_revision_denied'],['immutable_replace','write_integrity_denied'],['D1_ERROR: source_commit_approval_or_stale_revision: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_TRIGGER)','approval_or_revision_denied']])test('P07 exact known denial remains409: '+message,()=>assert.equal(commitFailure(Error(message)).code,code));
for(const phase of ['prepare','commit'])test('P07 '+phase+' lost acknowledgement plus ambiguous constraint and unavailable readback stays503',async()=>withSource(async({g,prepare,commit,review,confirm})=>{
 let p;if(phase==='commit'){p=await prepare();assert.equal((await confirm(await review(p))).status,200);}
 const table=phase==='prepare'?'gpt_p33_source_proposals':'gpt_p33_source_changes';
 const db=faultDB(g.db,table,{after:true,readbackFails:true,message:'transport constraint status unknown after commit'});
 await assert.rejects(phase==='prepare'?prepare(db):commit(p,db),e=>e.status===503&&e.retry_policy===retry);
 assert.equal(db.stats.writes,1);
 assert.equal((await g.db.prepare('SELECT count(*) n FROM '+table).first()).n,1);
}));
