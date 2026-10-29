// Local SYNTHETIC authority-side ledger. Never installed by a Worker route or in production.
import {sha,canonical,must,validateCapability} from './contract.mjs';
export async function installSyntheticAuthorityFence(db,actor,project,{syntheticFixture=false}={}){
 must(syntheticFixture===true&&project==='1'.repeat(32)&&actor==='synthetic-grant-owner','synthetic_fence_only');
 await db.batch([
  db.prepare(`CREATE TABLE IF NOT EXISTS gpt_synthetic_execution_fences (
   capability_id TEXT PRIMARY KEY, execution_key TEXT UNIQUE NOT NULL, project_id TEXT NOT NULL, actor_id TEXT NOT NULL,
   run_id TEXT NOT NULL, lease_id TEXT NOT NULL, capability_hash TEXT NOT NULL, policy_hash TEXT NOT NULL,
   authority_revision INTEGER NOT NULL, epoch TEXT NOT NULL, started_at INTEGER NOT NULL)`),
  db.prepare(`CREATE TABLE IF NOT EXISTS gpt_synthetic_execution_results (
   capability_id TEXT PRIMARY KEY, run_id TEXT NOT NULL, lease_id TEXT NOT NULL, result_hash TEXT NOT NULL,
   authority_revision INTEGER NOT NULL, received_at INTEGER NOT NULL)`),
  ...[['gpt_synthetic_execution_fences','capability_id=NEW.capability_id OR execution_key=NEW.execution_key'],['gpt_synthetic_execution_results','capability_id=NEW.capability_id']].map(([table,conflict])=>db.prepare(`CREATE TRIGGER IF NOT EXISTS ${table}_no_replace BEFORE INSERT ON ${table} WHEN EXISTS(SELECT 1 FROM ${table} WHERE ${conflict}) BEGIN SELECT RAISE(ABORT,'immutable_authority_fence'); END;`)),
  ...['gpt_synthetic_execution_fences','gpt_synthetic_execution_results'].flatMap(table=>['UPDATE','DELETE'].map(op=>db.prepare(`CREATE TRIGGER IF NOT EXISTS ${table}_${op.toLowerCase()} BEFORE ${op} ON ${table} BEGIN SELECT RAISE(ABORT,'immutable_authority_fence'); END;`)))
 ]);
}
// The INSERT SELECT has one authority-DB linearization point: policy/task heads, epoch/revision AND one-use.
const predicates=`FROM gpt_p31_state s
 JOIN gpt_p31_epochs e ON e.project_id=s.project_id
 JOIN gpt_p31_memory_heads ph ON ph.project_id=s.project_id AND ph.memory_id=? AND ph.revision=?
 JOIN gpt_p31_memory_revisions pr ON pr.project_id=ph.project_id AND pr.memory_id=ph.memory_id AND pr.revision=ph.revision AND pr.content_hash=?
 JOIN gpt_p31_memory_heads th ON th.project_id=s.project_id AND th.memory_id=? AND th.revision=?
 JOIN gpt_p31_memory_revisions tr ON tr.project_id=th.project_id AND tr.memory_id=th.memory_id AND tr.revision=th.revision AND tr.content_hash=?
 WHERE s.project_id=? AND s.owner_id=? AND s.revision=? AND e.epoch=?`;
function args(c){return [c.policy_pin.memory_id,c.policy_pin.memory_revision,c.policy_pin.content_hash,c.task_pin.memory_id,c.task_pin.memory_revision,c.task_pin.content_hash,c.project_id,c.actor_id,c.core_revision,c.core_epoch];}
function valid(c,actor,project){validateCapability(c);must(c.project_id===project&&c.actor_id===actor&&Date.now()>=c.issued_at&&Date.now()<c.expires_at,'authority_scope_or_expiry');}
export function authorityFence(db,actor,project,{recoveryPin=null}={}){
 const predicate=predicates+(recoveryPin?` AND EXISTS(SELECT 1 FROM gpt_synthetic_recovery_state rg WHERE rg.project_id=s.project_id AND rg.actor_id=s.owner_id AND rg.store_id=? AND rg.generation=? AND rg.epoch=e.epoch)`:'');
 const pins=c=>[...args(c),...(recoveryPin?[recoveryPin.store_id,recoveryPin.generation]:[])];
 return {
  async start(c,run,lease){
   valid(c,actor,project);const capability_hash=sha(c),execution_key=sha([project,c.core_epoch,c.handoff.execution_identity]);
   try{
    const r=await db.prepare(`INSERT INTO gpt_synthetic_execution_fences SELECT ?,?,?,?,?,?,?,?,?,?,? ${predicate}`)
     .bind(c.capability_id,execution_key,project,actor,run,lease,capability_hash,c.policy_pin.content_hash,c.core_revision,c.core_epoch,Date.now(),...pins(c)).run();
    must(r.meta.changes===1,'authority_fence_stale');return {accepted:true,receipt_hash:sha([c.capability_id,run,lease,capability_hash,c.core_revision,c.core_epoch])};
   }catch(e){if(/UNIQUE|immutable_authority_fence/.test(String(e.message)))must(false,'authority_fence_consumed');throw e;}
  },
  async result(c,run,lease,result){
   valid(c,actor,project);const result_hash=sha(result);
   // An existing exact receipt is a recovery result, not a second acceptance. Revalidation is still performed by Core.
   const prior=await db.prepare('SELECT * FROM gpt_synthetic_execution_results WHERE capability_id=?').bind(c.capability_id).first();
   if(prior){must(prior.run_id===run&&prior.lease_id===lease&&prior.result_hash===result_hash,'authority_result_conflict');return {accepted:true,result_hash,recovered:true};}
   const r=await db.prepare(`INSERT INTO gpt_synthetic_execution_results SELECT ?,?,?,?,?,? ${predicate}
    AND EXISTS(SELECT 1 FROM gpt_synthetic_execution_fences f WHERE f.capability_id=? AND f.run_id=? AND f.lease_id=? AND f.capability_hash=?)`)
    .bind(c.capability_id,run,lease,result_hash,c.core_revision,Date.now(),...pins(c),c.capability_id,run,lease,sha(c)).run();
   must(r.meta.changes===1,'authority_result_stale');return {accepted:true,result_hash,recovered:false};
  }
 };
}
