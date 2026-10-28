// Local synthetic owner/UI and DB faults only; no production session or data.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {grantFixture,pid,actor,identity} from './execution-grant-fixture.mjs';
import {sourceTool} from '../../worker/sources.mjs';
export {pid,actor};
export async function withSource(fn){await grantFixture(async g=>{
 const sql=await readFile(new URL('../../drizzle/0002_source_import.sql',import.meta.url),'utf8');await g.db.batch(sql.split('--> statement-breakpoint').filter(s=>s.trim()).map(s=>g.db.prepare(s)));
 const env={...g.env,GPT_MAX_SOURCE_ALLOWLIST:JSON.stringify({[pid]:['https://example.test/synthetic-source']})};
 const args={phase:'prepare',project_id:pid,base_revision:12,sources:[{title:'Synthetic public source',url:'https://example.test/synthetic-source',content:'Public source-write outcome fixture.',captured_at:'2026-10-28T00:00:00Z',version:'fixture-v1',valid_until:null}],idempotency_key:'synthetic_source_prepare_once'};
 const prepare=(db=g.db,extra={})=>sourceTool(db,actor,'source_import',{...args,...extra},g.uid(),{...env,DB:db});
 const commit=(p,db=g.db,key='synthetic_source_commit_once')=>sourceTool(db,actor,'source_import',{phase:'commit',project_id:pid,proposal_id:p.proposal_id,idempotency_key:key},g.uid(),{...env,DB:db});
 async function review(p,auto=false){const path=p.approval_url.replace('&save=1',auto?'&save=1':''),r=await g.request(path,{},env),html=await r.text();assert.equal(r.status,200);const form=Object.fromEntries([...html.matchAll(/name="([^"]+)" value="([^"]*)"/g)].map(x=>[x[1],x[2]]));return {form,cookie:r.headers.get('set-cookie').split(';')[0]};}
 const confirm=(v,db=g.db)=>g.request('/sources/approve',{method:'POST',headers:{...identity,...g.navigation,cookie:v.cookie},body:new URLSearchParams(v.form)},{...env,DB:db});
 await fn({g,env,args,prepare,commit,review,confirm});
});}
export function faultDB(db,table,{after=false,readbackFails=false,receiptFails=false,acknowledged=false,auditFails=false,message='synthetic_transport_unknown'}={}){
 const entries=new WeakMap(),stats={writes:0};
 function wrap(raw,sql){const proxy=new Proxy(raw,{get(t,k){if(k==='bind')return (...a)=>wrap(raw.bind(...a),sql);if(k==='run')return async()=>{if(auditFails&&stats.writes&&sql.startsWith('INSERT INTO gpt_p2_audit'))throw Error('synthetic_audit_unavailable');if(sql.startsWith('INSERT INTO '+table)){stats.writes++;let result;if(after||acknowledged)result=await raw.run();if(acknowledged)return result;throw Error(message);}return raw.run();};if(k==='first')return async(...a)=>{if(stats.writes&&((readbackFails&&sql.startsWith('SELECT * FROM '+table))||(receiptFails&&sql.startsWith('SELECT record FROM gpt_p33_source_proposals'))))throw Error('synthetic_readback_unavailable');return raw.first(...a);};const v=Reflect.get(t,k);return typeof v==='function'?v.bind(t):v;}});entries.set(proxy,{raw,sql});return proxy;}
 return {stats,prepare:sql=>wrap(db.prepare(sql),sql),async batch(stmts){const list=stmts.map(s=>entries.get(s)||{raw:s,sql:''});if(list.some(s=>s.sql.startsWith('INSERT INTO '+table))){stats.writes++;let result;if(after||acknowledged)result=await db.batch(list.map(s=>s.raw));if(acknowledged)return result;throw Error(message);}return db.batch(list.map(s=>s.raw));}};
}
