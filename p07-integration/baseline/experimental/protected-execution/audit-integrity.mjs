// Signed snapshot-chain/checkpoint prototype. Signing key and expected checkpoint digest live OUTSIDE DB/executor.
// Protects records covered by an independently retained checkpoint, not uncheckpointed tail/availability.
import {canonical,sha,must,exact,checked} from './contract.mjs';
export const AUDIT_DOMAIN='GPTMAX_AUDIT_CHECKPOINT_V1';
export async function auditRows(db,actor,project){return (await db.prepare('SELECT * FROM gpt_p2_audit WHERE actor_id=? AND project_id=? ORDER BY created_at,request_id').bind(actor,project).all()).results;}
export function auditChain(rows){let head='0'.repeat(64);const ids=new Set();for(const r of rows){exact(r,['request_id','actor_id','project_id','event','outcome','created_at']);must(!ids.has(r.request_id),'audit_duplicate');ids.add(r.request_id);head=sha(head+'\n'+canonical(r));}return head;}
export async function prepareAuditCheckpoint(db,actor,project,{keyId,generation,previousCheckpoint='0'.repeat(64),clock=Date.now}={}){
 must(typeof keyId==='string'&&Number.isSafeInteger(generation)&&generation>=1&&/^[a-f0-9]{64}$/.test(previousCheckpoint),'audit_checkpoint_config');
 const rows=await auditRows(db,actor,project);return {format:'gptmax.audit-checkpoint.v1',actor_id:actor,project_id:project,key_id:keyId,generation,previous_checkpoint_sha256:previousCheckpoint,count:rows.length,head:auditChain(rows),created_at:clock()};
}
export async function verifyAuditCheckpoint(db,actor,project,envelope,{publicKey,expectedSha256,keyId,generation,clock=Date.now,maxAgeMs=60000}={}){
 must(publicKey?.type==='public'&&/^[a-f0-9]{64}$/.test(expectedSha256)&&sha(envelope)===expectedSha256,'external_audit_anchor_required');
 const p=checked(envelope,publicKey,AUDIT_DOMAIN);exact(p,['format','actor_id','project_id','key_id','generation','previous_checkpoint_sha256','count','head','created_at']);
 must(p.format==='gptmax.audit-checkpoint.v1'&&p.actor_id===actor&&p.project_id===project&&p.key_id===keyId&&p.generation===generation&&Number.isSafeInteger(p.count)&&p.count>=0&&Number.isSafeInteger(p.created_at)&&clock()>=p.created_at&&clock()-p.created_at<=maxAgeMs,'audit_checkpoint_scope_or_stale');
 const rows=await auditRows(db,actor,project);must(rows.length>=p.count&&auditChain(rows.slice(0,p.count))===p.head,'audit_checkpoint_mismatch');return {status:'PASS_EXTERNALLY_PINNED_AUDIT_PREFIX',anchored_rows:p.count,unanchored_rows:rows.length-p.count,admin_immutable:false};
}
