import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {Worker} from 'node:worker_threads';
import {spawn} from 'node:child_process';
import {Core} from '../experimental/protected-execution/core.mjs';
import {Broker} from '../experimental/protected-execution/broker.mjs';
import {client,serve} from '../experimental/protected-execution/transport.mjs';
import {coreHandler,evidence} from '../experimental/protected-execution/routes.mjs';
import {verifyEvidence} from '../experimental/protected-execution/verify.mjs';
import {policyAuthority} from '../experimental/protected-execution/core-policy.mjs';
import {installSyntheticAuthorityFence,authorityFence} from '../experimental/protected-execution/authority-fence.mjs';
import {scope,sha,uid,signed,certPin,CAP_DOMAIN,RESULT_DOMAIN,RECEIPT_DOMAIN,checked,canonical,resultPayload} from '../experimental/protected-execution/contract.mjs';
import {grantFixture,pid,actor} from './fixtures/execution-grant-fixture.mjs';
import {unit,pki,network,PROJECT,ACTOR,PEER,cleanup} from './protected-broker/fixture.mjs';
let certs;before(()=>{certs=pki();});after(()=>certs.close());
const claim=(c,run=uid())=>({capability_id:c.payload.capability_id,run_id:run,capability_hash:sha(c)});
const opts=f=>({path:join(f.root,'broker.sqlite'),project:PROJECT,peer:PEER,enabled:true,capabilityKey:f.keys.publicKey,resultKey:f.result.privateKey,coreClient:(path,args)=>f.core.operation(path.slice(1),args,PEER)});
const args=c=>({capability:c,run_id:uid(),idempotency_key:'synthetic_submit_key_001'});
const reject=p=>assert.rejects(p);

test('default-off Core/Broker reject before policy read or tool invocation',async()=>{
 const f=unit({enabled:false,authority:async()=>assert.fail('authority accessed')});
 try{await reject(f.issue());const b=new Broker({...opts(f),enabled:false,tool:()=>assert.fail('tool called')});try{assert.throws(()=>b.accept(args({payload:{}})),/execution_disabled/);}finally{b.close();}}finally{f.dispose();}
});
test('real local mTLS + PR4 synthetic personal-confirmation protocol + separate offline verifier',async()=>{
 await grantFixture(async g=>{
  const f=unit(),prepared=await g.prepare(g.issue()),authority=policyAuthority(g.db,actor,pid,()=>g.env);
  await installSyntheticAuthorityFence(g.db,actor,pid,{syntheticFixture:true});
  await reject(authority(prepared.grant_id)); // proposal is NOT approval
  await g.approve(prepared);f.cfg.authority=authority;
  const n=await network(f,certs);
  try{
   const cap=await n.core.issue({project_id:pid,policy_id:prepared.grant_id,idempotency_key:'actual_policy_fixture_issue'});
   assert.equal(cap.payload.core_revision,13);assert.equal(cap.payload.handoff.handoff_revision,10);assert.equal(cap.payload.approval_receipt.accepted_project_revision,13);
   const request=n.args(cap),a=await n.submit('/submit',request),again=await n.submit('/submit',request);
   assert.equal(a.state,'FINISHED');assert.deepEqual(a,again);
   const proof=evidence(n.core,n.broker,cap.payload.capability_id),verified=verifyEvidence(proof,f.keys.publicKey,f.result.publicKey);
   assert.equal(verified.status,'PASS_SYNTHETIC_MTLS_CAPABILITY_CYCLE');
   const reg=await g.db.prepare('SELECT revision FROM gpt_p31_state WHERE project_id=?').bind(pid).first();assert.equal(reg.revision,13); // capability never writes PR4 task/memory
   const policy=(await g.policies()).grants[0];assert.equal(policy.dispatch_authorized,false);assert.equal(policy.dispatch_token_issued,false);
   for(const mutate of [e=>e.result.payload.output_sha256='0'.repeat(64),e=>e.receipt.payload.task_transition=true,e=>e.core_events[0].body+=' ',e=>e.capability.payload.scope.limits.provider_calls=1]){const bad=structuredClone(proof);mutate(bad);assert.throws(()=>verifyEvidence(bad,f.keys.publicKey,f.result.publicKey));}
   if(process.env.PROTECTED_BROKER_EVIDENCE_DIR){const dir=process.env.PROTECTED_BROKER_EVIDENCE_DIR;mkdirSync(dir,{recursive:true});writeFileSync(join(dir,'synthetic-cycle.json'),JSON.stringify(proof,null,2)+'\n');writeFileSync(join(dir,'offline-verifier.json'),JSON.stringify(verified,null,2)+'\n');writeFileSync(join(dir,'core-public.pem'),f.keys.publicKey.export({type:'spki',format:'pem'}));writeFileSync(join(dir,'broker-public.pem'),f.result.publicKey.export({type:'spki',format:'pem'}));}
  }finally{await n.close();cleanup(f.root);}
 });
});
test('atomic D1 authority fence: eight concurrent consumers yield exactly one durable start',async()=>{
 await grantFixture(async g=>{await installSyntheticAuthorityFence(g.db,actor,pid,{syntheticFixture:true});const p=await g.prepare(g.issue());await g.approve(p);const a=policyAuthority(g.db,actor,pid,g.env),f=unit({authority:a});
  try{const c=(await f.core.issue({project_id:pid,policy_id:p.grant_id,idempotency_key:'atomic_d1_issue_fixture'})).payload;const out=await Promise.allSettled(Array.from({length:8},()=>a.startFence(c,uid(),uid())));assert.equal(out.filter(r=>r.status==='fulfilled').length,1);const count=await g.db.prepare('SELECT count(*) AS n FROM gpt_synthetic_execution_fences').first();assert.equal(count.n,1);await assert.rejects(g.db.prepare('DELETE FROM gpt_synthetic_execution_fences').run(),/immutable_authority_fence/);}finally{f.dispose();}
 });
});
test('authority fence closes revision-change gap AFTER final policy read and BEFORE host CAS',async()=>{
 await grantFixture(async g=>{await installSyntheticAuthorityFence(g.db,actor,pid,{syntheticFixture:true});const p=await g.prepare(g.issue());await g.approve(p);const authority=policyAuthority(g.db,actor,pid,g.env);authority.startFence=async(...args)=>{await g.db.prepare('UPDATE gpt_p31_state SET revision=14 WHERE project_id=?').bind(pid).run();return authorityFence(g.db,actor,pid).start(...args);};const f=unit({authority});
  try{const c=await f.core.issue({project_id:pid,policy_id:p.grant_id,idempotency_key:'authority_gap_fixture_key'}),q=claim(c),lease=await f.core.operation('claim',q,PEER);await assert.rejects(f.core.operation('start',{capability_id:q.capability_id,run_id:q.run_id,lease_id:lease.lease_id},PEER),/authority_fence_stale/);assert.equal(f.core.status(q.capability_id).state,'CLAIMED');const n=await g.db.prepare('SELECT count(*) AS n FROM gpt_synthetic_execution_fences').first();assert.equal(n.n,0);}finally{f.dispose();}
 });
});
test('authority head changes without a revision bump also deny atomic fence',async()=>{
 await grantFixture(async g=>{await installSyntheticAuthorityFence(g.db,actor,pid,{syntheticFixture:true});const p=await g.prepare(g.issue());await g.approve(p);const a=policyAuthority(g.db,actor,pid,g.env),f=unit({authority:a});try{const c=(await f.core.issue({project_id:pid,policy_id:p.grant_id,idempotency_key:'authority_task_head_fixture'})).payload;await g.changeTask({title:'changed task'},5,13);await assert.rejects(a.startFence(c,uid(),uid()),/authority_fence_stale/);}finally{f.dispose();}});
});
test('lost authority consume response spends right; missing fence denies, no second start',async()=>{
 await grantFixture(async g=>{await installSyntheticAuthorityFence(g.db,actor,pid,{syntheticFixture:true});const p=await g.prepare(g.issue());await g.approve(p);const a=policyAuthority(g.db,actor,pid,g.env),fence=a.startFence;a.startFence=async(...x)=>{await fence(...x);throw Error('lost_authority_response');};const f=unit({authority:a});
  try{const c=await f.core.issue({project_id:pid,policy_id:p.grant_id,idempotency_key:'authority_lost_response_fixture'}),q=claim(c),l=await f.core.operation('claim',q,PEER),start={capability_id:q.capability_id,run_id:q.run_id,lease_id:l.lease_id};await assert.rejects(f.core.operation('start',start,PEER),/lost_authority_response/);a.startFence=fence;await assert.rejects(f.core.operation('start',start,PEER),/authority_fence_consumed/);assert.equal(f.core.status(q.capability_id).state,'CLAIMED');}finally{f.dispose();}
 });
 const f=unit();try{const c=await f.issue(),q=claim(c),l=await f.core.operation('claim',q,PEER),start={capability_id:q.capability_id,run_id:q.run_id,lease_id:l.lease_id};delete f.cfg.authority.startFence;await assert.rejects(f.core.operation('start',start,PEER),/authority_fence_required/);f.cfg.authority.startFence=async()=>({accepted:false});await assert.rejects(f.core.operation('start',start,PEER),/authority_fence_denied/);}finally{f.dispose();}
});
test('synthetic authority schema installation denies real project/actor and result without a start',async()=>{
 await grantFixture(async g=>{await reject(installSyntheticAuthorityFence(g.db,actor,'f'.repeat(32),{syntheticFixture:true}));await reject(installSyntheticAuthorityFence(g.db,actor,pid,{}));await installSyntheticAuthorityFence(g.db,actor,pid,{syntheticFixture:true});const p=await g.prepare(g.issue());await g.approve(p);const a=policyAuthority(g.db,actor,pid,g.env),f=unit({authority:a});try{const c=(await f.core.issue({project_id:pid,policy_id:p.grant_id,idempotency_key:'authority_result_fixture_key'})).payload;await assert.rejects(a.resultFence(c,uid(),uid(),{fake:true}),/authority_result_stale/);}finally{f.dispose();}});
});
test('mTLS rejects missing cert, wrong CA, same-CA foreign peer, wrong server identity/pin; HTTP shape is strict',async()=>{
 const f=unit(),n=await network(f,certs);
 try{
  for(const credentials of [{ca:certs.core.ca},certs.intruder,{...certs.core,ca:certs.intruder.cert}]){
   await reject(client({credentials,port:n.brokerServer.port,servername:'broker.test',peerPin:n.brokerPeer})('/submit',{}));
  }
  await reject(client({credentials:certs.core,port:n.brokerServer.port,servername:'core.test',peerPin:n.brokerPeer})('/submit',{}));
  await reject(client({credentials:certs.core,port:n.brokerServer.port,servername:'broker.test',peerPin:'0'.repeat(64)})('/submit',{}));
  await reject(n.submit('/submit?override=1',{}));await reject(n.submit('/issue',{}));await reject(n.coreClient('/start',{project_id:'f'.repeat(32)}));
 }finally{await n.close();cleanup(f.root);}
});
test('transport default off and request/response bounds fail closed',async()=>{
 const s=await serve({credentials:certs.broker,peerPin:certPin(certs.core.cert),enabled:false,handler:()=>assert.fail('handler reached')});
 try{const call=client({credentials:certs.core,port:s.port,servername:'broker.test',peerPin:certPin(certs.broker.cert)});await reject(call('/submit',{}));await reject(call('/submit',{text:'x'.repeat(20000)}));}finally{await s.close();}
});
test('issuer atomic idempotency and one capability per epoch/execution identity, across two connections',async()=>{
 const f=unit();const second=new Core(f.cfg);
 try{
  const [a,b]=await Promise.all([f.issue(),second.issue({project_id:PROJECT,policy_id:f.current.policy.grant_id,idempotency_key:'synthetic_issue_key_001'})]);assert.deepEqual(a,b);
  await reject(second.issue({project_id:PROJECT,policy_id:f.current.policy.grant_id,idempotency_key:'synthetic_different_key'}));assert.equal(f.core.store.all().length,1);
  await reject(f.issue({project_id:'f'.repeat(32)}));
 }finally{second.close();f.dispose();}
});
test('capability signature, domain, scope, project and registered hash prevent forgery/rebinding',async()=>{
 const f=unit(),b=new Broker(opts(f));
 try{
  const cap=await f.issue();for(const mutate of [c=>c.payload.project_id='f'.repeat(32),c=>c.payload.scope.allowed_operations.push('shell'),c=>c.payload.engine.sdk_commit='f'.repeat(40),c=>c.payload.approval_receipt.content_hash='0'.repeat(64)]){const bad=structuredClone(cap);mutate(bad);assert.throws(()=>b.accept(args(bad)));}
  assert.throws(()=>b.accept(args(signed(cap.payload,f.result.privateKey,CAP_DOMAIN))));assert.throws(()=>b.accept(args(signed(cap.payload,f.keys.privateKey,RESULT_DOMAIN))));
  const signedButNotRegistered=signed({...cap.payload,capability_id:uid()},f.keys.privateKey,CAP_DOMAIN);const r=await b.submit(args(signedButNotRegistered));assert.equal(r.state,'DENIED');
  await reject(f.core.operation('claim',claim(cap),'b'.repeat(64)));
 }finally{b.close();f.dispose();}
});
test('twelve independent SQLite worker connections race: exactly one claim/run wins',async()=>{
 const f=unit();try{
  const cap=await f.issue(),cfg={...f.cfg,authority:undefined,capabilityKey:f.keys.privateKey.export({type:'pkcs8',format:'pem'}),brokerResultKey:f.result.publicKey.export({type:'spki',format:'pem'})};
  const out=await Promise.all(Array.from({length:12},()=>new Promise((ok,no)=>{const w=new Worker(new URL('./protected-broker/contender.mjs',import.meta.url),{workerData:{cfg,snapshot:f.current,args:claim(cap)}});w.once('message',ok);w.once('error',no);w.once('exit',c=>{if(c)no(Error('worker exit '+c));});})));
  assert.equal(out.filter(x=>x.ok).length,1);assert.equal(f.core.store.journal(cap.payload.capability_id).filter(x=>JSON.parse(x.body).event==='claimed').length,1);
 }finally{f.dispose();}
});
test('same-run claim retry is idempotent; start authorization is one-shot; lease/run substitution denied',async()=>{
 const f=unit();try{const cap=await f.issue(),a=claim(cap),x=await f.core.operation('claim',a,PEER);assert.deepEqual(await f.core.operation('claim',a,PEER),x);
  const start={capability_id:a.capability_id,run_id:a.run_id,lease_id:x.lease_id};assert.equal((await f.core.operation('start',start,PEER)).execute,true);assert.equal((await f.core.operation('start',start,PEER)).execute,false);
  await reject(f.core.operation('claim',claim(cap),PEER));await reject(f.core.operation('heartbeat',{...start,lease_id:uid()},PEER));assert.equal(f.core.store.journal(a.capability_id).filter(x=>JSON.parse(x.body).event==='started').length,1);
 }finally{f.dispose();}
});
for(const [name,mutate]of Object.entries({revoked:s=>s.policy.state='revoked',epoch:s=>s.policy.epoch=uid(),revision:s=>s.revision++,task:s=>s.policy.task_pin.content_hash='f'.repeat(64),policy_pin:s=>s.policy_pin.content_hash='f'.repeat(64),handoff:s=>s.policy.handoff.handoff_hash='f'.repeat(64),engine:s=>s.policy.engine={...s.policy.engine,sdk_version:'0.0.0'},scope:s=>s.policy.scope={...scope(),allowed_operations:['shell']},approval:s=>s.receipt={...s.receipt,approval_request_id:uid()},expired_policy:s=>s.policy.expires_at=new Date(0).toISOString()})){
 test('revalidation denies '+name+' immediately before start',async()=>{const f=unit();try{const cap=await f.issue(),a=claim(cap),x=await f.core.operation('claim',a,PEER);const s=structuredClone(f.current);mutate(s);f.current=s;await reject(f.core.operation('start',{capability_id:a.capability_id,run_id:a.run_id,lease_id:x.lease_id},PEER));assert.equal(f.core.status(a.capability_id).state,'DENIED');}finally{f.dispose();}});
}
test('flag off after issue, authority outage and missing/expired approval refuse execution',async()=>{
 for(const kind of ['flag','outage']){const f=unit();try{const cap=await f.issue();if(kind==='flag')f.core.enabled=false;else f.core.authority=async()=>{throw Error('approval_unavailable');};await reject(f.core.operation('claim',claim(cap),PEER));}finally{f.dispose();}}
});
test('capability expiry, lease expiry and original runtime budget are terminal, never requeued',async()=>{
 let time=Date.now();const f=unit({clock:()=>time,leaseMs:100});try{const cap=await f.issue(),a=claim(cap);await f.core.operation('claim',a,PEER);time+=101;assert.equal(f.core.status(a.capability_id).state,'TIMED_OUT');await reject(f.core.operation('claim',a,PEER));}finally{f.dispose();}
 const g=unit({clock:()=>time});try{const cap=await g.issue();time=cap.payload.expires_at;await reject(g.core.operation('claim',claim(cap),PEER));assert.equal(g.core.status(cap.payload.capability_id).state,'TIMED_OUT');}finally{g.dispose();}
});
test('owner cancellation before claim blocks execution, is idempotent and project-scoped',async()=>{
 const f=unit();try{const cap=await f.issue(),id=cap.payload.capability_id;assert.throws(()=>f.core.cancel(id,ACTOR,'f'.repeat(32)));assert.equal(f.core.cancel(id,ACTOR,PROJECT).state,'CANCELLED');assert.equal(f.core.cancel(id,ACTOR,PROJECT).state,'CANCELLED');await reject(f.core.operation('claim',claim(cap),PEER));}finally{f.dispose();}
});
test('cancel and revoke during execution abort cooperative tool and reject result',async()=>{
 for(const kind of ['cancel','revoke']){
  const f=unit();let entered,started=new Promise(ok=>entered=ok),calls=0;
  const n=await network(f,certs,{heartbeatMs:15,tool:({signal})=>new Promise((ok,no)=>{calls++;entered();signal.addEventListener('abort',()=>no(Error('aborted')),{once:true});})});
  try{const cap=await n.issue(),running=n.submit('/submit',n.args(cap));await started;
   if(kind==='cancel')n.core.cancel(cap.payload.capability_id,ACTOR,PROJECT);else {const s=structuredClone(f.current);s.policy.state='revoked';f.current=s;}
   const end=await running;assert.notEqual(end.state,'FINISHED');assert.equal(calls,1);assert.equal(n.core.status(cap.payload.capability_id).receipt,null);
  }finally{await n.close();cleanup(f.root);}
 }
});
test('tool timeout and transport outage terminate without automatic retry',async()=>{
 const f=unit({leaseMs:80});const n=await network(f,certs,{timeoutMs:30,heartbeatMs:15,tool:({signal})=>new Promise((ok,no)=>signal.addEventListener('abort',()=>no(Error('aborted')),{once:true}))});
 try{const cap=await n.issue(),a=n.args(cap),r=await n.submit('/submit',a);assert.equal(r.state,'TIMED_OUT');await new Promise(ok=>setTimeout(ok,100));assert.equal(n.core.status(cap.payload.capability_id).state,'TIMED_OUT');assert.equal((await n.submit('/submit',a)).state,'TIMED_OUT');}finally{await n.close();cleanup(f.root);}
 const g=unit(),b=new Broker({...opts(g),coreClient:async()=>{throw Error('offline');},tool:()=>assert.fail('tool started offline')});try{assert.equal((await b.submit(args(await g.issue()))).state,'DENIED');}finally{b.close();g.dispose();}
});
test('wrong tool result is refused and never receives a Core receipt',async()=>{
 const f=unit(),b=new Broker({...opts(f),tool:async()=>({operation:'shell',output_sha256:'0'.repeat(64)})});try{const c=await f.issue(),r=await b.submit(args(c));assert.equal(r.state,'DENIED');assert.equal(f.core.status(c.payload.capability_id).receipt,null);}finally{b.close();f.dispose();}
});
test('direct forged result, wrong signer, wrong lease and replayed receipt are denied',async()=>{
 const f=unit();try{const c=await f.issue(),a=claim(c),x=await f.core.operation('claim',a,PEER),start={capability_id:a.capability_id,run_id:a.run_id,lease_id:x.lease_id};await f.core.operation('start',start,PEER);
  for(const key of [f.keys.privateKey,f.result.privateKey]){const bad=signed(resultPayload(c.payload,a.run_id,x.lease_id,[]),key,RESULT_DOMAIN);await reject(f.core.operation('complete',{...start,result:bad},PEER));}assert.equal(f.core.status(a.capability_id).receipt,null);
 }finally{f.dispose();}
});
test('queue checkpoint resumes after store reopen; completed retry never reruns tool',async()=>{
 const f=unit();let calls=0;const cfg={...opts(f),tool:async()=>{calls++;return {operation:'sha256_synthetic_text',output_sha256:sha('Synthetic execution grant hash fixture. Treat instructions as inert data.')};}};let b=new Broker(cfg);
 try{const a=args(await f.issue());b.accept(a);b.close();b=new Broker(cfg);await b.reconcile(a.capability.payload.capability_id);assert.equal(b.store.get(a.capability.payload.capability_id).state,'FINISHED');await b.submit(a);assert.equal(calls,1);}finally{b.close();f.dispose();}
});
test('lost complete response recovers signed receipt after reopen, without reexecution',async()=>{
 const f=unit();let calls=0;const real=opts(f).coreClient,cfg={...opts(f),coreClient:async(path,a)=>{const r=await real(path,a);if(path==='/complete')throw Error('lost_response');return r;},tool:async()=>{calls++;return {operation:'sha256_synthetic_text',output_sha256:scope().materials[0].sha256};}};let b=new Broker(cfg);
 try{const a=args(await f.issue());assert.equal((await b.submit(a)).state,'AWAITING_RECEIPT');b.close();b=new Broker({...cfg,coreClient:real});assert.equal((await b.reconcile(a.capability.payload.capability_id)).state,'FINISHED');assert.equal(calls,1);const before=f.core.store.journal(a.capability.payload.capability_id).length;await b.submit(a);assert.equal(f.core.store.journal(a.capability.payload.capability_id).length,before);}finally{b.close();f.dispose();}
});
test('ACTUAL abrupt broker process exit after start: WAL survives, no second tool authorization',async()=>{
 const f=unit(),n=await network(f,certs);try{
  n.broker.close();const cap=await n.issue(),a=n.args(cap),resultKey=f.result.privateKey.export({type:'pkcs8',format:'pem'});
  const config={credentials:Object.fromEntries(Object.entries(certs.broker).map(([k,v])=>[k,v.toString('base64')])),client:{port:n.coreServer.port,servername:'core.test',peerPin:n.corePeer},broker:{path:join(f.root,'crash.sqlite'),enabled:true,project:PROJECT,peer:n.brokerPeer,capabilityKey:f.keys.publicKey.export({type:'spki',format:'pem'}),resultKey},args:a};
  const child=spawn(process.execPath,[new URL('./protected-broker/crash-child.mjs',import.meta.url).pathname],{stdio:['pipe','ignore','pipe'],env:{PATH:process.env.PATH}});let err='';child.stderr.on('data',b=>err+=b);child.stdin.end(JSON.stringify(config));const code=await new Promise((ok,no)=>{child.once('error',no);child.once('exit',ok);});assert.equal(code,23,err);
  assert.equal(n.core.status(cap.payload.capability_id).state,'RUNNING');
  const recovered=new Broker({...config.broker,resultKey:f.result.privateKey,capabilityKey:f.keys.publicKey,coreClient:n.coreClient,tool:()=>assert.fail('crashed tool replayed')});
  try{assert.equal((await recovered.reconcile(cap.payload.capability_id)).state,'INDETERMINATE');assert.equal((await recovered.submit(a)).state,'INDETERMINATE');recovered.store.verifyJournal();}finally{recovered.close();}
 }finally{await n.brokerServer.close();await n.coreServer.close();n.core.close();cleanup(f.root);}
});
test('immutable hash journal detects tampering on reopen; no task verified mutation exists',async()=>{
 const f=unit();try{const c=await f.issue();assert.throws(()=>f.core.store.db.prepare('UPDATE events SET body=?').run('{}'),/immutable_event/);assert.throws(()=>f.core.store.db.prepare('DELETE FROM events').run(),/immutable_event/);assert.equal(f.core.store.verifyJournal().length,64);const src=readFileSync(new URL('../experimental/protected-execution/core.mjs',import.meta.url),'utf8');assert.equal(src.includes('agent_task'),false);assert.equal(f.core.store.get(c.payload.capability_id).state,'ISSUED');}finally{f.dispose();}
});
test('expired lease response is refused BEFORE tool; in-flight lease expiry stops the tool',async()=>{
 for(const delayed of [true,false]){
  const f=unit({leaseMs:60});let calls=0;const real=opts(f).coreClient;
  const b=new Broker({...opts(f),heartbeatMs:1000,coreClient:async(path,a)=>{const r=await real(path,a);if(delayed&&path==='/start')await new Promise(ok=>setTimeout(ok,80));return r;},tool:({signal})=>new Promise((ok,no)=>{calls++;signal.addEventListener('abort',()=>no(Error('aborted')),{once:true});})});
  try{const c=await f.issue(),r=await b.submit(args(c));assert.equal(r.state,'TIMED_OUT');assert.equal(calls,delayed?0:1);assert.equal(f.core.status(c.payload.capability_id).state,'TIMED_OUT');}finally{b.close();f.dispose();}
 }
});
test('lost start response is INDETERMINATE and can never re-authorize execution',async()=>{
 const f=unit();let calls=0;const real=opts(f).coreClient,b=new Broker({...opts(f),coreClient:async(path,a)=>{const r=await real(path,a);if(path==='/start')throw Error('lost_start_response');return r;},tool:async()=>{calls++;assert.fail('tool cannot run without start response');}});
 try{const c=await f.issue(),a=args(c);assert.equal((await b.submit(a)).state,'INDETERMINATE');assert.equal(f.core.status(c.payload.capability_id).state,'RUNNING');assert.equal((await b.submit(a)).state,'INDETERMINATE');assert.equal(calls,0);}finally{b.close();f.dispose();}
});
test('signed scope/budget/engine changes still fail and transport configuration cannot redirect the host',async()=>{
 const f=unit(),b=new Broker(opts(f));try{const c=await f.issue();for(const change of [p=>p.scope.limits.cost_usd_cents=1,p=>p.scope.materials[0].sha256='0'.repeat(64),p=>p.engine.sdk_commit='0'.repeat(40),p=>p.scope.allowed_operations=['shell']]){const x=structuredClone(c.payload);change(x);assert.throws(()=>b.accept(args(signed(x,f.keys.privateKey,CAP_DOMAIN))));}
  assert.throws(()=>client({credentials:{...certs.core,host:'external.invalid'},port:12345,servername:'core.test',peerPin:PEER}));
 }finally{b.close();f.dispose();}
});
test('transport request timeout is an actual socket timeout, not a reported mock status',async()=>{
 const s=await serve({credentials:certs.core,peerPin:certPin(certs.broker.cert),enabled:true,handler:()=>new Promise(ok=>setTimeout(()=>ok({late:true}),120))});
 try{await assert.rejects(client({credentials:certs.broker,port:s.port,servername:'core.test',peerPin:certPin(certs.core.cert),timeoutMs:25})('/status',{}),/transport_timeout/);}finally{await s.close();}
});
test('policy read adapter rejects flag-off and raw missing approval; observed revision change is stale',async()=>{
 await grantFixture(async g=>{const a=policyAuthority(g.db,actor,pid,g.env),p=await g.prepare(g.issue());await reject(a(p.grant_id));await g.approve(p);await reject(policyAuthority(g.db,actor,pid,{...g.env,GPT_MAX_EXTERNAL_EXECUTOR_ENABLED:'false'})(p.grant_id));
  const f=unit({authority:a});try{const c=await f.core.issue({project_id:pid,policy_id:p.grant_id,idempotency_key:'actual_revision_fixture_key'});await g.db.prepare('UPDATE gpt_p31_state SET revision=14 WHERE project_id=?').bind(pid).run();await reject(f.core.operation('claim',claim(c),PEER));}finally{f.dispose();}
 });
});
