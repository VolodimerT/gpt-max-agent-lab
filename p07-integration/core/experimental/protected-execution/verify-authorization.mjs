// Independent cryptographic/binding verifier. No Core, Broker, owner/witness/contract validators.
// Operator supplies trusted public keys/pin independently, never from the executor's bundle.
import {createHash,createPublicKey,verify} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {verifySdkBrokerEvidence} from './verify-sdk-broker.mjs';
const canonical=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const hash=x=>createHash('sha256').update(typeof x==='string'||Buffer.isBuffer(x)?x:canonical(x)).digest('hex');
const check=(x,m)=>{if(!x)throw Error(m);},same=(x,y)=>canonical(x)===canonical(y);
const shape=(x,keys)=>check(x&&same(Object.keys(x).sort(),keys.split(',').sort()),'authorization_shape');
const h=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),id=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
function publicKey(k){check(typeof k==='string'?k.startsWith('-----BEGIN PUBLIC KEY-----'):k?.type==='public','authorization_public_key_required');const p=k?.type==='public'?k:createPublicKey(k);check(p.asymmetricKeyType==='ed25519','authorization_key_type');return p;}
function signature(e,key,domain){shape(e,'payload,signature');check(typeof e.signature==='string'&&/^[A-Za-z0-9_-]{86}$/.test(e.signature)&&verify(null,Buffer.from(domain+'\n'+canonical(e.payload)),key,Buffer.from(e.signature,'base64url')),'authorization_signature');return e.payload;}
export function verifyAuthorizationEvidence(e,trust){
 shape(e,'format,wire,authorization,production,real_owner_attested,external_witness_deployment_attested');
 check(e.format==='gptmax.synthetic-authorization-evidence.v1'&&e.production===false&&e.real_owner_attested===false&&e.external_witness_deployment_attested===false,'authorization_provenance');
 shape(trust,'core_public_pem,broker_public_pem,owner_public_pem,witness_public_pem,owner_key_id,authority_pin');
 const keys=['core','broker','owner','witness'].map(n=>publicKey(trust[n+'_public_pem'])),pins=keys.map(k=>hash(k.export({type:'spki',format:'der'})));check(new Set(pins).size===4,'authorization_key_separation');
 const result=verifySdkBrokerEvidence(e.wire,keys[0],keys[1]),c=e.wire.capability.payload,r=e.wire.result.payload;
 const a=e.authorization;shape(a,'owner,owner_start,witness');const own=a.owner;shape(own,'format,capability_id,intent,decision');
 check(own.format==='gptmax.owner-public-proof.v1'&&own.capability_id===c.capability_id,'owner_capability_binding');
 const intent=own.intent;shape(intent,'actor_id,project_id,core_revision,core_epoch,policy_id,policy_pin,approval_receipt,task_id,task_pin,handoff,engine,scope,policy_expires_at,snapshot_hash,execution_profile');
 for(const k of ['actor_id','project_id','core_revision','core_epoch','policy_id','policy_pin','approval_receipt','task_id','task_pin','handoff','engine','scope','execution_profile'])check(same(intent[k],c[k]),'owner_intent_binding');
 check(h(intent.snapshot_hash)&&Number.isFinite(Date.parse(intent.policy_expires_at))&&Date.parse(intent.policy_expires_at)>=c.expires_at,'owner_policy_expiry');
 const d=signature(own.decision,keys[2],'GPTMAX_INDEPENDENT_OWNER_DECISION_V1');shape(d,'format,key_id,nonce,intent_sha256,issued_at,expires_at,decision');
 check(d.format==='gptmax.owner-decision.v1'&&typeof trust.owner_key_id==='string'&&d.key_id===trust.owner_key_id&&id(d.nonce)&&d.intent_sha256===hash(intent)&&d.decision==='approve','owner_decision_binding');
 check(Number.isSafeInteger(d.issued_at)&&Number.isSafeInteger(d.expires_at)&&d.issued_at<=c.issued_at&&d.expires_at>c.issued_at&&d.expires_at>=c.expires_at&&d.expires_at-d.issued_at<=60000,'owner_decision_time');
 const start=a.owner_start;shape(start,'format,capability_id,run_id,lease_id,decision_hash,authorized_at');
 check(start.format==='gptmax.owner-start.v1'&&start.capability_id===c.capability_id&&start.run_id===r.run_id&&start.lease_id===r.lease_id&&start.decision_hash===hash(own.decision)&&Number.isSafeInteger(start.authorized_at)&&start.authorized_at>=c.issued_at&&start.authorized_at<c.expires_at,'owner_start_binding');
 const w=a.witness;shape(w,'request,response');const q=w.request;shape(q,'format,operation,nonce,pin,binding');shape(q.pin,'project_id,actor_id,store_id,generation,epoch');
 shape(trust.authority_pin,'project_id,actor_id,store_id,generation,epoch');
 check(q.format==='gptmax.witness-request.v1'&&q.operation==='consume_execution'&&id(q.nonce)&&same(q.pin,trust.authority_pin)&&q.pin.project_id===c.project_id&&q.pin.actor_id===c.actor_id&&q.pin.epoch===c.core_epoch&&id(q.pin.store_id)&&Number.isSafeInteger(q.pin.generation)&&q.pin.generation>=1,'witness_authority_binding');
 check(same(q.binding,{identity:hash([c.project_id,c.handoff.execution_identity]),capability_sha256:hash(c),run_id:r.run_id,lease_id:r.lease_id}),'witness_execution_binding');
 const p=signature(w.response,keys[3],'GPTMAX_CONTINUITY_WITNESS_V1');shape(p,'format,request_sha256,nonce,accepted,observed_at');
 check(p.format==='gptmax.witness-response.v1'&&p.request_sha256===hash(q)&&p.nonce===q.nonce&&p.accepted===true&&Number.isSafeInteger(p.observed_at)&&p.observed_at>=start.authorized_at-5000&&p.observed_at<=c.expires_at+5000,'witness_response_binding');
 const events=e.wire.core_events.filter(x=>x.entry_id===c.capability_id).map(x=>({...JSON.parse(x.body),hash:x.hash}));
 const issued=events.filter(x=>x.event==='capability_issued'),claimed=events.filter(x=>x.event==='claimed'),started=events.filter(x=>x.event==='started'),finished=events.filter(x=>x.event==='result_verified');
 check(issued.length===1&&claimed.length===1&&started.length===1&&finished.length===1&&issued[0].sequence<claimed[0].sequence&&claimed[0].sequence<started[0].sequence&&started[0].sequence<finished[0].sequence,'authorization_journal_order');
 check(issued[0].owner_proof_sha256===hash(own)&&started[0].authorization_sha256===hash(a)&&finished[0].hash===e.wire.receipt.payload.journal_head,'authorization_receipt_anchor');
 return {status:'PASS_SYNTHETIC_AUTHORIZATION_CHAIN',mode:result.mode,capability_id:c.capability_id,run_id:r.run_id,owner_proof_sha256:hash(own),witness_proof_sha256:hash(w),authorization_sha256:hash(a),core_receipt_sha256:hash(e.wire.receipt),owner_signature_verified:true,witness_signature_verified:true,SDK_execution_reported:result.SDK_execution_reported,SDK_execution_attested:false,real_owner_attested:false,external_witness_deployment_attested:false,revocation_currently_verified:false,audit_checkpoint_verified:false,production:false,task_transition:false};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 try{check(process.argv.length===4,'usage: verify-authorization.mjs EVIDENCE_JSON INDEPENDENT_TRUST_JSON');console.log(JSON.stringify(verifyAuthorizationEvidence(JSON.parse(readFileSync(process.argv[2],'utf8')),JSON.parse(readFileSync(process.argv[3],'utf8'))),null,2));}
 catch(e){console.error(JSON.stringify({status:'REJECTED',code:e.message}));process.exitCode=1;}
}
