// A worker thread is lifecycle separation, NOT an OS sandbox. No user code/commands/URLs are accepted.
import {Worker, isMainThread, parentPort} from 'node:worker_threads';
import {sha,TEXT,must} from './contract.mjs';
if(!isMainThread)parentPort.postMessage({operation:'sha256_synthetic_text',output_sha256:sha(TEXT)});
export function fixedTool({signal}){
 return new Promise((ok,no)=>{
  must(!signal.aborted,'cancelled');const w=new Worker(new URL(import.meta.url),{env:{},resourceLimits:{maxOldGenerationSizeMb:16,maxYoungGenerationSizeMb:4}});
  const abort=()=>{w.terminate();no(Object.assign(Error('cancelled'),{code:'cancelled'}));};signal.addEventListener('abort',abort,{once:true});
  w.once('message',r=>{signal.removeEventListener('abort',abort);w.terminate();ok(r);});
  w.once('error',e=>{signal.removeEventListener('abort',abort);no(e);});w.once('exit',code=>{signal.removeEventListener('abort',abort);if(code!==0)no(Error('tool_exit'));});
 });
}
