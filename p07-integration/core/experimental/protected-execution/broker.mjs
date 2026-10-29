import {Store} from './store.mjs';
import {canonical,sha,must,exact,checked,signed,validateCapability,resultPayload,validateResult,CAP_DOMAIN,RESULT_DOMAIN,RECEIPT_DOMAIN} from './contract.mjs';
import {fixedTool} from './fixed-tool.mjs';
import {validateExecutionProfile,validateExecutionResult,capDomain,resultDomain,receiptDomain,sdkResultPayload,validateSdkReceipt} from './contract.mjs';
const terminal=new Set(['FINISHED','CANCELLED','TIMED_OUT','INDETERMINATE','DENIED']);
export class Broker {
 constructor({path,enabled=false,project,peer,capabilityKey,resultKey,coreClient,clock=Date.now,tool=fixedTool,timeoutMs=30000,heartbeatMs=250,sdkV2Enabled=false,sdkProfile=null}){
  must(timeoutMs>=20&&timeoutMs<=30000&&heartbeatMs>=10&&heartbeatMs<=1000,'invalid_runtime');
  this.sdkProfile=sdkV2Enabled===true?structuredClone(validateExecutionProfile(sdkProfile)):null;
  this.executorKind=tool.executorKind??'synthetic_node_fixed_tool_no_sdk';must(this.sdkProfile?this.executorKind==='source_pinned_python_transport_v2':['synthetic_node_fixed_tool_no_sdk','synthetic_python_transport_fixture_no_sdk'].includes(this.executorKind),'unactivated_executor_profile');
  this.store=new Store(path);Object.assign(this,{enabled,project,peer,capabilityKey,resultKey,coreClient,clock,tool,timeoutMs,heartbeatMs});this.pending=new Map();
 }
 close(){must(this.pending.size===0,'broker_busy');this.store.close();}
 validate(envelope){
  must(this.enabled===true,'execution_disabled');const kind=this.sdkProfile?'gptmax.execution-capability.v2':'gptmax.execution-capability.v1';must(envelope?.payload?.format===kind,'broker_execution_profile_denied');const c=checked(envelope,this.capabilityKey,capDomain(envelope.payload));validateCapability(c);
  if(this.sdkProfile)must(canonical(c.execution_profile)===canonical(this.sdkProfile),'broker_execution_profile_denied');
  must(c.project_id===this.project&&c.broker_peer===this.peer&&this.clock()>=c.issued_at&&this.clock()<c.expires_at,'broker_scope_or_expiry');return c;
 }
 accept(args){
  exact(args,['capability','run_id','idempotency_key']);const c=this.validate(args.capability);
  must(/^[a-f0-9]{32}$/.test(args.run_id)&&typeof args.idempotency_key==='string'&&/^[A-Za-z0-9_-]{16,100}$/.test(args.idempotency_key),'invalid_request');
  return this.store.transaction(()=>{
   const prior=this.store.get(c.capability_id),keyed=this.store.byRequest(args.idempotency_key);
   if(prior||keyed){must(prior&&keyed&&prior.idempotency_key===args.idempotency_key&&prior.run_id===args.run_id&&sha(prior.capability)===sha(args.capability),'idempotency_conflict');return prior;}
   const row={capability:args.capability,run_id:args.run_id,idempotency_key:args.idempotency_key,state:'QUEUED',lease_id:null,result:null,receipt:null,error:null};
   this.store.insert(c.capability_id,sha([c.project_id,c.core_epoch,c.handoff.execution_identity]),args.idempotency_key,row);this.store.event(c.capability_id,'queued',{capability_hash:sha(args.capability)});return row;
  });
 }
 public(r){return {capability_id:r.capability.payload.capability_id,state:r.state,run_id:r.run_id,receipt:r.receipt,error:r.error,task_transition:false};}
 async submit(args){const row=this.accept(args);await this.drive(row.capability.payload.capability_id);return this.public(this.store.get(row.capability.payload.capability_id));}
 async call(path,row,extra={}){return this.coreClient(path,{capability_id:row.capability.payload.capability_id,run_id:row.run_id,...extra});}
 mark(id,state,error=null){return this.store.transaction(()=>{const r=this.store.get(id);must(r,'unknown_run');if(!terminal.has(r.state)){r.state=state;r.error=error;this.store.save(id,r);this.store.event(id,state.toLowerCase(),{reason:error});}return r;});}
 async reconcile(id){
  const r=this.store.get(id);must(r,'unknown_run');if(terminal.has(r.state))return this.public(r);
  // No stale process may run concurrently with recovery. Operator must fence the old host first.
  must(!this.pending.has(id),'run_active');
  if(r.state==='QUEUED')return this.drive(id).then(()=>this.public(this.store.get(id)));
  try{
   const s=await this.call('/status',r);
   if(s.state==='FINISHED'&&r.result){await this.acceptReceipt(id,r,s);return this.public(this.store.get(id));}
   if(['CANCELLED','TIMED_OUT','DENIED'].includes(s.state))this.mark(id,s.state,'core_terminal');
   else this.mark(id,'INDETERMINATE','crash_after_dispatch_no_reexecution');
  }catch{this.mark(id,'INDETERMINATE','core_status_unavailable');}return this.public(this.store.get(id));
 }
 async acceptReceipt(id,row,status){
  const c=row.capability.payload,p=checked(status.receipt,this.capabilityKey,receiptDomain(c));
  if(c.format==='gptmax.execution-capability.v2')validateSdkReceipt(p,c,row.run_id,row.lease_id,row.result);
  else{
  exact(p,['format','capability_id','project_id','task_id','run_id','result_hash','journal_head','task_transition']);
  must(p.format==='gptmax.synthetic-core-execution-receipt.v1'&&p.capability_id===id&&p.project_id===c.project_id&&p.task_id===c.task_id&&p.run_id===row.run_id&&p.result_hash===sha(row.result)&&/^[a-f0-9]{64}$/.test(p.journal_head)&&p.task_transition===false,'core_receipt_binding');
  }
  this.store.transaction(()=>{const r=this.store.get(id);must(!terminal.has(r.state),'broker_terminal');r.state='FINISHED';r.receipt=status.receipt;this.store.save(id,r);this.store.event(id,'receipt_accepted',{receipt_hash:sha(status.receipt)});});
 }
 drive(id){
  if(this.pending.has(id))return this.pending.get(id);
  const run=this.run(id).finally(()=>this.pending.delete(id));this.pending.set(id,run);return run;
 }
 async run(id){
  const acquired=this.store.transaction(()=>{const r=this.store.get(id);if(r.state!=='QUEUED')return false;r.state='DISPATCHING';this.store.save(id,r);this.store.event(id,'dispatching');return true;});
  if(!acquired)return;
  let row=this.store.get(id),controller=new AbortController(),timer,heartbeat,leaseTimer,watchBusy=false,active=true;
  try{
   const c=this.validate(row.capability),claim=await this.call('/claim',row,{capability_hash:sha(row.capability)});
   must(claim.state==='CLAIMED','claim_denied');row.lease_id=claim.lease_id;
   this.store.transaction(()=>{this.store.save(id,row);this.store.event(id,'lease_received',{lease_id:row.lease_id});});
   const start=await this.call('/start',row,{lease_id:row.lease_id});must(start.execute===true&&start.state==='RUNNING'&&start.lease_id===row.lease_id&&start.run_id===row.run_id,'start_not_replayable');
   must(start.lease_until>this.clock()&&c.expires_at>this.clock(),'lease_expired_before_tool');
   row.state='RUNNING';this.store.transaction(()=>{this.store.save(id,row);this.store.event(id,'tool_authorized');});
   let abortReject;
   const abortPromise=new Promise((_,no)=>{abortReject=no;});
   const abort=reason=>{abortReject(Object.assign(Error(reason),{code:reason}));controller.abort();};
   const renew=until=>{clearTimeout(leaseTimer);const ms=until-this.clock();if(ms<=0)abort('lease_expired');else leaseTimer=setTimeout(()=>abort('lease_expired'),ms);};
   renew(start.lease_until);
   timer=setTimeout(()=>abort('tool_timeout'),Math.min(this.timeoutMs,c.expires_at-this.clock(),30000));
   heartbeat=setInterval(async()=>{if(watchBusy||!active)return;watchBusy=true;try{const s=await this.call('/heartbeat',row,{lease_id:row.lease_id});if(active){if(s.state!=='RUNNING'||s.run_id!==row.run_id||s.lease_id!==row.lease_id)abort('core_terminal');else renew(s.lease_until);}}catch{if(active)abort('revalidation_or_transport_failed');}finally{watchBusy=false;}},this.heartbeatMs);
   const output=await Promise.race([this.tool({signal:controller.signal,capability:c,run_id:row.run_id,lease_id:row.lease_id}),abortPromise]);
   if(this.sdkProfile){exact(output,['operation','output_sha256','transcript']);must(output.operation==='sha256_synthetic_text'&&output.output_sha256===c.scope.materials[0].sha256,'tool_output_denied');}
   else must(canonical(output)===canonical({operation:'sha256_synthetic_text',output_sha256:c.scope.materials[0].sha256}),'tool_output_denied');
   active=false;clearInterval(heartbeat);clearTimeout(timer);clearTimeout(leaseTimer);controller.abort();
   const journal=[{sequence:1,event:'fixed_tool_started',capability_id:id,run_id:row.run_id},{sequence:2,event:'fixed_tool_finished',capability_id:id,run_id:row.run_id,output_sha256:output.output_sha256}];
   const result=this.sdkProfile?sdkResultPayload(c,row.run_id,row.lease_id,journal,output.transcript,this.clock()):resultPayload(c,row.run_id,row.lease_id,journal,this.executorKind);validateExecutionResult(result,c,row.run_id,row.lease_id,this.clock());row.result=signed(result,this.resultKey,resultDomain(c));
   this.store.transaction(()=>{this.store.save(id,row);this.store.event(id,'candidate_persisted',{result_hash:sha(row.result)});});
   // Revalidation occurs again in complete. A result never changes Agent MAX task state.
   const complete=await this.call('/complete',row,{lease_id:row.lease_id,result:row.result});must(complete.state==='FINISHED','result_not_accepted');await this.acceptReceipt(id,row,complete);
  }catch(e){
   const code=e.code||'execution_failed';let state=['tool_timeout','sdk_transport_timeout','lease_expired','lease_expired_before_tool'].includes(code)?'TIMED_OUT':'DENIED';
   // A lost response after start/complete is ambiguous; persist the candidate and require reconciliation.
   if(['RUNNING'].includes(this.store.get(id).state)&&!['tool_output_denied','tool_timeout','sdk_transport_timeout','lease_expired','revalidation_or_transport_failed','core_terminal'].includes(code))state='INDETERMINATE';
   if(this.store.get(id).lease_id&&(!e.code||e.code==='transport_timeout'))state='INDETERMINATE';
   const r=this.store.get(id);if(r.result)state='AWAITING_RECEIPT';this.mark(id,state,code);
  }finally{active=false;clearTimeout(timer);clearTimeout(leaseTimer);clearInterval(heartbeat);controller.abort();}
 }
}
