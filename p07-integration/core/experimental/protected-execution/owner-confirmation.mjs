// Detached-owner protocol prototype. Verifier only: no signing key, enrollment, UI or browser endpoint.
// Key provisioning on an independent device is a deployment requirement, not established by tests.
import {DatabaseSync} from 'node:sqlite';
import {createPublicKey} from 'node:crypto';
import {canonical,sha,uid,must,exact,checked} from './contract.mjs';
export const OWNER_DOMAIN='GPTMAX_INDEPENDENT_OWNER_DECISION_V1';
export function ownerIntent(s,profile){return {actor_id:s.actor_id,project_id:s.project_id,core_revision:s.revision,core_epoch:s.policy.epoch,policy_id:s.policy.grant_id,policy_pin:s.policy_pin,approval_receipt:s.receipt,task_id:s.policy.task_id,task_pin:s.policy.task_pin,handoff:s.policy.handoff,engine:s.policy.engine,scope:s.policy.scope,policy_expires_at:s.policy.expires_at,snapshot_hash:s.snapshot_hash,execution_profile:profile};}
export class OwnerConfirmation {
 constructor(path,publicKey,{clock=Date.now,keyId='independent-owner-v1'}={}){
  must(publicKey?.type==='public'&&publicKey.asymmetricKeyType==='ed25519','independent_public_key_required');Object.assign(this,{publicKey,clock,keyId});
  this.db=new DatabaseSync(path);this.db.exec(`PRAGMA recursive_triggers=ON;PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;CREATE TABLE IF NOT EXISTS decisions(nonce TEXT PRIMARY KEY,intent TEXT NOT NULL,expires INTEGER NOT NULL,state TEXT NOT NULL,capability_id TEXT UNIQUE,decision_hash TEXT,key_pin TEXT NOT NULL);`);
  this.db.exec(`CREATE TABLE IF NOT EXISTS owner_proofs(capability_id TEXT PRIMARY KEY,nonce TEXT UNIQUE NOT NULL,intent TEXT NOT NULL,decision TEXT NOT NULL,key_pin TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS owner_starts(capability_id TEXT PRIMARY KEY,body TEXT NOT NULL);
   CREATE TRIGGER IF NOT EXISTS owner_decision_no_delete BEFORE DELETE ON decisions BEGIN SELECT RAISE(ABORT,'immutable_owner_decision'); END;
   CREATE TRIGGER IF NOT EXISTS owner_decision_no_replace BEFORE INSERT ON decisions WHEN EXISTS(SELECT 1 FROM decisions WHERE nonce=NEW.nonce OR capability_id=NEW.capability_id) BEGIN SELECT RAISE(ABORT,'immutable_owner_decision'); END;
   CREATE TRIGGER IF NOT EXISTS owner_decision_transition BEFORE UPDATE ON decisions WHEN
    NEW.nonce IS NOT OLD.nonce OR NEW.intent IS NOT OLD.intent OR NEW.expires IS NOT OLD.expires OR NEW.key_pin IS NOT OLD.key_pin OR NOT(
     (NEW.state=OLD.state AND NEW.capability_id IS OLD.capability_id AND NEW.decision_hash IS OLD.decision_hash) OR
     (OLD.state='PENDING' AND NEW.state IN('CONSUMED','DENIED') AND OLD.capability_id IS NULL AND NEW.capability_id IS NOT NULL AND NEW.decision_hash IS NOT NULL AND length(NEW.capability_id)=32 AND length(NEW.decision_hash)=64) OR
     (OLD.state IN('PENDING','CONSUMED','DENIED') AND NEW.state='REVOKED' AND NEW.capability_id IS OLD.capability_id AND NEW.decision_hash IS OLD.decision_hash)
    ) BEGIN SELECT RAISE(ABORT,'immutable_owner_decision'); END;
   CREATE TRIGGER IF NOT EXISTS owner_decision_unique_transition BEFORE UPDATE ON decisions
    WHEN EXISTS(SELECT 1 FROM decisions WHERE nonce<>OLD.nonce AND capability_id=NEW.capability_id)
    BEGIN SELECT RAISE(ABORT,'immutable_owner_decision'); END;`);
  for(const table of ['owner_proofs','owner_starts']){
   for(const op of ['UPDATE','DELETE'])this.db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_${op.toLowerCase()} BEFORE ${op} ON ${table} BEGIN SELECT RAISE(ABORT,'immutable_owner_proof'); END;`);
   this.db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_no_replace BEFORE INSERT ON ${table} WHEN EXISTS(SELECT 1 FROM ${table} WHERE capability_id=NEW.capability_id${table==='owner_proofs'?' OR nonce=NEW.nonce':''}) BEGIN SELECT RAISE(ABORT,'immutable_owner_proof'); END;`);
  }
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
  this.db.exec('BEGIN IMMEDIATE');try{
   const r=this.db.prepare("UPDATE decisions SET state=?,capability_id=?,decision_hash=? WHERE nonce=? AND state='PENDING'").run(p.decision==='approve'?'CONSUMED':'DENIED',capabilityId,sha(envelope),p.nonce);
   must(r.changes===1,'owner_denied_or_consumed');this.db.prepare('INSERT INTO owner_proofs VALUES(?,?,?,?,?)').run(capabilityId,p.nonce,canonical(intent),canonical(envelope),row.key_pin);this.db.exec('COMMIT');
  }catch(e){this.db.exec('ROLLBACK');throw e;}
  must(p.decision==='approve','owner_denied_or_consumed');return {expires_at:p.expires_at,decision_hash:sha(envelope)};
 }
 publicEvidence(capabilityId){
  const r=this.db.prepare('SELECT * FROM owner_proofs WHERE capability_id=?').get(capabilityId),row=this.db.prepare('SELECT * FROM decisions WHERE capability_id=?').get(capabilityId);
  must(r&&row,'owner_evidence_missing_reapproval_required');const intent=JSON.parse(r.intent),decision=JSON.parse(r.decision),p=checked(decision,this.publicKey,OWNER_DOMAIN);
  exact(p,['format','key_id','nonce','intent_sha256','issued_at','expires_at','decision']);must(p.format==='gptmax.owner-decision.v1'&&p.key_id===this.keyId&&p.nonce===r.nonce&&p.nonce===row.nonce&&p.intent_sha256===sha(intent)&&p.expires_at===row.expires&&p.decision==='approve'&&row.intent===r.intent&&row.decision_hash===sha(decision)&&row.key_pin===r.key_pin&&r.key_pin===sha(this.publicKey.export({type:'spki',format:'pem'})),'owner_evidence_binding');
  return {format:'gptmax.owner-public-proof.v1',capability_id:capabilityId,intent,decision};
 }
 assertCapability(capability,intent){const row=this.db.prepare('SELECT * FROM decisions WHERE capability_id=?').get(capability.capability_id);must(row?.state==='CONSUMED'&&row.key_pin===sha(this.publicKey.export({type:'spki',format:'pem'}))&&row.intent===canonical(intent)&&this.clock()<row.expires,'independent_owner_confirmation_required');this.publicEvidence(capability.capability_id);return true;}
 authorizeStart(capability,intent,run,lease){
  this.db.exec('BEGIN IMMEDIATE');try{
   this.assertCapability(capability,intent);must(!this.db.prepare('SELECT body FROM owner_starts WHERE capability_id=?').get(capability.capability_id),'owner_start_already_consumed');
   const proof=this.publicEvidence(capability.capability_id),body={format:'gptmax.owner-start.v1',capability_id:capability.capability_id,run_id:run,lease_id:lease,decision_hash:sha(proof.decision),authorized_at:this.clock()};
   this.db.prepare('INSERT INTO owner_starts VALUES(?,?)').run(capability.capability_id,canonical(body));this.db.exec('COMMIT');return body;
  }catch(e){this.db.exec('ROLLBACK');throw e;}
 }
 revoke(nonce){this.db.prepare("UPDATE decisions SET state='REVOKED' WHERE nonce=?").run(nonce);}
}
