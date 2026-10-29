import {execFileSync} from 'node:child_process';
import {readFile,realpath,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {sha,uid} from '../../experimental/protected-execution/contract.mjs';
import {SdkTransport} from '../../experimental/protected-execution/sdk-transport.mjs';
import {unit} from '../protected-broker/fixture.mjs';
export async function config(extra={}){
 const python=await realpath(execFileSync('python3',['-I','-c','import sys; print(sys.executable)'],{encoding:'utf8'}).trim()),runner=fileURLToPath(new URL('../../experimental/protected-execution/sdk-child.py',import.meta.url));
 return {enabled:true,mode:'contract_fixture',python,pythonSha256:sha(await readFile(python)),runner,runnerSha256:sha(await readFile(runner)),...extra};
}
export async function transportFixture(fn,extra={}){
 const f=unit(),transport=new SdkTransport(await config(extra)),cap=await f.issue(),controller=new AbortController(),context={capability:cap.payload,run_id:uid(),lease_id:uid(),signal:controller.signal};
 try{await fn({f,transport,cap,context,controller});}finally{f.dispose();}
}
// Trusted test-only source variants, explicitly NOT an SDK implementation.
export async function faultRunner(fault,fn){
 const dir=await mkdtemp(join(tmpdir(),'gptmax-transport-fault-')),runner=join(dir,'fixture.py');
 const text=`import json,sys,hashlib,time,os\np=json.load(sys.stdin)\nF=${JSON.stringify(fault)}\nif F=='cache' and (not sys.dont_write_bytecode or not sys.pycache_prefix or os.path.exists(sys.pycache_prefix) or not sys.pycache_prefix.startswith(os.getcwd()+os.sep)):sys.exit(8)\nif F=='sleep': time.sleep(30)\nif F=='exit': print('synthetic_error_secret',file=sys.stderr);sys.exit(7)\nif F=='overflow': print('x'*20000);sys.exit(0)\nr={'format':'gptmax.sdk-transport-response.v1','mode':p['mode'],'invocation_id':p['invocation_id'],'request_sha256':hashlib.sha256(json.dumps(p,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest(),**{k:p[k]for k in ['capability_id','project_id','task_id','run_id','lease_id','operation','source','engine']},'output_sha256':p['material']['sha256'],'material_sha256':p['material']['sha256'],'sdk_runtime_executed':False,'scripted_model_calls':0,'tool_effects':1,'provider_calls':0,'network_attempts':0,'real_llm_executed':False,'production_task_transition':False,'credential_environment':False}\nif F=='sdk_lie': r['sdk_runtime_executed']=True;r['scripted_model_calls']=2\nif F=='run': r['run_id']='f'*32\nif F=='nonce': r['invocation_id']='f'*32\nif F=='source': r['source']={**r['source'],'runner_sha256':'0'*64}\nif F=='env' and any(k in os.environ for k in ['OPENAI_API_KEY','GITHUB_TOKEN','PRIVATE_MEMORY_SENTINEL']):sys.exit(9)\nraw=json.dumps(r,sort_keys=True,separators=(',',':'),ensure_ascii=False)\nif F=='duplicate':raw=raw[:-1]+',"provider_calls":0}'\nprint(raw)\n`;
 await writeFile(runner,text);try{await fn({runner,runnerSha256:sha(text)});}finally{await rm(dir,{recursive:true,force:true});}
}
