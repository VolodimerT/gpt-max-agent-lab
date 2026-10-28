// Detached-owner protocol prototype. Verifier only: no signing key, enrollment, UI or browser endpoint.
// Key provisioning on an independent device is a deployment requirement, not established by tests.
import {DatabaseSync} from 'node:sqlite';
import {createPublicKey} from 'node:crypto';
import {canonical,sha,uid,must,exact,signed,checked} from './contract.mjs';
export const OWNER_DOMAIN='GPTMAX_INDEPENDENT_OWNER_DECISION_V1';
export function ownerIntent(s,profile){return {actor_id:s.actor_id,project_id:s.project_id,core_revision:s.revision,core_epoch:s.policy.epoch,policy_id:s.policy.grant_id,policy_pin:s.policy_pin,approval_receipt:s.receipt,task_id:s.policy.task_id,task_pin:s.policy.task_pin,handoff:s.policy.handoff,engine:s.policy.engine,scope:s.policy.scope,policy_expires_at:s.policy.expires_at,snapshot_hash:s.snapshot_hash,execution_profile:profile};}
export class OwnerConfirmation {
 constructor(path,publicKey,{clock=Date.now,keyId='independent-owner-v1'}={}){
  must(publicKey?.type==='public'&&publicKey.asymmetricKeyType==='ed25519','independent_public_key_required');Object.assign(this,{publicKey,clock,keyId});
  this.db=new DatabaseSync(path);this.db.exec(`PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;CREATE TABLE IF NOT EXISTS decisions(nonce TEXT PRIMARY KEY,intent TEXT NOT NULL,expires INTEGER NOT NULL,state TEXT NOT NULL,capability_id TEXT UNIQUE,decision_hash TEXT,key_pin TEXT NOT NULL);`);
 }
 close(){this.db.close();}
 challenge(intent,{ttl=60000}={}){
  must(ttl>0&&ttl<=60000,'owner_ttl');const now=this.clock(),expires=Math.min(now+ttl,Date.parse(intent.policy_expires_at));must(expires>now,'owner_policy_expired');
  const nonce=uid(),challenge={format:'gptmax.owner-challenge.v1',key_id:this.keyId,nonce,intent_sha256:sha(intent),issued_at:now,expires_at:expires};
  this.db.prepare('INSERT INTO decisions VALUES(?,?,?,?,NULL,NULL,?)').run(nonce,canonical(intent),expires,'PENDING',sha(this.publicKey.export({type:'spki',format:'pem'})));return challenge;
 }
 assertDistinctKeys(...keys){const own=this.publicKey.export({type:'spki',format:'der'});for(const k of keys){const pub=k?.type==='public'?k:createPublicKey(k);must(!own.equals(pub.export({type:'spki',format:'der'})),'owner_key_must_be_independent');}}
 consume(envelope,intent,capabilityId){
  must(envelope?.payload&&typeof envelope.signature==='string','independent_owner_assertion_required');
  const p=checked(envelope,this.publicKey,OWNER_DOMAIN);exact(p,['format','key_id','nonce','intent_sha256','issued_at','expires_at','decision']);
  const row=this.db.prepare('SELECT * FROM decisions WHERE nonce=?').get(p.nonce),now=this.clock();
  must(p.format==='gptmax.owner-decision.v1'&&p.key_id===this.keyId&&row?.state==='PENDING'&&row.key_pin===sha(this.publicKey.export({type:'spki',format:'pem'}))&&row.intent===canonical(intent)&&p.intent_sha256===sha(intent)&&p.expires_at===row.expires&&Number.isSafeInteger(p.issued_at)&&now>=p.issued_at&&now-p.issued_at<=60000&&now<p.expires_at&&p.expires_at-p.issued_at<=60000,'owner_decision_binding_or_expiry');
  // A signed denial burns its challenge; a decision with unknown outcome is never automatically retried.
  must(['approve','deny'].includes(p.decision),'owner_decision');
  const r=this.db.prepare("UPDATE decisions SET state=?,capability_id=?,decision_hash=? WHERE nonce=? AND state='PENDING'").run(p.decision==='approve'?'CONSUMED':'DENIED',capabilityId,sha(envelope),p.nonce);
  must(r.changes===1&&p.decision==='approve','owner_denied_or_consumed');return {expires_at:p.expires_at,decision_hash:sha(envelope)};
 }
 assertCapability(capability,intent){const row=this.db.prepare('SELECT * FROM decisions WHERE capability_id=?').get(capability.capability_id);must(row?.state==='CONSUMED'&&row.key_pin===sha(this.publicKey.export({type:'spki',format:'pem'}))&&row.intent===canonical(intent)&&this.clock()<row.expires,'independent_owner_confirmation_required');return true;}
 revoke(nonce){this.db.prepare("UPDATE decisions SET state='REVOKED' WHERE nonce=?").run(nonce);}
}
