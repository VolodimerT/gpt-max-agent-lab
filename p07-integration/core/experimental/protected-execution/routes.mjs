import {exact,must,sha} from './contract.mjs';
const fields={claim:['capability_id','run_id','capability_hash'],start:['capability_id','run_id','lease_id'],heartbeat:['capability_id','run_id','lease_id'],complete:['capability_id','run_id','lease_id','result'],status:['capability_id','run_id']};
export function coreHandler(core){return async(path,args,peer)=>{const op=path.slice(1);must(fields[op],'route_denied');exact(args,fields[op]);return core.operation(op,args,peer);};}
export function brokerHandler(broker){return async(path,args)=>{
 if(path==='/submit'){
  const row=broker.accept(args),id=row.capability.payload.capability_id;
  // Durable enqueue acknowledgement, not a long HTTP call and not proof of tool execution.
  void broker.drive(id).catch(()=>broker.mark(id,'INDETERMINATE','background_dispatch_failed'));
  return broker.public(broker.store.get(id));
 }
 must(path==='/status','route_denied');exact(args,['capability_id','run_id']);const row=broker.store.get(args.capability_id);
 must(row&&row.run_id===args.run_id,'run_binding');return broker.public(row);
};}
export function evidence(core,broker,id){
 const c=core.store.get(id),b=broker.store.get(id);
 if(c.capability.payload.format==='gptmax.execution-capability.v2')return {format:'gptmax.synthetic-protected-broker-evidence.v2',capability:c.capability,result:b.result,receipt:c.receipt,core_state:c.state,broker_state:b.state,core_events:core.store.db.prepare('SELECT * FROM events ORDER BY seq').all(),broker_events:broker.store.db.prepare('SELECT * FROM events ORDER BY seq').all(),capability_hash:sha(c.capability),production:false,owner_approval:'synthetic_fixture_only',SDK_executed:c.capability.payload.execution_profile.mode==='pinned_sdk_scripted',SDK_execution_attested:false,LLM_executed:false,OS_isolation_verified:false};
 return {format:'gptmax.synthetic-protected-broker-evidence.v1',capability:c.capability,result:b.result,receipt:c.receipt,core_state:c.state,broker_state:b.state,core_events:core.store.db.prepare('SELECT * FROM events ORDER BY seq').all(),broker_events:broker.store.db.prepare('SELECT * FROM events ORDER BY seq').all(),capability_hash:sha(c.capability),production:false,owner_approval:'synthetic_fixture_only',SDK_executed:false,LLM_executed:false,OS_isolation_verified:false};
}
// Explicit local evidence export only; no new network route or runtime owner assertion is sent to child.
export function authorizationEvidence(core,broker,id){
 const row=core.store.get(id);must(row?.authorization?.owner&&row.authorization.owner_start&&row.authorization.witness,'authorization_evidence_missing');
 return {format:'gptmax.synthetic-authorization-evidence.v1',wire:evidence(core,broker,id),authorization:structuredClone(row.authorization),production:false,real_owner_attested:false,external_witness_deployment_attested:false};
}
