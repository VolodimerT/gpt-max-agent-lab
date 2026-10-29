// Client protocol for a separately administered monotonic witness. No service/deployment is created.
// Server must atomically reject an already-spent execution identity across generations.
import {sha,uid,must,exact,checked} from './contract.mjs';
export const WITNESS_DOMAIN='GPTMAX_CONTINUITY_WITNESS_V1';
export class ContinuityWitness {
 constructor({publicKey,request,clock=Date.now,timeoutMs=1000}){must(publicKey?.type==='public'&&publicKey.asymmetricKeyType==='ed25519'&&typeof request==='function'&&timeoutMs>=10&&timeoutMs<=5000,'witness_config');Object.assign(this,{publicKey,request,clock,timeoutMs});}
 async call(operation,pin,binding=null){
  const q={format:'gptmax.witness-request.v1',operation,nonce:uid(),pin:{project_id:pin.project_id,actor_id:pin.actor_id,store_id:pin.store_id,generation:pin.generation,epoch:pin.epoch},binding};
  let timer;try{
   const envelope=await Promise.race([this.request(structuredClone(q)),new Promise((_,no)=>timer=setTimeout(()=>no(Error('witness_unavailable')),this.timeoutMs))]);
   const p=checked(envelope,this.publicKey,WITNESS_DOMAIN);exact(p,['format','request_sha256','nonce','accepted','observed_at']);
   must(p.format==='gptmax.witness-response.v1'&&p.request_sha256===sha(q)&&p.nonce===q.nonce&&p.accepted===true&&Number.isSafeInteger(p.observed_at)&&Math.abs(this.clock()-p.observed_at)<=5000,'witness_binding_or_stale');return structuredClone({request:q,response:envelope});
  }finally{clearTimeout(timer);}
 }
 async assertPin(pin){await this.call('assert_generation',pin);return true;}
 spend(c,run,lease,pin){return this.call('consume_execution',pin,{identity:sha([c.project_id,c.handoff.execution_identity]),capability_sha256:sha(c),run_id:run,lease_id:lease});}
}
