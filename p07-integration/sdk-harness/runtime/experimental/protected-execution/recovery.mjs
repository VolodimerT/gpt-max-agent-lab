// Synthetic recovery profile. The Anchor is deliberately OUTSIDE every backup below.
import {DatabaseSync} from 'node:sqlite';
import {createPublicKey} from 'node:crypto';
import {canonical,sha,uid,must,exact,signed,checked,isId,isHash,validateCapability,validateResult,CAP_DOMAIN,RESULT_DOMAIN,RECEIPT_DOMAIN} from './contract.mjs';
import {policyAuthority} from './core-policy.mjs';
import {capDomain,resultDomain,receiptDomain,validateExecutionResult,validateSdkReceipt} from './contract.mjs';
import {authorityFence,installSyntheticAuthorityFence} from './authority-fence.mjs';
import {ContinuityWitness} from './continuity-witness.mjs';
import {exportHistory,restoreHistory} from '../../worker/p31.mjs';
const DOMAIN='GPTMAX_SYNTHETIC_RECOVERY_BACKUP_V1';
const liveStates=new Set(['CLAIMED','RUNNING','DISPATCHING','QUEUED','AWAITING_RECEIPT']);
const fixture=(actor,project,flag)=>must(flag===true&&actor==='synthetic-grant-owner'&&project==='1'.repeat(32),'synthetic_recovery_only');
const row=(db,sql,...args)=>db.prepare(sql).bind(...args);
const stateSQL=`CREATE TABLE IF NOT EXISTS gpt_synthetic_recovery_state(project_id TEXT PRIMARY KEY,actor_id TEXT NOT NULL,store_id TEXT NOT NULL,generation INTEGER NOT NULL,epoch TEXT NOT NULL,backup_hash TEXT)`;
export class RecoveryAnchor {
 constructor(path,actor,project,{syntheticFixture=false,witness=null}={}){
  fixture(actor,project,syntheticFixture);must(witness===null||witness instanceof ContinuityWitness,'witness_required_type');Object.assign(this,{actor,project,witness});this.db=new DatabaseSync(path,{timeout:5000});
  this.db.exec(`PRAGMA recursive_triggers=ON;PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;
   CREATE TABLE IF NOT EXISTS state(id INTEGER PRIMARY KEY CHECK(id=1),body TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS spent(identity TEXT PRIMARY KEY,body TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS results(capability_id TEXT PRIMARY KEY,body TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS requests(request_key TEXT PRIMARY KEY,backup_hash TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS events(sequence INTEGER PRIMARY KEY,body TEXT NOT NULL,previous TEXT NOT NULL,hash TEXT NOT NULL);
   CREATE TRIGGER IF NOT EXISTS spent_update BEFORE UPDATE ON spent BEGIN SELECT RAISE(ABORT,'immutable_spent'); END;
   CREATE TRIGGER IF NOT EXISTS spent_delete BEFORE DELETE ON spent BEGIN SELECT RAISE(ABORT,'immutable_spent'); END;
   CREATE TRIGGER IF NOT EXISTS event_update BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT,'immutable_event'); END;
   CREATE TRIGGER IF NOT EXISTS event_delete BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT,'immutable_event'); END;`);
  for(const table of ['results','requests'])for(const operation of ['UPDATE','DELETE'])this.db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_${operation.toLowerCase()} BEFORE ${operation} ON ${table} BEGIN SELECT RAISE(ABORT,'immutable_anchor_record'); END;`);
  for(const [table,key] of [['spent','identity'],['results','capability_id'],['requests','request_key'],['events','sequence']])this.db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_no_replace BEFORE INSERT ON ${table} WHEN EXISTS(SELECT 1 FROM ${table} WHERE ${key}=NEW.${key}) BEGIN SELECT RAISE(ABORT,'immutable_anchor_record'); END;`);
  this.verify();
 }
 close(){this.db.close();}
 tx(fn){this.db.exec('BEGIN IMMEDIATE');try{const r=fn();this.db.exec('COMMIT');return r;}catch(e){this.db.exec('ROLLBACK');throw e;}}
 get(){const r=this.db.prepare('SELECT body FROM state WHERE id=1').get();return r?JSON.parse(r.body):null;}
 put(r){this.db.prepare('INSERT INTO state VALUES(1,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body').run(canonical(r));}
 event(event,detail={}){const p=this.db.prepare('SELECT sequence,hash FROM events ORDER BY sequence DESC LIMIT 1').get(),body=canonical({sequence:(p?.sequence??0)+1,event,...detail}),previous=p?.hash??'0'.repeat(64),hash=sha(previous+'\n'+body);this.db.prepare('INSERT INTO events VALUES(?,?,?,?)').run((p?.sequence??0)+1,body,previous,hash);}
 verify(){let previous='0'.repeat(64),n=0;for(const e of this.db.prepare('SELECT * FROM events ORDER BY sequence').all()){must(e.sequence===++n&&e.previous===previous&&e.hash===sha(previous+'\n'+e.body),'anchor_journal_integrity');previous=e.hash;}return previous;}
 async initialise(db){
  await db.prepare(stateSQL).run();const pin=await row(db,'SELECT * FROM gpt_synthetic_recovery_state WHERE project_id=?',this.project).first(),epoch=await row(db,'SELECT epoch FROM gpt_p31_epochs WHERE project_id=?',this.project).first();must(epoch,'authority_missing');
  let s=this.tx(()=>{let x=this.get();if(!x){must(!pin,'missing_anchor_cannot_bootstrap_from_backup');x={project_id:this.project,actor_id:this.actor,store_id:uid(),generation:1,epoch:epoch.epoch,status:'BOOTSTRAP_PENDING',backup_hash:null,request_key:null};this.put(x);this.event('bootstrap_pending',{store_id:x.store_id});}must(x.project_id===this.project&&x.actor_id===this.actor,'anchor_scope');return x;});
  if(s.status==='BOOTSTRAP_PENDING'){
   must(!pin&&s.epoch===epoch.epoch||pin&&pin.store_id===s.store_id&&pin.generation===1&&pin.epoch===s.epoch,'bootstrap_binding');
   if(!pin)await row(db,'INSERT INTO gpt_synthetic_recovery_state VALUES(?,?,?,?,?,NULL)',this.project,this.actor,s.store_id,1,s.epoch).run();
   s=this.tx(()=>{const x=this.get();must(x.status==='BOOTSTRAP_PENDING'&&x.store_id===s.store_id,'bootstrap_changed');x.status='ACTIVE';this.put(x);this.event('bootstrap_active');return x;});
  }
  await this.assert(db);return s;
 }
 async assert(db){
  const s=this.get();must(s?.status==='ACTIVE'&&s.actor_id===this.actor&&s.project_id===this.project,'recovery_not_active');
  if(this.witness)await this.witness.assertPin(s);
  const p=await row(db,'SELECT r.*,e.epoch AS live_epoch FROM gpt_synthetic_recovery_state r JOIN gpt_p31_epochs e ON e.project_id=r.project_id WHERE r.project_id=?',this.project).first();
  must(p&&p.actor_id===this.actor&&p.store_id===s.store_id&&p.generation===s.generation&&p.epoch===s.epoch&&p.live_epoch===s.epoch,'recovery_generation_mismatch');
  must(canonical(this.get())===canonical(s),'recovery_changed_during_read');return s;
 }
 spend(c,run,lease){return this.tx(()=>{
  const s=this.get();must(s?.status==='ACTIVE'&&s.epoch===c.core_epoch&&s.project_id===c.project_id&&s.actor_id===c.actor_id,'recovery_not_active');
  const identity=sha([c.project_id,c.handoff.execution_identity]),body={capability_id:c.capability_id,run_id:run,lease_id:lease,capability_hash:sha(c),generation:s.generation,epoch:s.epoch};
  must(!this.db.prepare('SELECT identity FROM spent WHERE identity=?').get(identity),'anchor_identity_spent');this.db.prepare('INSERT INTO spent VALUES(?,?)').run(identity,canonical(body));this.event('execution_right_spent',{identity,...body});return body;
 });}
 result(c,run,lease,result){return this.tx(()=>{
  const s=this.get(),identity=sha([c.project_id,c.handoff.execution_identity]),spent=this.db.prepare('SELECT body FROM spent WHERE identity=?').get(identity);must(s?.status==='ACTIVE'&&s.epoch===c.core_epoch&&spent,'recovery_not_active');
  const p=JSON.parse(spent.body);must(p.capability_id===c.capability_id&&p.run_id===run&&p.lease_id===lease&&p.capability_hash===sha(c),'anchor_result_binding');
  const body=canonical({run_id:run,lease_id:lease,result_hash:sha(result)}),old=this.db.prepare('SELECT body FROM results WHERE capability_id=?').get(c.capability_id);
  if(old)must(old.body===body,'anchor_result_conflict');else{this.db.prepare('INSERT INTO results VALUES(?,?)').run(c.capability_id,body);this.event('result_recorded',{capability_id:c.capability_id,result_hash:sha(result)});}return {accepted:true};
 });}
 beginRestore(backup_hash,request_key){return this.tx(()=>{
  must(isHash(backup_hash)&&typeof request_key==='string'&&/^[A-Za-z0-9_-]{16,100}$/.test(request_key),'invalid_restore_request');
  const s=this.get(),prior=this.db.prepare('SELECT backup_hash FROM requests WHERE request_key=?').get(request_key);
  must(s&&s.actor_id===this.actor&&s.project_id===this.project,'anchor_missing');
  if(prior){must(prior.backup_hash===backup_hash&&s.request_key===request_key&&s.backup_hash===backup_hash,'restore_idempotency_conflict');return s;}
  must(s.status==='ACTIVE','recovery_already_pending');this.db.prepare('INSERT INTO requests VALUES(?,?)').run(request_key,backup_hash);s.generation++;s.epoch=uid();s.status='RESTORING';s.backup_hash=backup_hash;s.request_key=request_key;this.put(s);this.event('restore_reserved',{generation:s.generation,epoch:s.epoch,backup_hash,request_key});return s;
 });}
 activate(expected){return this.tx(()=>{const s=this.get();must(canonical(s)===canonical(expected)&&s.status==='RESTORING','restore_activation_conflict');s.status='ACTIVE';this.put(s);this.event('restore_active',{generation:s.generation,epoch:s.epoch,backup_hash:s.backup_hash});return s;});}
}
export function recoveryPolicyAuthority(db,actor,project,env,anchor){
 must(anchor instanceof RecoveryAnchor,'recovery_anchor_required');const base=policyAuthority(db,actor,project,env);
 const read=async id=>{const pin=await anchor.assert(db),s=await base(id);must(s.policy.epoch===pin.epoch,'recovery_policy_reapproval_required');await anchor.assert(db);return s;};
 read.continuityProtected=anchor.witness instanceof ContinuityWitness;
 read.continuityWitnessKey=()=>anchor.witness?.publicKey;
 read.startFence=async(c,run,lease)=>{const pin=await anchor.assert(db),witness_evidence=anchor.witness?await anchor.witness.spend(c,run,lease,pin):null;anchor.spend(c,run,lease);const r=await authorityFence(db,actor,project,{recoveryPin:pin}).start(c,run,lease);await anchor.assert(db);return {...r,...(witness_evidence?{witness_evidence}:{})};};
 read.resultFence=async(c,run,lease,result)=>{const pin=await anchor.assert(db);anchor.result(c,run,lease,result);const r=await authorityFence(db,actor,project,{recoveryPin:pin}).result(c,run,lease,result);await anchor.assert(db);return r;};return read;
}
function hostSnapshot(store){return {entries:store.db.prepare('SELECT * FROM entries ORDER BY id').all(),events:store.db.prepare('SELECT * FROM events ORDER BY seq').all()};}
function validateHost(s,project,actor){
 exact(s,['entries','events']);must(Array.isArray(s.entries)&&Array.isArray(s.events)&&s.entries.length<=1000&&s.events.length<=20000,'host_backup_bound');
 let previous='0'.repeat(64),sequence=0;const ids=new Set(),identities=new Set(),keys=new Set();
 for(const r of s.entries){exact(r,['id','identity','request_key','data']);must(isId(r.id)&&isHash(r.identity)&&typeof r.request_key==='string'&&!ids.has(r.id)&&!identities.has(r.identity)&&!keys.has(r.request_key),'host_backup_binding');const d=JSON.parse(r.data);validateCapability(d.capability?.payload);must(d.capability.payload.capability_id===r.id&&d.capability.payload.project_id===project&&d.capability.payload.actor_id===actor,'host_backup_scope');must(!liveStates.has(d.state),'backup_requires_quiescent_host');ids.add(r.id);identities.add(r.identity);keys.add(r.request_key);}
 for(const e of s.events){exact(e,['seq','entry_id','body','previous','hash']);must(e.seq===++sequence&&ids.has(e.entry_id)&&e.previous===previous&&e.hash===sha(previous+'\n'+e.body),'host_backup_journal');previous=e.hash;}
}
const publicPin=k=>sha((k?.type==='public'?k:createPublicKey(k)).export({type:'spki',format:'pem'}));
function keyPins(trust){must(trust?.coreKey&&trust?.brokerKey,'backup_signing_trust_required');return {core:publicPin(trust.coreKey),broker:publicPin(trust.brokerKey)};}
function verifyHostSignatures(snapshot,trust){
 for(const row of snapshot.entries){const d=JSON.parse(row.data),c=checked(d.capability,trust.coreKey,capDomain(d.capability.payload));validateCapability(c);
  if(d.result)validateExecutionResult(checked(d.result,trust.brokerKey,resultDomain(c)),c,d.run_id,d.lease_id);
  if(d.receipt){const r=checked(d.receipt,trust.coreKey,receiptDomain(c));must(d.result&&r.capability_id===c.capability_id&&r.project_id===c.project_id&&r.task_id===c.task_id&&r.run_id===d.run_id&&r.result_hash===sha(d.result)&&r.task_transition===false,'backup_receipt_binding');if(c.format==='gptmax.execution-capability.v2')validateSdkReceipt(r,c,d.run_id,d.lease_id,d.result);}
 }
}
export async function createRecoveryBackup(db,anchor,coreStore,brokerStore,key,{quiesced=false,coreKey,brokerKey}={}){
 must(quiesced===true,'backup_requires_stopped_hosts');const before=await anchor.assert(db),head=anchor.verify();
 const core_history=await exportHistory(db,anchor.actor,anchor.project),batch=await db.batch([row(db,'SELECT * FROM gpt_synthetic_execution_fences WHERE project_id=? AND actor_id=? ORDER BY capability_id',anchor.project,anchor.actor),row(db,'SELECT r.* FROM gpt_synthetic_execution_results r JOIN gpt_synthetic_execution_fences f ON f.capability_id=r.capability_id WHERE f.project_id=? AND f.actor_id=? ORDER BY r.capability_id',anchor.project,anchor.actor)]);
 const hosts={core:hostSnapshot(coreStore),broker:hostSnapshot(brokerStore)};validateHost(hosts.core,anchor.project,anchor.actor);validateHost(hosts.broker,anchor.project,anchor.actor);
 const trust={coreKey,brokerKey},key_pins=keyPins(trust);verifyHostSignatures(hosts.core,trust);verifyHostSignatures(hosts.broker,trust);
 const after=await anchor.assert(db);must(canonical(before)===canonical(after)&&head===anchor.verify(),'backup_authority_changed');
 const payload={format:'gptmax.synthetic-recovery-backup.v1',actor_id:anchor.actor,project_id:anchor.project,authority_pin:{store_id:before.store_id,generation:before.generation,epoch:before.epoch},core_history,fences:batch[0].results,results:batch[1].results,hosts,key_pins,anchor_included:false,execution_allowed:false,consistency:'caller_stopped_hosts_and_no_observed_anchor_change'};
 must(Buffer.byteLength(canonical(payload))<=4194304,'backup_bound');const out=signed(payload,key,DOMAIN);validateRecoveryBackup(out,createPublicKey(key),anchor.actor,anchor.project,trust);return out;
}
export function validateRecoveryBackup(envelope,key,actor,project,trust){
 const p=checked(envelope,key,DOMAIN);exact(p,['format','actor_id','project_id','authority_pin','core_history','fences','results','hosts','key_pins','anchor_included','execution_allowed','consistency']);
 must(p.format==='gptmax.synthetic-recovery-backup.v1'&&p.actor_id===actor&&p.project_id===project&&p.core_history.project_id===project&&p.anchor_included===false&&p.execution_allowed===false&&p.consistency==='caller_stopped_hosts_and_no_observed_anchor_change','recovery_backup_scope');
 must(Buffer.byteLength(canonical(p))<=4194304&&Array.isArray(p.fences)&&Array.isArray(p.results)&&p.fences.length<=1000&&p.results.length<=1000,'backup_bound');exact(p.hosts,['core','broker']);validateHost(p.hosts.core,project,actor);validateHost(p.hosts.broker,project,actor);
 must(canonical(p.key_pins)===canonical(keyPins(trust)),'backup_signing_key_pins');verifyHostSignatures(p.hosts.core,trust);verifyHostSignatures(p.hosts.broker,trust);
 exact(p.authority_pin,['store_id','generation','epoch']);must(isId(p.authority_pin.store_id)&&isId(p.authority_pin.epoch)&&Number.isSafeInteger(p.authority_pin.generation)&&p.authority_pin.generation>=1,'backup_authority_pin');
 const {sha256,...unsigned}=p.core_history;must(sha(canonical(unsigned))===sha256&&p.core_history.payload.state[0]?.owner_id===actor,'backup_core_integrity');
 for(const [name,records]of Object.entries(p.core_history.payload))must(Array.isArray(records)&&records.length===p.core_history.counts[name]&&sha(canonical(records))===p.core_history.hashes[name]&&records.every(r=>r.project_id===project),'backup_core_integrity');
 const seen=new Set();for(const f of p.fences){exact(f,['capability_id','execution_key','project_id','actor_id','run_id','lease_id','capability_hash','policy_hash','authority_revision','epoch','started_at']);must(f.actor_id===actor&&f.project_id===project&&isId(f.capability_id)&&isHash(f.execution_key)&&isHash(f.capability_hash)&&!seen.has(f.capability_id),'backup_fence_binding');seen.add(f.capability_id);}
 for(const x of p.results){exact(x,['capability_id','run_id','lease_id','result_hash','authority_revision','received_at']);must(seen.has(x.capability_id)&&isHash(x.result_hash),'backup_result_binding');}return p;
}
export function restoreHostHistory(store,snapshot,{actor,project,syntheticFixture=false}={}){fixture(actor,project,syntheticFixture);validateHost(snapshot,project,actor);must(store.all().length===0&&store.db.prepare('SELECT count(*) AS n FROM events').get().n===0,'empty_host_restore_required');
 store.transaction(()=>{for(const r of snapshot.entries)store.db.prepare('INSERT INTO entries VALUES(?,?,?,?)').run(r.id,r.identity,r.request_key,r.data);for(const e of snapshot.events)store.db.prepare('INSERT INTO events VALUES(?,?,?,?,?)').run(e.seq,e.entry_id,e.body,e.previous,e.hash);});store.verifyJournal();return {status:'RESTORED_HISTORY_ONLY',execution_authority_restored:false};
}
export async function restoreRecoveryBackup(db,anchor,envelope,key,request_key,{syntheticFixture=false,afterStage=async()=>{},coreKey,brokerKey}={}){
 fixture(anchor.actor,anchor.project,syntheticFixture);const p=validateRecoveryBackup(envelope,key,anchor.actor,anchor.project,{coreKey,brokerKey}),hash=sha(envelope),source=anchor.get();must(source&&source.store_id===p.authority_pin.store_id&&p.authority_pin.generation<=source.generation,'restore_anchor_binding');
 const count=await row(db,'SELECT count(*) AS n FROM gpt_p31_state').first();
 if(count.n){const current=anchor.get();must(current?.request_key===request_key&&current.backup_hash===hash,'empty_authority_restore_required');}
 const intent=anchor.beginRestore(hash,request_key);await afterStage('reserved');
 await db.prepare(stateSQL).run();let pin=await row(db,'SELECT * FROM gpt_synthetic_recovery_state WHERE project_id=?',anchor.project).first();
 if(!pin){
  const existing=await row(db,'SELECT count(*) AS n FROM gpt_p31_state').first();must(existing.n===0,'empty_authority_restore_required');await restoreHistory(db,p.core_history,sha(canonical(p.core_history)));await installSyntheticAuthorityFence(db,anchor.actor,anchor.project,{syntheticFixture:true});
  const commands=[];for(const [table,records]of [['gpt_synthetic_execution_fences',p.fences],['gpt_synthetic_execution_results',p.results]])for(const record of records){const keys=Object.keys(record);must(keys.every(k=>/^[a-z_]+$/.test(k)),'backup_column');commands.push(row(db,'INSERT INTO '+table+'('+keys.join(',')+') VALUES('+keys.map(()=>'?').join(',')+')',...keys.map(k=>record[k])));}
  commands.push(row(db,'UPDATE gpt_p31_epochs SET epoch=? WHERE project_id=?',intent.epoch,anchor.project),row(db,'INSERT INTO gpt_synthetic_recovery_state VALUES(?,?,?,?,?,?)',anchor.project,anchor.actor,intent.store_id,intent.generation,intent.epoch,hash));await db.batch(commands);await afterStage('imported');
  pin=await row(db,'SELECT * FROM gpt_synthetic_recovery_state WHERE project_id=?',anchor.project).first();
 }
 must(pin.store_id===intent.store_id&&pin.generation===intent.generation&&pin.epoch===intent.epoch&&pin.backup_hash===hash,'restore_target_binding');
 const epoch=await row(db,'SELECT epoch FROM gpt_p31_epochs WHERE project_id=?',anchor.project).first();must(epoch.epoch===intent.epoch,'restore_epoch_binding');
 must(sha(canonical(await exportHistory(db,anchor.actor,anchor.project)))===sha(canonical(p.core_history)),'restored_core_history_mismatch');
 const restored=await db.batch([row(db,'SELECT * FROM gpt_synthetic_execution_fences WHERE project_id=? ORDER BY capability_id',anchor.project),db.prepare('SELECT * FROM gpt_synthetic_execution_results ORDER BY capability_id')]);must(sha(restored[0].results)===sha(p.fences)&&sha(restored[1].results)===sha(p.results),'restored_authority_history_mismatch');
 if(intent.status==='RESTORING')anchor.activate(intent);await anchor.assert(db);return {status:'RESTORED_ISOLATED_NEW_GENERATION',generation:intent.generation,epoch:intent.epoch,old_capabilities_valid:false,policy_reapproval_required:true,anchor_restored:false,host_execution_resumed:false};
}
