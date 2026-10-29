// Trusted host configuration only. No shell, user-selected commands, keys, provider or automatic fallback.
import {spawn,execFile} from 'node:child_process';
import {readFile,realpath,mkdtemp,rm,readdir,lstat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {canonical,sha,uid,must,exact,validateCapability,ENGINE,TEXT} from './contract.mjs';
const CHILD=fileURLToPath(new URL('./sdk-child.py',import.meta.url)),LIMIT=16384;
export const LOCK_SHA='92090ef8f97fe22a8c9bb2a27c2daee3b81cde413ee9be502de772bfa9189df9';
const cleanEnv=python=>({PATH:dirname(python),LANG:'C.UTF-8',LC_ALL:'C.UTF-8',PYTHONDONTWRITEBYTECODE:'1',OPENAI_AGENTS_DISABLE_TRACING:'1',GIT_NO_REPLACE_OBJECTS:'1',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null'});
const run=(path,args,env)=>new Promise((ok,no)=>execFile(path,args,{env,timeout:5000,maxBuffer:65536},(err,out)=>err?no(Object.assign(Error('preflight_command_failed'),{code:'preflight_command_failed'})):ok(out.trim())));
async function sourceFiles(root,path='src'){
 must(!(await lstat(join(root,path))).isSymbolicLink(),'sdk_transport_source_symlink');
 const files=[];for(const e of await readdir(join(root,path),{withFileTypes:true})){
  must(!e.isSymbolicLink(),'sdk_transport_source_symlink');must(e.name!=='__pycache__'&&!/\.py[co]$/.test(e.name),'sdk_transport_source_bytecode');
  must(e.isDirectory()||e.isFile(),'sdk_transport_source_type');if(e.isDirectory())files.push(...await sourceFiles(root,path+'/'+e.name));else files.push(path+'/'+e.name);
 }return files;
}
// Compare bytes against the pinned commit tree, never index/worktree status hints.
// Synthetic unit repositories exercise this checker; production preflight supplies only ENGINE.sdk_commit.
export async function verifySdkSourceTree(root,{git='/usr/bin/git',env={},commit}={}){
 must(/^[a-f0-9]{40}$/.test(commit),'sdk_transport_sdk_commit');
 const args=['--no-replace-objects','-c','core.fsmonitor=false','-c','core.hooksPath=/dev/null','-C',root];
 const pinnedEnv={...env,GIT_NO_REPLACE_OBJECTS:'1',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null'};
 const head=await run(git,[...args,'rev-parse','HEAD'],pinnedEnv);must(head===commit,'sdk_transport_sdk_commit');
 const records=(await run(git,[...args,'ls-tree','-rz',commit,'--','src'],pinnedEnv)).split('\0').filter(Boolean),expected=new Map();
 for(const record of records){
  const m=/^(100644|100755) blob ([a-f0-9]{40})\t(src\/[^\t\r\n]+)$/.exec(record);must(m,'sdk_transport_source_tree_entry');expected.set(m[3],m[2]);
 }
 must(expected.size>0,'sdk_transport_source_tree_empty');
 const files=(await sourceFiles(root)).sort();must(canonical(files)===canonical([...expected.keys()].sort()),'sdk_transport_untracked_import_source');
 for(const file of files){
  const bytes=await readFile(join(root,file)),oid=createHash('sha1').update(Buffer.from('blob '+bytes.length+'\0')).update(bytes).digest('hex');
  must(oid===expected.get(file),'sdk_transport_source_content');
 }
 return {commit,files:files.length,bytecode_cache_allowed:false};
}
export function buildSdkRequest(context,{mode,source},clock=Date.now){
 const c=context?.capability;validateCapability(c);
 if(c.format==='gptmax.execution-capability.v2')must(c.execution_profile.mode===mode&&canonical(c.execution_profile.source)===canonical(source),'sdk_transport_profile_binding');
 must(c.project_id==='1'.repeat(32)&&c.actor_id==='synthetic-grant-owner'&&['contract_fixture','pinned_sdk_scripted'].includes(mode),'sdk_transport_synthetic_scope');
 must(/^[a-f0-9]{32}$/.test(context.run_id)&&/^[a-f0-9]{32}$/.test(context.lease_id)&&clock()>=c.issued_at&&clock()<c.expires_at,'sdk_transport_context');
 const packet={format:'gptmax.sdk-transport-request.v1',mode,invocation_id:uid(),capability_id:c.capability_id,project_id:c.project_id,task_id:c.task_id,run_id:context.run_id,lease_id:context.lease_id,execution_identity:c.handoff.execution_identity,handoff_hash:c.handoff.handoff_hash,handoff_revision:c.handoff.handoff_revision,source_revision:c.core_revision,engine:c.engine,operation:'sha256_synthetic_text',material:{material_id:'syn_core_hash_v1',text:TEXT,sha256:sha(TEXT),bytes:Buffer.byteLength(TEXT)},limits:c.scope.limits,expires_at:Math.min(c.expires_at,clock()+30000),source};
 must(Buffer.byteLength(canonical(packet))<=LIMIT,'sdk_transport_input_bound');return packet;
}
export function validateSdkResponse(raw,packet){
 must(typeof raw==='string'&&Buffer.byteLength(raw)<=LIMIT,'sdk_transport_output_bound');let r;
 try{r=JSON.parse(raw);}catch{must(false,'sdk_transport_output_json');}
 must(raw.trim()===canonical(r),'sdk_transport_noncanonical_output'); // rejects duplicate keys and mixed diagnostic/stdout text
 exact(r,['format','mode','invocation_id','request_sha256','capability_id','project_id','task_id','run_id','lease_id','operation','output_sha256','material_sha256','source','engine','sdk_runtime_executed','scripted_model_calls','tool_effects','provider_calls','network_attempts','real_llm_executed','production_task_transition','credential_environment']);
 must(r.format==='gptmax.sdk-transport-response.v1'&&r.mode===packet.mode&&r.invocation_id===packet.invocation_id&&r.request_sha256===sha(packet),'sdk_transport_response_binding');
 for(const k of ['capability_id','project_id','task_id','run_id','lease_id','operation'])must(r[k]===packet[k],'sdk_transport_response_binding');
 must(r.output_sha256===packet.material.sha256&&r.material_sha256===packet.material.sha256&&canonical(r.source)===canonical(packet.source)&&canonical(r.engine)===canonical(ENGINE),'sdk_transport_source_or_output');
 must(r.sdk_runtime_executed===(packet.mode==='pinned_sdk_scripted')&&r.scripted_model_calls===(r.sdk_runtime_executed?2:0)&&r.tool_effects===1&&r.provider_calls===0&&r.network_attempts===0&&r.real_llm_executed===false&&r.production_task_transition===false&&r.credential_environment===false,'sdk_transport_provenance');return r;
}
export class SdkTransport {
 constructor({enabled=false,mode='pinned_sdk_scripted',allowSdkExecution=false,python,pythonSha256,runner=CHILD,runnerSha256,requirementsLock,requirementsSha256,sdkRoot=null,git='/usr/bin/git',timeoutMs=5000}={}){
  Object.assign(this,{enabled,mode,allowSdkExecution,python,pythonSha256,runner,runnerSha256,requirementsLock,requirementsSha256,sdkRoot,git,timeoutMs});this.receipts=[];this.requests=[];this.attempts=new Set();this.spawned=0;
 }
 async preflight(){
  must(this.enabled===true,'sdk_transport_disabled');must(['contract_fixture','pinned_sdk_scripted'].includes(this.mode)&&this.timeoutMs>=20&&this.timeoutMs<=30000,'sdk_transport_config');
  if(this.mode==='pinned_sdk_scripted')must(this.allowSdkExecution===true,'sdk_transport_owner_run_gate');
  const python=resolve(this.python),binary=await realpath(python),runner=await realpath(this.runner);
  // Execute the configured venv path; resolving it for execution would discard its site-packages.
  must(sha(await readFile(binary))===this.pythonSha256&&sha(await readFile(runner))===this.runnerSha256,'sdk_transport_source_pin');
  const env=cleanEnv(python),version=await run(python,['-I','-c','import sys; print(".".join(map(str,sys.version_info[:3])))'],env);must(version==='3.12.14','sdk_transport_python_version');
  let lock=null,root=null;
  if(this.mode==='pinned_sdk_scripted'){
   must(this.sdkRoot&&this.requirementsLock,'sdk_transport_sdk_source_unavailable');try{root=await realpath(this.sdkRoot);}catch{must(false,'sdk_transport_sdk_source_unavailable');}lock=sha(await readFile(this.requirementsLock));must(lock===LOCK_SHA&&lock===this.requirementsSha256,'sdk_transport_lock_pin');
   await verifySdkSourceTree(root,{git:this.git,env,commit:ENGINE.sdk_commit});
   const versionSource=await readFile(join(root,'src/agents/version.py'),'utf8');must(/__version__\s*=\s*["']0\.24\.0["']/.test(versionSource),'sdk_transport_sdk_version');
  }
  return {python,runner,root,env,source:{runner_sha256:this.runnerSha256,python_sha256:this.pythonSha256,requirements_sha256:lock,sdk_commit:this.mode==='pinned_sdk_scripted'?ENGINE.sdk_commit:null},status:this.mode==='contract_fixture'?'READY_CONTRACT_FIXTURE_NOT_SDK':'READY_CHECKED_SOURCE_DEPENDENCIES_NOT_EXECUTED'};
 }
 async execute(context){
  must(!context.signal?.aborted,'sdk_transport_cancelled');const p=await this.preflight();must(!context.signal?.aborted,'sdk_transport_cancelled');
  const packet=buildSdkRequest(context,{mode:this.mode,source:p.source}),attempt=sha([packet.capability_id,packet.run_id,packet.lease_id]);
  must(!this.attempts.has(attempt),'sdk_transport_no_reexecution');this.attempts.add(attempt); // never retry a launched or ambiguous child
  this.requests.push(packet);
  const cwd=await mkdtemp(join(tmpdir(),'gptmax-sdk-transport-'));let result;
  try{result=await this.child(packet,p,cwd,context.signal);}finally{await rm(cwd,{recursive:true,force:true});}
  const response=validateSdkResponse(result,packet);this.receipts.push({format:'gptmax.sdk-transport-receipt.v1',mode:this.mode,request_sha256:sha(packet),response_sha256:sha(response),invocation_id:packet.invocation_id,capability_id:packet.capability_id,run_id:packet.run_id,lease_id:packet.lease_id,source:p.source,sdk_runtime_executed:response.sdk_runtime_executed,real_llm_executed:false,OS_isolation_verified:false,task_transition:false});return response;
 }
 child(packet,p,cwd,signal){return new Promise((ok,no)=>{
  let stdout='',stderrBytes=0,done=false,failed=null,hardKill;
  const child=spawn(p.python,['-I','-B','-X','pycache_prefix='+join(cwd,'bytecode'),p.runner,...(p.root?['--sdk-root',p.root]:[])],{env:p.env,cwd,stdio:['pipe','pipe','pipe'],detached:process.platform!=='win32',shell:false});this.spawned++;
  const kill=()=>{try{if(process.platform==='win32')child.kill('SIGTERM');else process.kill(-child.pid,'SIGTERM');}catch{}hardKill=setTimeout(()=>{try{if(process.platform==='win32')child.kill('SIGKILL');else process.kill(-child.pid,'SIGKILL');}catch{}},100);};
  const fail=code=>{if(!failed){failed=code;kill();}};
  const abort=()=>fail('sdk_transport_cancelled');signal?.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(()=>fail('sdk_transport_timeout'),Math.max(1,Math.min(this.timeoutMs,packet.expires_at-Date.now())));
  child.stdout.on('data',chunk=>{if(failed)return;stdout+=chunk.toString('utf8');if(Buffer.byteLength(stdout)>LIMIT)fail('sdk_transport_output_bound');});
  child.stderr.on('data',chunk=>{stderrBytes+=chunk.length;if(stderrBytes>4096)fail('sdk_transport_stderr_bound');}); // never return/log stderr contents
  child.stdin.on('error',()=>{});child.on('error',()=>fail('sdk_transport_spawn_failed'));
  child.on('close',code=>{if(done)return;done=true;clearTimeout(timer);clearTimeout(hardKill);signal?.removeEventListener('abort',abort);
   if(failed||code!==0){no(Object.assign(Error(failed|| (code===78?'sdk_transport_dependency_blocked':'sdk_transport_child_failed')),{code:failed|| (code===78?'sdk_transport_dependency_blocked':'sdk_transport_child_failed')}));return;}ok(stdout);
  });
  if(signal?.aborted)abort();child.stdin.end(canonical(packet));
 });}
 asBrokerFixtureTool(){
  must(this.mode==='contract_fixture','sdk_broker_profile_not_activated');const tool=async context=>{const r=await this.execute(context);return {operation:r.operation,output_sha256:r.output_sha256};};tool.executorKind='synthetic_python_transport_fixture_no_sdk';return tool;
 }
 asBrokerV2Tool({enabled=false}={}){
  must(enabled===true,'sdk_broker_v2_disabled');
  const tool=async context=>{
   must(context.capability?.format==='gptmax.execution-capability.v2','sdk_v2_capability_required');
   const response=await this.execute(context),request=this.requests.find(p=>p.invocation_id===response.invocation_id),receipt=this.receipts.find(p=>p.invocation_id===response.invocation_id);
   return {operation:response.operation,output_sha256:response.output_sha256,transcript:structuredClone({request,response,receipt})};
  };tool.executorKind='source_pinned_python_transport_v2';return tool;
 }
}
