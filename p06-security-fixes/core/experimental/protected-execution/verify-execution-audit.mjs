// Separate public verifier: no DB, audit preparer, contract or runtime validators.
import {createHash,createPublicKey,verify} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {verifyAuthorizationEvidence} from './verify-authorization.mjs';
const canonical=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const hash=x=>createHash('sha256').update(typeof x==='string'||Buffer.isBuffer(x)?x:canonical(x)).digest('hex');
const check=(x,m)=>{if(!x)throw Error(m);},shape=(x,keys)=>check(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join('|')===keys.split(',').sort().join('|'),'execution_audit_shape');
const h=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),id=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
function publicKey(k){check(typeof k==='string'&&k.startsWith('-----BEGIN PUBLIC KEY-----'),'execution_audit_public_key_required');const p=createPublicKey(k);check(p.asymmetricKeyType==='ed25519','execution_audit_key_type');return p;}
export function verifyExecutionAuditEvidence(e,trust){
 shape(e,'format,authorization,audit,production,external_audit_service_attested');
 check(e.format==='gptmax.synthetic-execution-audit-evidence.v1'&&e.production===false&&e.external_audit_service_attested===false,'execution_audit_provenance');
 shape(trust,'authorization,audit');shape(trust.audit,'public_pem,key_id,generation,expected_checkpoint_sha256,previous_checkpoint_sha256,as_of,max_age_ms');
 const result=verifyAuthorizationEvidence(e.authorization,trust.authorization),t=trust.audit,key=publicKey(t.public_pem),keyPin=hash(key.export({type:'spki',format:'der'}));
 for(const n of ['core','broker','owner','witness'])check(keyPin!==hash(publicKey(trust.authorization[n+'_public_pem']).export({type:'spki',format:'der'})),'execution_audit_key_separation');
 check(typeof t.key_id==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(t.key_id)&&Number.isSafeInteger(t.generation)&&t.generation>=1&&h(t.expected_checkpoint_sha256)&&h(t.previous_checkpoint_sha256)&&Number.isSafeInteger(t.as_of)&&Number.isSafeInteger(t.max_age_ms)&&t.max_age_ms>=0&&t.max_age_ms<=60000,'execution_audit_trust');
 shape(e.audit,'checkpoint,marker,prefix_head');const a=e.audit,env=a.checkpoint;shape(env,'payload,signature');
 check(hash(env)===t.expected_checkpoint_sha256,'execution_audit_external_pin');
 check(typeof env.signature==='string'&&/^[A-Za-z0-9_-]{86}$/.test(env.signature)&&verify(null,Buffer.from('GPTMAX_AUDIT_CHECKPOINT_V1\n'+canonical(env.payload)),key,Buffer.from(env.signature,'base64url')),'execution_audit_signature');
 const p=env.payload,c=e.authorization.wire.capability.payload;shape(p,'format,actor_id,project_id,key_id,generation,previous_checkpoint_sha256,count,head,created_at');
 check(p.format==='gptmax.audit-checkpoint.v1'&&p.actor_id===c.actor_id&&p.project_id===c.project_id&&p.key_id===t.key_id&&p.generation===t.generation&&p.previous_checkpoint_sha256===t.previous_checkpoint_sha256&&Number.isSafeInteger(p.count)&&p.count>=1&&h(p.head)&&Number.isSafeInteger(p.created_at)&&p.created_at<=t.as_of&&t.as_of-p.created_at<=t.max_age_ms,'execution_audit_scope_or_stale');
 const m=a.marker;shape(m,'request_id,actor_id,project_id,event,outcome,created_at');
 check(id(m.request_id)&&m.actor_id===c.actor_id&&m.project_id===c.project_id&&m.event==='synthetic.execution.receipt.'+hash(e.authorization.wire.receipt)&&m.outcome==='synthetic_only'&&m.created_at===new Date(p.created_at).toISOString()&&p.created_at>=e.authorization.authorization.owner_start.authorized_at,'execution_audit_receipt_binding');
 check(h(a.prefix_head)&&(p.count!==1||a.prefix_head==='0'.repeat(64))&&hash(a.prefix_head+'\n'+canonical(m))===p.head,'execution_audit_marker_membership');
 return {...result,status:'PASS_SYNTHETIC_RECEIPT_AUDIT_CHAIN',audit_checkpoint_verified:true,audit_checkpoint_sha256:hash(env),audit_marker_sha256:hash(m),audit_prefix_rows:p.count,audit_verification_as_of:t.as_of,audit_scope:'RECEIPT_MARKER_AND_EXTERNALLY_PINNED_PREFIX_HEAD',historical_rows_independently_recomputed:false,audit_freshness_currently_verified:false,external_audit_service_attested:false,admin_immutable:false};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 try{check(process.argv.length===4,'usage: verify-execution-audit.mjs EVIDENCE_JSON INDEPENDENT_PUBLIC_TRUST_JSON');console.log(JSON.stringify(verifyExecutionAuditEvidence(JSON.parse(readFileSync(process.argv[2],'utf8')),JSON.parse(readFileSync(process.argv[3],'utf8'))),null,2));}
 catch(e){console.error(JSON.stringify({status:'REJECTED',code:e.message}));process.exitCode=1;}
}
