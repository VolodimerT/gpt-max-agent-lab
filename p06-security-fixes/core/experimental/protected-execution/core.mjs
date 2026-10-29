import {Store} from './store.mjs';
import {createPublicKey} from 'node:crypto';
import {OwnerConfirmation,ownerIntent} from './owner-confirmation.mjs';
import {canonical,sha,uid,must,deny,signed,checked,validateCapability,validateResult,CAP_DOMAIN,RESULT_DOMAIN,RECEIPT_DOMAIN} from './contract.mjs';
import {validateExecutionProfile,validateExecutionResult,capDomain,resultDomain,receiptDomain,sdkReceiptPayload} from './contract.mjs';
const terminal=new Set(['FINISHED','CANCELLED','TIMED_OUT','INDETERMINATE','DENIED']);
const publicPin=k=>sha((k?.type==='public'?k:createPublicKey(k)).export({type:'spki',format:'der'}));
const freeze=x=>{if(x&&typeof x==='object'){for(const v of Object.values(x))freeze(v);Object.freeze(x);}return x;};
export class Core {
 constructor({path,authority,actor,project,enabled=false,capabilityKey,brokerResultKey,brokerPeer,clock=Date.now,leaseMs=2000,sdkV2Enabled=false,sdkProfile=null,ownerConfirmation=null,requireIndependentAuthorization=true,syntheticFixture=false}){
  must(typeof requireIndependentAuthorization==='boolean'&&typeof syntheticFixture==='boolean'&&typeof sdkV2Enabled==='boolean','authorization_config');
  must(sdkV2Enabled||sdkProfile===null,'sdk_profile_flag_mismatch');
  const profile=sdkV2Enabled?freeze(structuredClone(validateExecutionProfile(sdkProfile))):null;
  if(syntheticFixture)must(actor==='synthetic-grant-owner'&&project==='1'.repeat(32)&&(!profile||profile.mode==='contract_fixture'),'synthetic_fixture_scope_or_profile');
  must(requireIndependentAuthorization||syntheticFixture,'authorization_disable_requires_explicit_fixture');
  must(leaseMs>=50&&leaseMs<=5000,'invalid_lease');
  // Pin the constructor's trust mode. Mutating a flag/profile cannot downgrade a live instance.
  for(const [name,value]of Object.entries({sdkProfile:profile,syntheticFixture,requireIndependentAuthorization,actor,project}))Object.defineProperty(this,name,{value,enumerable:true,writable:false,configurable:false});
  this.store=new Store(path);Object.assign(this,{authority,enabled,capabilityKey,brokerResultKey,brokerPeer,clock,leaseMs,ownerConfirmation});
 }
 close(){this.store.close();}
 gate(){must(this.enabled===true,'execution_disabled');}
 requiresIndependentAuthorization(){return this.requireIndependentAuthorization||this.sdkProfile?.mode==='pinned_sdk_scripted';}
 sdkOwnerGate(){if(this.requiresIndependentAuthorization()){must(this.ownerConfirmation instanceof OwnerConfirmation,'independent_owner_confirmation_required');must(this.authority.continuityProtected===true,'independent_continuity_witness_required');const witnessKey=this.authority.continuityWitnessKey?.();must(witnessKey?.type==='public'&&witnessKey.asymmetricKeyType==='ed25519','independent_witness_public_key_required');this.ownerConfirmation.assertDistinctKeys(this.capabilityKey,this.brokerResultKey,witnessKey);must(![this.capabilityKey,this.brokerResultKey].some(k=>publicPin(k)===publicPin(witnessKey)),'witness_key_must_be_independent');}}
 async approvalReview({project_id,policy_id}){this.gate();this.sdkOwnerGate();must(this.ownerConfirmation instanceof OwnerConfirmation&&project_id===this.project,'independent_owner_confirmation_required');const s=await this.authority(policy_id),intent=ownerIntent(s,this.sdkProfile);return {challenge:this.ownerConfirmation.challenge(intent),intent};}
 async approvalChallenge(args){return (await this.approvalReview(args)).challenge;}
 async current(c){
  this.sdkOwnerGate();
  this.gate();validateCapability(c);must(this.sdkProfile?c.format==='gptmax.execution-capability.v2'&&canonical(c.execution_profile)===canonical(this.sdkProfile):c.format==='gptmax.execution-capability.v1','core_execution_profile_denied');must(c.actor_id===this.actor&&c.project_id===this.project&&c.broker_peer===this.brokerPeer,'core_scope');
  const s=await this.authority(c.policy_id),d=s.policy;
  must(s.actor_id===c.actor_id&&s.project_id===c.project_id&&s.revision===c.core_revision&&d.epoch===c.core_epoch&&d.state==='approved'&&Date.parse(d.expires_at)>this.clock(),'policy_stale');
  must(canonical(s.policy_pin)===canonical(c.policy_pin)&&canonical(s.receipt)===canonical(c.approval_receipt)&&d.task_id===c.task_id&&canonical(d.task_pin)===canonical(c.task_pin)&&canonical(d.handoff)===canonical(c.handoff)&&canonical(d.engine)===canonical(c.engine)&&canonical(d.scope)===canonical(c.scope),'policy_binding');
  if(this.requiresIndependentAuthorization())this.ownerConfirmation.assertCapability(c,ownerIntent(s,this.sdkProfile));
  must(this.clock()>=c.issued_at&&this.clock()<c.expires_at,'capability_expired');return s;
 }
 async issue({project_id,policy_id,idempotency_key,owner_assertion=null}){
  this.sdkOwnerGate();
  this.gate();must(project_id===this.project&&typeof idempotency_key==='string'&&/^[A-Za-z0-9_-]{16,100}$/.test(idempotency_key),'issue_scope');
  const s=await this.authority(policy_id),d=s.policy,now=this.clock();
  must(s.actor_id===this.actor&&s.project_id===this.project&&d.grant_id===policy_id,'issue_scope');
  const requestHash=sha({project_id,policy_id,snapshot_hash:s.snapshot_hash,...(this.sdkProfile?{execution_profile:this.sdkProfile}:{})});
  const prior=this.store.byRequest(idempotency_key);
  if(prior){must(prior.request_hash===requestHash,'idempotency_conflict');await this.current(prior.capability.payload);return prior.capability;}
  const c={format:'gptmax.execution-capability.v1',capability_id:uid(),issuer:'synthetic-core',audience:'synthetic-broker',broker_peer:this.brokerPeer,core_epoch:d.epoch,project_id,actor_id:this.actor,core_revision:s.revision,policy_id,policy_pin:s.policy_pin,approval_receipt:s.receipt,task_id:d.task_id,task_pin:d.task_pin,handoff:d.handoff,engine:d.engine,scope:d.scope,issued_at:now,expires_at:Math.min(now+60000,Date.parse(d.expires_at)),max_uses:1};
  if(this.sdkProfile){c.format='gptmax.execution-capability.v2';c.execution_profile=structuredClone(this.sdkProfile);}
  if(this.requiresIndependentAuthorization()){const proof=this.ownerConfirmation.consume(owner_assertion,ownerIntent(s,this.sdkProfile),c.capability_id);c.expires_at=Math.min(c.expires_at,proof.expires_at);}
  await this.current(c);const envelope=signed(c,this.capabilityKey,capDomain(c));
  const authorization=this.requiresIndependentAuthorization()?{owner:this.ownerConfirmation.publicEvidence(c.capability_id)}:null;
  return this.store.transaction(()=>{
   const p=this.store.byRequest(idempotency_key);if(p){must(p.request_hash===requestHash,'idempotency_conflict');return p.capability;}
   const identity=sha([project_id,c.core_epoch,c.handoff.execution_identity]);
   const row={capability:envelope,request_hash:requestHash,state:'ISSUED',run_id:null,lease_id:null,lease_until:null,started_at:null,result:null,receipt:null,...(authorization?{authorization}:{})};
   try{this.store.insert(c.capability_id,identity,idempotency_key,row);}catch(e){if(/UNIQUE|immutable_entry_identity/.test(String(e.message)))deny('identity_already_issued');throw e;}
   this.store.event(c.capability_id,'capability_issued',{capability_hash:sha(envelope),policy_hash:c.policy_pin.content_hash,...(authorization?{owner_proof_sha256:sha(authorization.owner)}:{})});return envelope;
  });
 }
 read(id){const r=this.store.get(id);must(r,'unknown_capability');return r;}
 expire(r,id){
  const now=this.clock();if(!terminal.has(r.state)&&(now>=r.capability.payload.expires_at||r.lease_until!==null&&now>=r.lease_until||r.started_at!==null&&now>=r.started_at+30000)){
   r.state='TIMED_OUT';this.store.save(id,r);this.store.event(id,'timed_out');
  }return r;
 }
 status(id){return this.store.transaction(()=>this.expire(this.read(id),id));}
 cancel(id,actor,project){
  must(actor===this.actor&&project===this.project,'cancel_scope');return this.store.transaction(()=>{const r=this.expire(this.read(id),id);if(!terminal.has(r.state)){r.state='CANCELLED';this.store.save(id,r);this.store.event(id,'cancelled');}return this.public(r);});
 }
 public(r){return {state:r.state,run_id:r.run_id,lease_id:r.lease_id,lease_until:r.lease_until,receipt:r.receipt,task_transition:false};}
 async operation(kind,args,peer){
  this.gate();must(peer===this.brokerPeer,'broker_peer_denied');
  const id=args.capability_id,r=this.status(id),c=r.capability.payload;
  must(args.run_id&&/^[a-f0-9]{32}$/.test(args.run_id),'invalid_run');
  if(kind==='status'){must(r.run_id===args.run_id,'run_binding');return this.public(r);}
  if(kind==='complete'&&r.state==='FINISHED'){
   must(r.run_id===args.run_id&&r.lease_id===args.lease_id&&sha(r.result)===sha(args.result),'result_conflict');return this.public(r);
  }
  must(!terminal.has(r.state),'execution_terminal');
  let current;try{current=await this.current(c);}catch(e){this.store.transaction(()=>{const x=this.read(id);if(!terminal.has(x.state)){x.state='DENIED';this.store.save(id,x);this.store.event(id,'revalidation_denied',{reason:e.code||'policy_unavailable'});}});throw e;}
  let startAuthorization=null;
  let result;
  if(kind==='complete'){result=checked(args.result,this.brokerResultKey,resultDomain(c));validateExecutionResult(result,c,args.run_id,args.lease_id,this.clock());}
  // Consume at the POLICY authority's linearization point before a host start CAS.
  // Losing either response/CAS spends the right without reauthorizing the tool.
  if(kind==='start'&&r.state==='CLAIMED'){
   must(r.run_id===args.run_id&&r.lease_id===args.lease_id,'lease_binding');
   must(typeof this.authority.startFence==='function','authority_fence_required');
   const owner_start=this.requiresIndependentAuthorization()?this.ownerConfirmation.authorizeStart(c,ownerIntent(current,this.sdkProfile),args.run_id,args.lease_id):null;
   const fence=await this.authority.startFence(c,args.run_id,args.lease_id);must(fence?.accepted===true,'authority_fence_denied');
   if(this.requiresIndependentAuthorization()){must(fence.witness_evidence,'independent_witness_evidence_required');this.ownerConfirmation.assertCapability(c,ownerIntent(current,this.sdkProfile));startAuthorization={owner:r.authorization.owner,owner_start,witness:fence.witness_evidence};}
  }
  if(kind==='complete'){
   must(r.run_id===args.run_id&&r.lease_id===args.lease_id,'lease_binding');
   must(typeof this.authority.resultFence==='function','authority_fence_required');
   must((await this.authority.resultFence(c,args.run_id,args.lease_id,args.result))?.accepted===true,'authority_fence_denied');
  }
  return this.store.transaction(()=>{
   const x=this.expire(this.read(id),id);must(!terminal.has(x.state),'execution_terminal');
   must(sha(x.capability)===sha(r.capability),'capability_changed');
   if(kind==='claim'){
    must(args.capability_hash===sha(x.capability),'capability_hash');
    if(x.state==='ISSUED'){x.state='CLAIMED';x.run_id=args.run_id;x.lease_id=uid();x.lease_until=Math.min(this.clock()+this.leaseMs,c.expires_at);this.store.event(id,'claimed',{run_id:x.run_id,lease_id:x.lease_id});}
    else must(x.run_id===args.run_id&&x.state==='CLAIMED','already_consumed');
   }else{
    must(x.run_id===args.run_id&&x.lease_id===args.lease_id,'lease_binding');
    if(kind==='start'){
     // A repeated start NEVER re-authorizes a tool. Lost start response => indeterminate, no replay.
     if(x.state==='RUNNING')return {...this.public(x),execute:false};
     must(x.state==='CLAIMED','invalid_transition');x.state='RUNNING';x.started_at=this.clock();if(startAuthorization)x.authorization=startAuthorization;this.store.event(id,'started',startAuthorization?{authorization_sha256:sha(startAuthorization)}:{});
    }else if(kind==='heartbeat'){must(x.state==='RUNNING','invalid_transition');x.lease_until=Math.min(this.clock()+this.leaseMs,c.expires_at,x.started_at+30000);this.store.event(id,'lease_renewed');}
    else if(kind==='complete'){
     must(x.state==='RUNNING','invalid_transition');x.state='FINISHED';x.result=args.result;
     const journal_head=this.store.event(id,'result_verified',{result_hash:sha(args.result),task_transition:false});
     const payload=c.format==='gptmax.execution-capability.v2'?sdkReceiptPayload(c,x.run_id,x.lease_id,args.result,journal_head):{format:'gptmax.synthetic-core-execution-receipt.v1',capability_id:id,project_id:c.project_id,task_id:c.task_id,run_id:x.run_id,result_hash:sha(args.result),journal_head,task_transition:false};
     x.receipt=signed(payload,this.capabilityKey,receiptDomain(c));
    }else deny('unsupported_operation');
   }
   this.store.save(id,x);return {...this.public(x),...(kind==='start'?{execute:true}:{})};
  });
 }
}
