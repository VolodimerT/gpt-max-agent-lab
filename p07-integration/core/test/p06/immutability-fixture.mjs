// Local SQL mutation fixtures, not production data or a DDL-admin security claim.
import {DatabaseSync} from 'node:sqlite';
import {Miniflare} from 'miniflare';
import {readFile} from 'node:fs/promises';
import {generateKeyPairSync} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Store} from '../../experimental/protected-execution/store.mjs';
import {RecoveryAnchor} from '../../experimental/protected-execution/recovery.mjs';
import {OwnerConfirmation} from '../../experimental/protected-execution/owner-confirmation.mjs';
import {installSyntheticAuthorityFence} from '../../experimental/protected-execution/authority-fence.mjs';
const quote=s=>'"'+s.replaceAll('"','""')+'"';
export const d1Tables=['gpt_p31_memory_revisions','gpt_p31_proposals','gpt_p31_source_revisions','gpt_p31_changes','gpt_p33_source_proposals','gpt_p33_source_changes','gpt_p33_source_events','gpt_p2_check_receipts','gpt_p2_audit','gpt_synthetic_execution_fences','gpt_synthetic_execution_results','gpt_p31_approvals','gpt_p33_source_approvals'];
export async function authorityDB(engine){
 let cleanup,db;
 if(engine==='sqlite'){const raw=new DatabaseSync(':memory:');db={all:async sql=>raw.prepare(sql).all(),run:async(sql,values=[])=>raw.prepare(sql).run(...values),exec:async sql=>raw.exec(sql)};cleanup=()=>raw.close();}
 else{const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("synthetic");}}',compatibilityDate:'2026-07-30',d1Databases:{DB:'p06-synthetic-immutability'},cf:false});const raw=await mf.getD1Database('DB');db={all:async sql=>(await raw.prepare(sql).all()).results,run:(sql,values=[])=>raw.prepare(sql).bind(...values).run(),exec:sql=>raw.prepare(sql).run()};cleanup=()=>mf.dispose();}
 const schemas=await Promise.all(['0000_p2_native.sql','0001_controlled_memory.sql','0002_source_import.sql','0003_check_receipts.sql','0004_security_audit.sql','0005_replace_guards.sql'].map(n=>readFile(new URL('../../drizzle/'+n,import.meta.url),'utf8').catch(e=>{if(n==='0005_replace_guards.sql'&&e.code==='ENOENT')return '';throw e;})));
 // Isolate immutability from business authorization/apply triggers; full tests retain them.
 for(const sql of schemas.flatMap(s=>s.split('--> statement-breakpoint')).filter(s=>s.trim()&&!/^\s*CREATE TRIGGER (?:p31_|p33_)(?:approval_gate|approval_created|commit_gate|commit_apply)\b|^\s*CREATE TRIGGER check_receipt_scope\b/.test(s)))await db.exec(sql);
 const ddl={prepare:sql=>({run:()=>db.exec(sql)}),async batch(items){for(const item of items)await item.run();}};
 await installSyntheticAuthorityFence(ddl,'synthetic-grant-owner','1'.repeat(32),{syntheticFixture:true});
 if(engine==='sqlite')await db.exec('PRAGMA recursive_triggers=OFF');
 await db.run('INSERT INTO gpt_p2_snapshots VALUES(?,?,?,?,?)',['base-snapshot','synthetic-grant-owner','{}','0'.repeat(64),'2026-10-29']);
 await db.run('INSERT INTO gpt_p2_projects VALUES(?,?,?)',['1'.repeat(32),'synthetic-grant-owner','base-snapshot']);
 return {db,cleanup};
}
export function hostDB(kind){
 const root=mkdtempSync(join(tmpdir(),'gptmax-p06-immutable-'));
 const host=kind==='store'?new Store(join(root,'host.sqlite')):kind==='anchor'?new RecoveryAnchor(join(root,'anchor.sqlite'),'synthetic-grant-owner','1'.repeat(32),{syntheticFixture:true}):new OwnerConfirmation(join(root,'owner.sqlite'),generateKeyPairSync('ed25519').publicKey);
 const db={all:async sql=>host.db.prepare(sql).all(),run:async(sql,values=[])=>host.db.prepare(sql).run(...values),exec:async sql=>host.db.exec(sql)};
 return {host,db,cleanup(){host.close();rmSync(root,{recursive:true,force:true});}};
}
export async function inventory(db,table){
 const columns=await db.all('PRAGMA table_info('+quote(table)+')'),indexes=await db.all('PRAGMA index_list('+quote(table)+')');
 const keys=[];const primary=columns.filter(c=>c.pk).sort((a,b)=>a.pk-b.pk).map(c=>c.name);if(primary.length)keys.push(primary);
 for(const i of indexes.filter(i=>i.unique)){const fields=(await db.all('PRAGMA index_info('+quote(i.name)+')')).map(c=>c.name);if(!keys.some(k=>JSON.stringify(k)===JSON.stringify(fields)))keys.push(fields);}
 return {table,columns,keys,triggers:await db.all("SELECT name,sql FROM sqlite_master WHERE type='trigger' AND tbl_name='"+table+"'")};
}
export function sample(meta){return Object.fromEntries(meta.columns.map(c=>[c.name,c.name==='project_id'?'1'.repeat(32):c.name==='actor_id'?'synthetic-grant-owner':c.name==='state'?'PENDING':c.name==='record'||c.name==='body'?'{}':/INT/i.test(c.type)?100:'synthetic_'+meta.table+'_'+c.name]));}
export async function insert(db,table,row,replace=false){const keys=Object.keys(row);return db.run('INSERT '+(replace?'OR REPLACE ':'')+'INTO '+quote(table)+'('+keys.map(quote).join(',')+') VALUES('+keys.map(()=>'?').join(',')+')',Object.values(row));}
export function changed(row,meta,keep=[]){const out={...row};for(const field of new Set(meta.keys.flat()))if(!keep.includes(field)&&field!=='project_id')out[field]=typeof out[field]==='number'?out[field]+1:out[field]+'_fresh';return out;}
