// Read-only compatibility bridge to PR4. No production route/config/schema change.
import {executionGrantPolicies} from '../../worker/execution-grants.mjs';
import {frozen} from '../../worker/p31.mjs';
import {GRANT_PREFIX} from '../../worker/execution-grant-guard.mjs';
import {canonical,sha,must,scope,ENGINE} from './contract.mjs';
import {authorityFence} from './authority-fence.mjs';
export function policyAuthority(db,actor,project,environment){
 const read=async policyId=>{
  const env=typeof environment==='function'?environment():environment;
  must(env.GPT_MAX_EXTERNAL_EXECUTOR_ENABLED==='true','execution_disabled');
  const report=await executionGrantPolicies(db,actor,project,env),g=report.grants.find(g=>g.grant_id===policyId);
  must(g?.policy_current&&g.receipt,'policy_not_current');
  const f=await frozen(db,actor,project,report.revision),m=f.memories.find(m=>m.id===g.memory_id&&m.revision===g.memory_revision);
  must(m?.body.startsWith(GRANT_PREFIX),'policy_record_missing');const d=JSON.parse(m.body.slice(GRANT_PREFIX.length));
  must(d.actor_id===actor&&d.project_id===project&&canonical(d.scope)===canonical(scope())&&canonical(d.engine)===canonical(ENGINE),'policy_scope');
  // Re-read current revision/epoch after all policy/receipt reads: fail closed on observed concurrent changes.
  const live=await db.prepare('SELECT s.revision,e.epoch FROM gpt_p31_state s JOIN gpt_p31_epochs e ON e.project_id=s.project_id WHERE s.project_id=? AND s.owner_id=?').bind(project,actor).first();
  must(live?.revision===report.revision&&live.epoch===d.epoch,'policy_changed_during_read');
  return {actor_id:actor,project_id:project,revision:report.revision,policy:d,policy_pin:{memory_id:m.id,memory_revision:m.revision,content_hash:m.content_hash},receipt:g.receipt,snapshot_hash:sha({revision:report.revision,policy:d,receipt:g.receipt})};
 };
 const fence=authorityFence(db,actor,project);read.startFence=fence.start;read.resultFence=fence.result;return read;
}
