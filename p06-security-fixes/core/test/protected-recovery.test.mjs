import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {generateKeyPairSync} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
import {Core} from '../experimental/protected-execution/core.mjs';
import {Store} from '../experimental/protected-execution/store.mjs';
import {canonical,sha,uid,signed} from '../experimental/protected-execution/contract.mjs';
import {RecoveryAnchor,recoveryPolicyAuthority,createRecoveryBackup,validateRecoveryBackup,restoreRecoveryBackup,restoreHostHistory} from '../experimental/protected-execution/recovery.mjs';
import {exportHistory} from '../worker/p31.mjs';
import {authorityFence} from '../experimental/protected-execution/authority-fence.mjs';
import {verifyRecoveryEvidence} from '../experimental/protected-execution/verify-recovery.mjs';
import {pid,actor} from './fixtures/execution-grant-fixture.mjs';
import {temp,cleanup,PEER} from './protected-broker/fixture.mjs';
import {emptyAuthority,recoveryFixture} from './protected-broker/recovery-fixture.mjs';
const key='synthetic_recovery_request_001',flags={syntheticFixture:true};
const claim=c=>({capability_id:c.payload.capability_id,run_id:uid(),capability_hash:sha(c)});
test('recovery profile is synthetic-only, requires external anchor and caller-stopped hosts',async()=>{
 const root=temp();try{assert.throws(()=>new RecoveryAnchor(join(root,'a.sqlite'),actor,pid),/synthetic_recovery_only/);assert.throws(()=>new RecoveryAnchor(join(root,'a.sqlite'),actor,'f'.repeat(32),flags),/synthetic_recovery_only/);assert.throws(()=>recoveryPolicyAuthority({},actor,pid,{},null),/recovery_anchor_required/);}finally{cleanup(root);}
 await recoveryFixture(async r=>{await assert.rejects(r.backup({quiesced:false}),/backup_requires_stopped_hosts/);const c=await r.issue(),q=claim(c);await r.f.core.operation('claim',q,PEER);await assert.rejects(r.backup(),/backup_requires_quiescent_host/);});
});
test('signed backup exact integrity, project isolation and journal shape fail BEFORE anchor rotation',async()=>{
 await recoveryFixture(async r=>{await r.issue();const b=await r.backup(),before=r.anchor.get(),publicKey=r.backupKeys.publicKey;
  assert.equal(validateRecoveryBackup(b,publicKey,actor,pid,r.trust).anchor_included,false);
  const bad=structuredClone(b);bad.payload.project_id='f'.repeat(32);assert.throws(()=>validateRecoveryBackup(bad,publicKey,actor,pid,r.trust));
  assert.throws(()=>validateRecoveryBackup(b,generateKeyPairSync('ed25519').publicKey,actor,pid,r.trust));
  for(const mutate of [p=>p.core_history.payload.state[0].revision++,p=>p.hosts.core.events[0].body+=' ',p=>p.hosts.core.entries[0].data=JSON.stringify({...JSON.parse(p.hosts.core.entries[0].data),capability:{payload:{project_id:'f'.repeat(32)}}}),p=>p.authority_pin.generation=0]){
   const p=structuredClone(b.payload);mutate(p);const forged=signed(p,r.backupKeys.privateKey,'GPTMAX_SYNTHETIC_RECOVERY_BACKUP_V1');assert.throws(()=>validateRecoveryBackup(forged,publicKey,actor,pid,r.trust));
  }assert.deepEqual(r.anchor.get(),before);
 });
});
test('old backup cannot resurrect spent right after D1 + Core/Broker history restore',async()=>{
 await recoveryFixture(async r=>{const c=await r.issue(),backup=await r.backup(),q=claim(c),lease=await r.f.core.operation('claim',q,PEER);await r.f.core.operation('start',{capability_id:q.capability_id,run_id:q.run_id,lease_id:lease.lease_id},PEER);
  assert.equal(r.anchor.db.prepare('SELECT count(*) AS n FROM spent').get().n,1);
  await emptyAuthority(async db=>{
   const restored=await restoreRecoveryBackup(db,r.anchor,backup,r.backupKeys.publicKey,key,r.restoreOptions);assert.equal(restored.generation,2);assert.notEqual(restored.epoch,c.payload.core_epoch);assert.equal(restored.old_capabilities_valid,false);
   const host=new Store(join(r.f.root,'restored-core.sqlite')),other=new Store(join(r.f.root,'restored-broker.sqlite'));
   try{const hostFlags={actor,project:pid,...flags};assert.equal(restoreHostHistory(host,backup.payload.hosts.core,hostFlags).execution_authority_restored,false);restoreHostHistory(other,backup.payload.hosts.broker,hostFlags);
    const authority=recoveryPolicyAuthority(db,actor,pid,r.g.env,r.anchor),core=new Core({...r.f.cfg,path:join(r.f.root,'restored-core.sqlite'),authority});try{await assert.rejects(core.operation('claim',q,PEER));await assert.rejects(authority(r.proposal.grant_id));}finally{core.close();}
    assert.equal(r.anchor.db.prepare('SELECT count(*) AS n FROM spent').get().n,1);assert.throws(()=>r.anchor.spend({...c.payload,capability_id:uid(),core_epoch:restored.epoch},uid(),uid()),/anchor_identity_spent/);
    assert.equal(sha(canonical(await exportHistory(db,actor,pid))),sha(canonical(backup.payload.core_history)));
    if(process.env.RECOVERY_EVIDENCE_DIR){mkdirSync(process.env.RECOVERY_EVIDENCE_DIR,{recursive:true});writeFileSync(join(process.env.RECOVERY_EVIDENCE_DIR,'restore-old-backup-proof.json'),JSON.stringify({status:'PASS_OLD_BACKUP_NO_AUTHORITY_RESURRECTION',capability_id:c.payload.capability_id,old_epoch:c.payload.core_epoch,new_epoch:restored.epoch,generation:2,anchor_spent_count:1,host_history_restored:true,immutable_core_history_equal:true,real_owner_approval:false,SDK_executed:false,LLM_executed:false,production:false},null,2)+'\n');}
   }finally{host.close();other.close();}
  });
 });
});
test('recovery intent crash freezes old authority; exact retry completes same generation',async()=>{
 await recoveryFixture(async r=>{const c=await r.issue(),backup=await r.backup();await emptyAuthority(async db=>{
  await assert.rejects(restoreRecoveryBackup(db,r.anchor,backup,r.backupKeys.publicKey,key,{...r.restoreOptions,afterStage:async stage=>{if(stage==='reserved')throw Error('simulated_crash_before_import');}}),/simulated_crash/);
  assert.equal(r.anchor.get().status,'RESTORING');await assert.rejects(r.authority(r.proposal.grant_id),/recovery_not_active/);await assert.rejects(r.f.core.operation('claim',claim(c),PEER));
  assert.throws(()=>r.anchor.beginRestore(sha(backup),'another_recovery_request_01'),/recovery_already_pending/);
  const restored=await restoreRecoveryBackup(db,r.anchor,backup,r.backupKeys.publicKey,key,r.restoreOptions);assert.equal(restored.generation,2);assert.equal(r.anchor.get().status,'ACTIVE');
 });});
});
test('crash AFTER durable D1 import resumes without duplicate records or another generation',async()=>{
 await recoveryFixture(async r=>{const c=await r.issue();const b=await r.broker.submit({capability:c,run_id:uid(),idempotency_key:'recovery_finished_broker_key'});assert.equal(b.state,'FINISHED');const backup=await r.backup();assert.equal(backup.payload.fences.length,1);assert.equal(backup.payload.results.length,1);
  const verified=verifyRecoveryEvidence(backup,r.backupKeys.publicKey,r.trust.coreKey,r.trust.brokerKey);assert.equal(verified.host_receipts,2);assert.equal(verified.execution_authorized,false);
  if(process.env.RECOVERY_EVIDENCE_DIR){const dir=process.env.RECOVERY_EVIDENCE_DIR;mkdirSync(dir,{recursive:true});writeFileSync(join(dir,'synthetic-recovery-backup.json'),JSON.stringify(backup,null,2)+'\n');writeFileSync(join(dir,'backup-public.pem'),r.backupKeys.publicKey.export({type:'spki',format:'pem'}));writeFileSync(join(dir,'core-public.pem'),r.trust.coreKey.export({type:'spki',format:'pem'}));writeFileSync(join(dir,'broker-public.pem'),r.trust.brokerKey.export({type:'spki',format:'pem'}));writeFileSync(join(dir,'offline-verifier.json'),JSON.stringify(verified,null,2)+'\n');}
  await emptyAuthority(async db=>{
   await assert.rejects(restoreRecoveryBackup(db,r.anchor,backup,r.backupKeys.publicKey,key,{...r.restoreOptions,afterStage:async stage=>{if(stage==='imported')throw Error('simulated_crash_after_import');}}),/simulated_crash/);
   const reserved=r.anchor.get(),a=await restoreRecoveryBackup(db,r.anchor,backup,r.backupKeys.publicKey,key,r.restoreOptions),b=await restoreRecoveryBackup(db,r.anchor,backup,r.backupKeys.publicKey,key,r.restoreOptions);assert.equal(a.generation,reserved.generation);assert.deepEqual(a,b);
   const f=await db.prepare('SELECT count(*) AS n FROM gpt_synthetic_execution_fences').first(),x=await db.prepare('SELECT count(*) AS n FROM gpt_synthetic_execution_results').first();assert.equal(f.n,1);assert.equal(x.n,1);assert.equal(sha(canonical(await exportHistory(db,actor,pid))),sha(canonical(backup.payload.core_history)));
  });
 });
});
test('nonempty live target denied without overwrite or advancing active anchor',async()=>{
 await recoveryFixture(async r=>{const backup=await r.backup(),before=r.anchor.get(),history=await exportHistory(r.g.db,actor,pid);await assert.rejects(restoreRecoveryBackup(r.g.db,r.anchor,backup,r.backupKeys.publicKey,key,r.restoreOptions),/empty_authority_restore_required/);assert.deepEqual(r.anchor.get(),before);assert.deepEqual(await exportHistory(r.g.db,actor,pid),history);});
});
test('missing anchor cannot silently bootstrap from retained D1 recovery metadata',async()=>{
 await recoveryFixture(async r=>{const lost=new RecoveryAnchor(join(r.root,'empty-new-anchor.sqlite'),actor,pid,flags);try{await assert.rejects(lost.initialise(r.g.db),/missing_anchor_cannot_bootstrap_from_backup/);}finally{lost.close();}});
});
test('old D1 metadata/generation and scope mismatch are rejected against current external anchor',async()=>{
 await recoveryFixture(async r=>{const backup=await r.backup(),old=r.anchor.get();await emptyAuthority(async db=>{await restoreRecoveryBackup(db,r.anchor,backup,r.backupKeys.publicKey,key,r.restoreOptions);await assert.rejects(r.anchor.assert(r.g.db),/recovery_generation_mismatch/);const now=r.anchor.get();assert.equal(now.generation,old.generation+1);await db.prepare('UPDATE gpt_synthetic_recovery_state SET generation=? WHERE project_id=?').bind(old.generation,pid).run();await assert.rejects(r.anchor.assert(db),/recovery_generation_mismatch/);});});
});
test('immutable anchor tombstones survive an independent SQLite connection and deny cross-project reuse',async()=>{
 await recoveryFixture(async r=>{const c=await r.issue();r.anchor.spend(c.payload,uid(),uid());const second=new RecoveryAnchor(join(r.root,'outside-backups-anchor.sqlite'),actor,pid,flags);try{assert.throws(()=>second.spend(c.payload,uid(),uid()),/anchor_identity_spent/);assert.throws(()=>second.spend({...c.payload,project_id:'f'.repeat(32)},uid(),uid()),/recovery_not_active/);assert.throws(()=>second.db.prepare('DELETE FROM spent').run(),/immutable_spent/);assert.equal(second.verify(),r.anchor.verify());}finally{second.close();}});
});
test('recovery pin is checked atomically with D1 start; generation change after read consumes no tool right',async()=>{
 await recoveryFixture(async r=>{const c=await r.issue(),q=claim(c),l=await r.f.core.operation('claim',q,PEER),original=r.authority.startFence;r.authority.startFence=async(...x)=>{await r.g.db.prepare('UPDATE gpt_synthetic_recovery_state SET generation=2 WHERE project_id=?').bind(pid).run();return original(...x);};await assert.rejects(r.f.core.operation('start',{capability_id:q.capability_id,run_id:q.run_id,lease_id:l.lease_id},PEER),/recovery_generation_mismatch/);assert.equal(r.anchor.db.prepare('SELECT count(*) AS n FROM spent').get().n,0);});
});
test('valid backup signature cannot bless forged inner capability/result signatures or substitute key pins',async()=>{
 await recoveryFixture(async r=>{await r.issue();const backup=await r.backup();for(const mutate of [p=>{const d=JSON.parse(p.hosts.core.entries[0].data);d.capability.signature='A'.repeat(86);p.hosts.core.entries[0].data=JSON.stringify(d);},p=>p.key_pins.core='0'.repeat(64)]){const p=structuredClone(backup.payload);mutate(p);const b=signed(p,r.backupKeys.privateKey,'GPTMAX_SYNTHETIC_RECOVERY_BACKUP_V1');assert.throws(()=>validateRecoveryBackup(b,r.backupKeys.publicKey,actor,pid,r.trust));assert.throws(()=>verifyRecoveryEvidence(b,r.backupKeys.publicKey,r.trust.coreKey,r.trust.brokerKey));}
  assert.throws(()=>validateRecoveryBackup(backup,r.backupKeys.publicKey,actor,pid,{}),/backup_signing_trust_required/);
 });
});
test('stale recovery SQL pin fails even if wrapper read was bypassed in a synthetic negative test',async()=>{
 await recoveryFixture(async r=>{const c=await r.issue(),pin=await r.anchor.assert(r.g.db);await r.g.db.prepare('UPDATE gpt_synthetic_recovery_state SET generation=2 WHERE project_id=?').bind(pid).run();await assert.rejects(authorityFence(r.g.db,actor,pid,{recoveryPin:pin}).start(c.payload,uid(),uid()),/authority_fence_stale/);});
});
test('restore entering between Anchor consume and D1 acknowledgement burns right without starting tool',async()=>{
 await recoveryFixture(async r=>{const c=await r.issue(),q=claim(c),l=await r.f.core.operation('claim',q,PEER),spend=r.anchor.spend.bind(r.anchor);r.anchor.spend=(...x)=>{const v=spend(...x);r.anchor.beginRestore('a'.repeat(64),'synthetic_mid_start_restore');return v;};await assert.rejects(r.f.core.operation('start',{capability_id:q.capability_id,run_id:q.run_id,lease_id:l.lease_id},PEER),/recovery_not_active/);assert.equal(r.f.core.status(q.capability_id).state,'CLAIMED');assert.equal(r.anchor.db.prepare('SELECT count(*) AS n FROM spent').get().n,1);});
});
test('restore rejects a different authority store even under trusted backup signing key',async()=>{
 await recoveryFixture(async r=>{const backup=await r.backup(),p=structuredClone(backup.payload);p.authority_pin.store_id=uid();const bad=signed(p,r.backupKeys.privateKey,'GPTMAX_SYNTHETIC_RECOVERY_BACKUP_V1'),before=r.anchor.get();await emptyAuthority(async db=>{await assert.rejects(restoreRecoveryBackup(db,r.anchor,bad,r.backupKeys.publicKey,key,r.restoreOptions),/restore_anchor_binding/);});assert.deepEqual(r.anchor.get(),before);});
});
