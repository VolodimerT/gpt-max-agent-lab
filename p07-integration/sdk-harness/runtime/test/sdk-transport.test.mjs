import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,mkdtemp,rm,symlink,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {SdkTransport,buildSdkRequest,validateSdkResponse,verifySdkSourceTree} from '../experimental/protected-execution/sdk-transport.mjs';
import {sha,uid,certPin} from '../experimental/protected-execution/contract.mjs';
import {Core} from '../experimental/protected-execution/core.mjs';
import {Broker} from '../experimental/protected-execution/broker.mjs';
import {serve,client} from '../experimental/protected-execution/transport.mjs';
import {coreHandler,brokerHandler,evidence} from '../experimental/protected-execution/routes.mjs';
import {verifyEvidence} from '../experimental/protected-execution/verify.mjs';
import {recoveryFixture} from './protected-broker/recovery-fixture.mjs';
import {pki,unit,PEER,cleanup} from './protected-broker/fixture.mjs';
import {config,transportFixture,faultRunner} from './sdk-transport/fixture.mjs';
import {smoke} from '../experimental/protected-execution/sdk-transport-smoke.mjs';
import {verifyTransportSmoke} from '../experimental/protected-execution/verify-sdk-transport.mjs';
let certs;before(()=>{certs=pki();});after(()=>certs.close());
test('transport default off and actual SDK owner gate refuse BEFORE I/O or SDK child',async()=>{
 await assert.rejects(new SdkTransport().preflight(),/sdk_transport_disabled/);
 const actual=new SdkTransport({enabled:true,mode:'pinned_sdk_scripted'});await assert.rejects(actual.preflight(),/sdk_transport_owner_run_gate/);assert.equal(actual.spawned,0);assert.throws(()=>actual.asBrokerFixtureTool(),/sdk_broker_profile_not_activated/);
});
test('missing pinned SDK source is BLOCKED without install, SDK import or fallback',async()=>{
 const s=new SdkTransport(await config({mode:'pinned_sdk_scripted',allowSdkExecution:true,sdkRoot:null}));await assert.rejects(s.preflight(),/sdk_transport_sdk_source_unavailable/);assert.equal(s.spawned,0);
});
test('real Python contract process returns bound hash and honest no-SDK receipt',async()=>{
 await transportFixture(async({transport,context})=>{const r=await transport.execute(context);assert.equal(r.sdk_runtime_executed,false);assert.equal(r.scripted_model_calls,0);assert.equal(r.tool_effects,1);assert.equal(transport.spawned,1);assert.equal(transport.receipts.length,1);assert.equal(r.output_sha256,context.capability.scope.materials[0].sha256);assert.equal(transport.receipts[0].OS_isolation_verified,false);assert.equal(transport.receipts[0].sdk_runtime_executed,false);});
});
test('wrong runner/interpreter pins cannot launch a transport child',async()=>{
 for(const field of ['runnerSha256','pythonSha256'])await transportFixture(async({transport,context})=>{transport[field]='0'.repeat(64);await assert.rejects(transport.execute(context),/sdk_transport_source_pin/);assert.equal(transport.spawned,0);});
});
test('project/actor/engine/scope/context mutations refuse transport and export no private task body',async()=>{
 await transportFixture(async({transport,context})=>{
  for(const mutate of [c=>c.project_id='f'.repeat(32),c=>c.actor_id='foreign',c=>c.engine.sdk_commit='0'.repeat(40),c=>c.scope.allowed_operations.push('shell')]){const c=structuredClone(context.capability);mutate(c);await assert.rejects(transport.execute({...context,capability:c}));}assert.equal(transport.spawned,0);
  const packet=buildSdkRequest(context,{mode:'contract_fixture',source:{}});assert.equal(Object.hasOwn(packet,'actor_id'),false);assert.equal(Object.hasOwn(packet,'approval_receipt'),false);assert.equal(Object.hasOwn(packet,'task_body'),false);assert.equal(Object.hasOwn(packet,'signature'),false);
 });
});
test('transport request IDs enforce one attempt; parallel same-run requests spawn one child',async()=>{
 await transportFixture(async({transport,context})=>{const r=await Promise.allSettled([transport.execute(context),transport.execute(context)]);assert.equal(r.filter(x=>x.status==='fulfilled').length,1);assert.equal(transport.spawned,1);await assert.rejects(transport.execute(context),/sdk_transport_no_reexecution/);});
});
for(const fault of ['sdk_lie','run','nonce','source','duplicate','overflow'])test('untrusted child '+fault+' output is rejected, never a valid result',async()=>{
 await faultRunner(fault,extra=>transportFixture(async({transport,context})=>{await assert.rejects(transport.execute(context));assert.equal(transport.receipts.length,0);},extra));
});
test('parent credentials/environment are absent in child; errors never echo stderr',async()=>{
 const keys=['OPENAI_API_KEY','GITHUB_TOKEN','PRIVATE_MEMORY_SENTINEL'],old=Object.fromEntries(keys.map(k=>[k,process.env[k]]));for(const k of keys)process.env[k]='synthetic_parent_environment_sentinel';
 try{await faultRunner('env',extra=>transportFixture(async({transport,context})=>{assert.equal((await transport.execute(context)).credential_environment,false);},extra));}finally{for(const k of keys)if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];}
 await faultRunner('exit',extra=>transportFixture(async({transport,context})=>{await assert.rejects(transport.execute(context),e=>e.message==='sdk_transport_child_failed'&&!e.message.includes('synthetic_error_secret'));},extra));
});
test('cancel before launch and during real child; hard timeout has no automatic retry',async()=>{
 await transportFixture(async({transport,context,controller})=>{controller.abort();await assert.rejects(transport.execute(context),/sdk_transport_cancelled/);assert.equal(transport.spawned,0);});
 for(const type of ['cancel','timeout'])await faultRunner('sleep',extra=>transportFixture(async({transport,context,controller})=>{transport.timeoutMs=type==='timeout'?30:1000;const run=transport.execute(context);let watch;if(type==='cancel')watch=setInterval(()=>{if(transport.spawned){controller.abort();clearInterval(watch);}},10);try{await assert.rejects(run,type==='timeout'?/sdk_transport_timeout/:/sdk_transport_cancelled/);}finally{clearInterval(watch);}assert.equal(transport.receipts.length,0);await assert.rejects(transport.execute({...context,signal:new AbortController().signal}),/sdk_transport_no_reexecution/);},extra));
});
test('legacy SDK bridge artifact and noncanonical JSON cannot be rebound to a new request',async()=>{
 await transportFixture(async({transport,context})=>{const p=buildSdkRequest(context,{mode:'contract_fixture',source:{}});assert.throws(()=>validateSdkResponse(JSON.stringify({format:'gptmax.lab.bridge-result.v1',sdk_runtime_executed:true}),p));});
});
test('preflight preserves the configured virtualenv executable path while hashing the real interpreter',async()=>{
 await transportFixture(async({f,transport})=>{const venv=join(f.root,'empty-stdlib-venv');execFileSync(transport.python,['-I','-m','venv','--without-pip',venv],{stdio:'ignore'});transport.python=join(venv,'bin/python');const p=await transport.preflight();assert.equal(p.python,transport.python);assert.equal(transport.spawned,0);});
});
test('standalone smoke is explicitly non-SDK; separate verifier detects relabeling and replay',async()=>{
 const cfg=await config(),s=await smoke({mode:'contract_fixture',python:cfg.python});assert.equal(s.SDK_executed,false);assert.equal(verifyTransportSmoke(s).SDK_execution_attested,false);
 for(const mutate of [s=>s.SDK_executed=true,s=>s.child_response.run_id=uid(),s=>s.request.material.text='private substitute',s=>s.transport_receipt.response_sha256='0'.repeat(64)]){const bad=structuredClone(s);mutate(bad);assert.throws(()=>verifyTransportSmoke(bad));}
});
test('manual workflow is dormant candidate,private/one-job/free-only guarded and action-pinned',async()=>{
 const w=JSON.parse(await readFile(new URL('../experimental/protected-execution/sdk-transport-workflow.candidate.json',import.meta.url),'utf8'));
 assert.deepEqual(Object.keys(w.on),['workflow_dispatch']);assert.equal(w.on.workflow_dispatch.inputs.free_only_confirmed.default,false);assert.equal(w.on.workflow_dispatch.inputs.sdk_transport_stage_confirmed.default,false);assert.deepEqual(w.permissions,{contents:'read',actions:'read'});const j=w.jobs['sdk-transport'];assert.equal(j['timeout-minutes'],10);assert.match(j.if,/github.run_attempt == 1/);assert.match(j.if,/github.run_number == 1/);assert.match(j.if,/repository.private == true/);assert.match(j.if,/inputs.lab_commit/);
 for(const s of j.steps)if(s.uses)assert.match(s.uses,/@[a-f0-9]{40}$/);assert.equal(j.steps.some(s=>s.uses?.startsWith('actions/upload-artifact')||s.uses?.startsWith('actions/cache')),false);assert.match(JSON.stringify(w),/40419365384/);assert.match(JSON.stringify(w),/40460257583/);
});
test('SDK transport process timeout stays TIMED_OUT in Broker and exact submit cannot rerun it',async()=>{
 await faultRunner('sleep',async extra=>{const f=unit(),transport=new SdkTransport(await config({...extra,timeoutMs:30})),broker=new Broker({path:join(f.root,'adapter-timeout.sqlite'),enabled:true,project:'1'.repeat(32),peer:PEER,capabilityKey:f.keys.publicKey,resultKey:f.result.privateKey,coreClient:(path,args)=>f.core.operation(path.slice(1),args,PEER),tool:transport.asBrokerFixtureTool()});try{const c=await f.issue(),args={capability:c,run_id:uid(),idempotency_key:'adapter_timeout_submit_key'};assert.equal((await broker.submit(args)).state,'TIMED_OUT');assert.equal((await broker.submit(args)).state,'TIMED_OUT');assert.equal(transport.spawned,1);}finally{broker.close();f.dispose();}});
});
test('real mTLS Core → recovery-protected Broker → Python fixture → signed result/receipt',async()=>{
 await recoveryFixture(async r=>{
  const transport=new SdkTransport(await config()),brokerPeer=certPin(certs.broker.cert),corePeer=certPin(certs.core.cert),core=new Core({...r.f.cfg,brokerPeer});
  const coreServer=await serve({credentials:certs.core,peerPin:brokerPeer,handler:coreHandler(core),enabled:true}),callCore=client({credentials:certs.broker,port:coreServer.port,servername:'core.test',peerPin:corePeer,timeoutMs:5000});
  const broker=new Broker({path:join(r.f.root,'transport-wire.sqlite'),enabled:true,project:'1'.repeat(32),peer:brokerPeer,capabilityKey:r.f.keys.publicKey,resultKey:r.f.result.privateKey,coreClient:callCore,tool:transport.asBrokerFixtureTool()});
  const brokerServer=await serve({credentials:certs.broker,peerPin:corePeer,handler:brokerHandler(broker),enabled:true}),call=client({credentials:certs.core,port:brokerServer.port,servername:'broker.test',peerPin:brokerPeer});
  try{
   const cap=await core.issue({project_id:'1'.repeat(32),policy_id:r.proposal.grant_id,idempotency_key:'sdk_transport_wire_issue'}),run_id=uid(),args={capability:cap,run_id,idempotency_key:'sdk_transport_wire_submit'};let state=await call('/submit',args),until=Date.now()+15000;
   while(!['FINISHED','DENIED','INDETERMINATE','TIMED_OUT','AWAITING_RECEIPT'].includes(state.state)){assert.ok(Date.now()<until);await new Promise(ok=>setTimeout(ok,25));state=await call('/status',{capability_id:cap.payload.capability_id,run_id});}
   assert.equal(state.state,'FINISHED',JSON.stringify(state));assert.equal(transport.spawned,1);assert.equal((await call('/submit',args)).state,'FINISHED');assert.equal(transport.spawned,1);
   const proof=evidence(core,broker,cap.payload.capability_id),verified=verifyEvidence(proof,r.f.keys.publicKey,r.f.result.publicKey);assert.equal(proof.result.payload.executor_implementation,'synthetic_python_transport_fixture_no_sdk');assert.equal(proof.result.payload.requested_engine_executed,false);assert.equal(verified.SDK_executed,false);assert.equal(r.anchor.db.prepare('SELECT count(*) AS n FROM spent').get().n,1);
   if(process.env.SDK_TRANSPORT_EVIDENCE_DIR){const dir=process.env.SDK_TRANSPORT_EVIDENCE_DIR;await mkdir(dir,{recursive:true});for(const[n,obj]of [['synthetic-wire-cycle.json',proof],['transport-receipts.json',transport.receipts],['offline-verifier.json',verified]])await writeFile(join(dir,n),JSON.stringify(obj,null,2)+'\n');await writeFile(join(dir,'core-public.pem'),r.f.keys.publicKey.export({type:'spki',format:'pem'}));await writeFile(join(dir,'broker-public.pem'),r.f.result.publicKey.export({type:'spki',format:'pem'}));}
  }finally{await Promise.allSettled([...broker.pending.values()]);await brokerServer.close();await coreServer.close();broker.close();core.close();}
 });
});

// These tiny local Git fixtures are NOT the Agents SDK and are never imported/executed.
async function sourceFixture(fn){
 const root=await mkdtemp(join(tmpdir(),'gptmax-source-integrity-')),git=(...args)=>execFileSync('/usr/bin/git',['-C',root,...args],{encoding:'utf8',env:{PATH:'/usr/bin:/bin',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null'}}).trim();
 try{git('init','-q');await mkdir(join(root,'src/agents'),{recursive:true});await writeFile(join(root,'src/agents/__init__.py'),'# synthetic inert source\n');await writeFile(join(root,'.gitignore'),'__pycache__/\n*.pyc\n*.pyo\nignored.py\n');git('add','.');git('-c','user.name=SyntheticFixture','-c','user.email=fixture@invalid.test','commit','-qm','inert synthetic source');await fn({root,git,commit:git('rev-parse','HEAD')});}finally{await rm(root,{recursive:true,force:true});}
}
test('source tree byte checker accepts exact synthetic commit without importing it',async()=>{
 await sourceFixture(async({root,commit})=>{const r=await verifySdkSourceTree(root,{commit});assert.equal(r.files,1);assert.equal(r.bytecode_cache_allowed,false);});
});
test('assume-unchanged and skip-worktree cannot conceal modified pinned import bytes',async()=>{
 for(const flag of ['--assume-unchanged','--skip-worktree'])await sourceFixture(async({root,git,commit})=>{git('update-index',flag,'src/agents/__init__.py');await writeFile(join(root,'src/agents/__init__.py'),'# substituted synthetic source\n');assert.equal(git('status','--porcelain','--untracked-files=all'),'');await assert.rejects(verifySdkSourceTree(root,{commit}),/sdk_transport_source_content/);});
});
test('ignored bytecode cache and ignored imports are refused even with clean Git status',async()=>{
 for(const file of ['__pycache__/__init__.cpython-312.pyc','other.pyc','other.pyo','ignored.py'])await sourceFixture(async({root,git,commit})=>{await mkdir(join(root,'src/agents/__pycache__'),{recursive:true});await writeFile(join(root,'src/agents',file),'inert synthetic cache, not executable');assert.equal(git('status','--porcelain','--untracked-files=all'),'');await assert.rejects(verifySdkSourceTree(root,{commit}),/sdk_transport_source_bytecode/);});
});
test('ignored import without cache and symlink imports fail closed',async()=>{
 await sourceFixture(async({root,commit})=>{await writeFile(join(root,'src/agents/ignored.py'),'# inert\n');await assert.rejects(verifySdkSourceTree(root,{commit}),/sdk_transport_untracked_import_source/);});
 await sourceFixture(async({root,commit})=>{await symlink(join(root,'src/agents/__init__.py'),join(root,'src/agents/extra.py'));await assert.rejects(verifySdkSourceTree(root,{commit}),/sdk_transport_source_symlink/);});
});
test('Git replace refs cannot substitute the pinned source commit tree',async()=>{
 await sourceFixture(async({root,git,commit})=>{await writeFile(join(root,'src/agents/__init__.py'),'# replacement tree\n');git('add','.');git('-c','user.name=SyntheticFixture','-c','user.email=fixture@invalid.test','commit','-qm','replacement');const replacement=git('rev-parse','HEAD');git('replace',commit,replacement);git('update-ref','HEAD',commit);assert.equal(git('status','--porcelain','--untracked-files=all'),'');await assert.rejects(verifySdkSourceTree(root,{commit}),/sdk_transport_source_content/);});
});
test('actual Python child uses empty private bytecode prefix with writes disabled',async()=>{
 await faultRunner('cache',extra=>transportFixture(async({transport,context})=>{const r=await transport.execute(context);assert.equal(r.sdk_runtime_executed,false);assert.equal(transport.spawned,1);},extra));
});

test('source root symlink and special import files are refused before reading/importing',async()=>{
 await sourceFixture(async({root,commit})=>{await rename(join(root,'src'),join(root,'original-src'));await symlink(join(root,'original-src'),join(root,'src'));await assert.rejects(verifySdkSourceTree(root,{commit}),/sdk_transport_source_symlink/);});
 await sourceFixture(async({root,commit})=>{execFileSync('/usr/bin/mkfifo',[join(root,'src/agents/fifo.py')]);await assert.rejects(verifySdkSourceTree(root,{commit}),/sdk_transport_source_type/);});
});
