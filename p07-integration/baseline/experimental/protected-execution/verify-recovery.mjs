// Independent, read-only historical backup verifier. Does not authorize or restore anything.
import {createHash,createPublicKey,verify} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {verifyTransportSmoke} from './verify-sdk-transport.mjs';
import {verifySdkBrokerEvidence} from './verify-sdk-broker.mjs';
const stable=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const hash=x=>createHash('sha256').update(typeof x==='string'?x:stable(x)).digest('hex');
const check=(v,m)=>{if(!v)throw Error(m);};
const pubHash=k=>hash((k?.type==='public'?k:createPublicKey(k)).export({type:'spki',format:'pem'}));
function signature(x,key,domain){check(x&&Object.keys(x).sort().join()==='payload,signature'&&/^[A-Za-z0-9_-]{86}$/.test(x.signature),'bad_envelope');check(verify(null,Buffer.from(domain+'\n'+stable(x.payload)),key,Buffer.from(x.signature,'base64url')),'bad_signature');return x.payload;}
export function verifyRecoveryEvidence(envelope,backupKey,coreKey,brokerKey){
 const p=signature(envelope,backupKey,'GPTMAX_SYNTHETIC_RECOVERY_BACKUP_V1');
 check(p.format==='gptmax.synthetic-recovery-backup.v1'&&p.project_id==='1'.repeat(32)&&p.actor_id==='synthetic-grant-owner'&&p.anchor_included===false&&p.execution_allowed===false,'scope_or_provenance');
 check(p.key_pins.core===pubHash(coreKey)&&p.key_pins.broker===pubHash(brokerKey),'wrong_inner_key_pins');
 const {sha256,...unsigned}=p.core_history;check(hash(unsigned)===sha256,'core_history_hash');
 for(const [name,rows]of Object.entries(p.core_history.payload))check(Array.isArray(rows)&&rows.length===p.core_history.counts[name]&&hash(rows)===p.core_history.hashes[name]&&rows.every(r=>r.project_id===p.project_id),'core_table_integrity');
 let entries=0,events=0,receipts=0,sdkReported=false,v2Entries=0;
 for(const s of [p.hosts.core,p.hosts.broker]){
  const ids=new Set();for(const r of s.entries){const d=JSON.parse(r.data),v2=d.capability.payload.format==='gptmax.execution-capability.v2',c=signature(d.capability,coreKey,v2?'GPTMAX_SDK_CAPABILITY_V2':'GPTMAX_EXECUTION_CAPABILITY_V1');
   if(v2){v2Entries++;check(c.execution_profile?.format==='gptmax.sdk-execution-profile.v2'&&['contract_fixture','pinned_sdk_scripted'].includes(c.execution_profile.mode),'v2_profile');}
   check(c.capability_id===r.id&&c.actor_id===p.actor_id&&c.project_id===p.project_id&&c.max_uses===1&&c.scope.private_memory_export===false,'capability_scope');
   check(!['CLAIMED','RUNNING','DISPATCHING','QUEUED','AWAITING_RECEIPT'].includes(d.state)&&!ids.has(r.id),'not_quiescent');ids.add(r.id);entries++;
   if(d.result){const x=signature(d.result,brokerKey,v2?'GPTMAX_SDK_BROKER_RESULT_V2':'GPTMAX_BROKER_RESULT_V1');check(x.capability_id===c.capability_id&&x.project_id===c.project_id&&x.run_id===d.run_id&&x.lease_id===d.lease_id&&x.scope_hash===hash(c.scope)&&x.task_transition===false&&x.requested_engine_executed===(v2&&c.execution_profile.mode==='pinned_sdk_scripted'),'result_binding');
    if(v2){const sdk=c.execution_profile.mode==='pinned_sdk_scripted',t=x.transcript,q=t.request;check(x.format==='gptmax.synthetic-sdk-broker-result.v2'&&x.transcript_sha256===hash(t)&&stable(x.execution_profile)===stable(c.execution_profile)&&stable(q.source)===stable(c.execution_profile.source)&&q.capability_id===c.capability_id&&q.project_id===c.project_id&&q.task_id===c.task_id&&q.run_id===d.run_id&&q.lease_id===d.lease_id&&q.handoff_hash===c.handoff.handoff_hash&&q.execution_identity===c.handoff.execution_identity&&q.source_revision===c.core_revision,'v2_transcript_binding');verifyTransportSmoke({format:'gptmax.sdk-transport-smoke.v1',actual_owner_approval:false,production:false,real_llm_executed:false,provider_calls:0,OS_isolation_verified:false,status:sdk?'PASS_PINNED_SDK_TRANSPORT_SYNTHETIC':'PASS_CONTRACT_TRANSPORT_NOT_SDK',SDK_executed:sdk,request:q,child_response:t.response,transport_receipt:t.receipt});sdkReported||=sdk;}
   }
   if(d.receipt){const x=signature(d.receipt,coreKey,v2?'GPTMAX_SDK_CORE_RECEIPT_V2':'GPTMAX_CORE_RECEIPT_V1');check(d.result&&x.capability_id===c.capability_id&&x.project_id===c.project_id&&x.run_id===d.run_id&&x.result_hash===hash(d.result)&&x.task_transition===false,'receipt_binding');if(v2)check(x.format==='gptmax.synthetic-core-sdk-receipt.v2'&&x.lease_id===d.lease_id&&x.profile_sha256===hash(c.execution_profile)&&x.transcript_sha256===d.result.payload.transcript_sha256&&x.sdk_execution_attested===false,'v2_receipt_binding');receipts++;}
  }
  let previous='0'.repeat(64),seq=0;for(const e of s.events){check(e.seq===++seq&&ids.has(e.entry_id)&&e.previous===previous&&e.hash===hash(previous+'\n'+e.body),'journal_integrity');previous=e.hash;events++;}
 }
 for(const row of p.hosts.core.entries){const c=JSON.parse(row.data),other=p.hosts.broker.entries.find(x=>x.id===row.id),b=other&&JSON.parse(other.data);if(c.capability.payload.format==='gptmax.execution-capability.v2'&&c.state==='FINISHED'&&b?.state==='FINISHED'){
  check(stable(c.result)===stable(b.result)&&stable(c.receipt)===stable(b.receipt),'v2_host_result_conflict');verifySdkBrokerEvidence({format:'gptmax.synthetic-protected-broker-evidence.v2',capability:c.capability,result:b.result,receipt:c.receipt,core_state:c.state,broker_state:b.state,core_events:p.hosts.core.events,broker_events:p.hosts.broker.events,capability_hash:hash(c.capability),production:false,owner_approval:'synthetic_fixture_only',SDK_executed:c.capability.payload.execution_profile.mode==='pinned_sdk_scripted',SDK_execution_attested:false,LLM_executed:false,OS_isolation_verified:false},coreKey,brokerKey);
 }}
 const starts=new Set(p.fences.map(x=>x.capability_id));check(starts.size===p.fences.length&&p.fences.every(x=>x.actor_id===p.actor_id&&x.project_id===p.project_id)&&p.results.every(x=>starts.has(x.capability_id)),'authority_history_scope');
 return {status:'PASS_SYNTHETIC_RECOVERY_HISTORICAL_INTEGRITY',backup_sha256:hash(envelope),source_generation:p.authority_pin.generation,host_entries:entries,host_events:events,host_receipts:receipts,authority_starts:p.fences.length,authority_results:p.results.length,execution_authorized:false,anchor_validated_as_current:false,production:false,SDK_executed:sdkReported,LLM_executed:false,...(v2Entries?{v2_host_entries:v2Entries,SDK_execution_attested:false}:{})};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){check(process.argv.length===6,'usage: verify-recovery.mjs BACKUP_JSON BACKUP_PUBLIC_PEM CORE_PUBLIC_PEM BROKER_PUBLIC_PEM');console.log(JSON.stringify(verifyRecoveryEvidence(JSON.parse(readFileSync(process.argv[2],'utf8')),...process.argv.slice(3).map(p=>readFileSync(p))),null,2));}
