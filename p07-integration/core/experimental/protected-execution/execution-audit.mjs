// Local synthetic evidence preparation only. No signing key, network route or execution activation.
import {auditRows,auditChain} from './audit-integrity.mjs';
import {verifyAuthorizationEvidence} from './verify-authorization.mjs';
import {must,exact,isId,isHash,sha} from './contract.mjs';
export async function prepareExecutionAuditProof(db,authorization,authorizationTrust,config){
 exact(config,['request_id','key_id','generation','previous_checkpoint_sha256','created_at']);
 must(isId(config.request_id)&&typeof config.key_id==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(config.key_id)&&Number.isSafeInteger(config.generation)&&config.generation>=1&&isHash(config.previous_checkpoint_sha256)&&Number.isSafeInteger(config.created_at),'execution_audit_config');
 verifyAuthorizationEvidence(authorization,authorizationTrust);
 const c=authorization.wire.capability.payload;
 must(config.created_at>=authorization.authorization.owner_start.authorized_at,'execution_audit_time');
 const marker={request_id:config.request_id,actor_id:c.actor_id,project_id:c.project_id,event:'synthetic.execution.receipt.'+sha(authorization.wire.receipt),outcome:'synthetic_only',created_at:new Date(config.created_at).toISOString()};
 // An unknown write outcome is propagated. No automatic insert or execution retry.
 await db.prepare('INSERT INTO gpt_p2_audit VALUES(?,?,?,?,?,?)').bind(...Object.values(marker)).run();
 const rows=await auditRows(db,c.actor_id,c.project_id),last=rows.at(-1);
 must(last?.request_id===marker.request_id&&sha(last)===sha(marker),'execution_audit_marker_not_last');
 const checkpoint={format:'gptmax.audit-checkpoint.v1',actor_id:c.actor_id,project_id:c.project_id,key_id:config.key_id,generation:config.generation,previous_checkpoint_sha256:config.previous_checkpoint_sha256,count:rows.length,head:auditChain(rows),created_at:config.created_at};
 return {checkpoint,marker,prefix_head:auditChain(rows.slice(0,-1))};
}
