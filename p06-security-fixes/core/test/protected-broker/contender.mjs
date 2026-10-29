import {parentPort,workerData} from 'node:worker_threads';
import {Core} from '../../experimental/protected-execution/core.mjs';
const c=new Core({...workerData.cfg,authority:async()=>workerData.snapshot});
try{const r=await c.operation('claim',workerData.args,workerData.cfg.brokerPeer);parentPort.postMessage({ok:true,state:r.state});}catch(e){parentPort.postMessage({ok:false,error:e.code||e.message});}finally{c.close();}
