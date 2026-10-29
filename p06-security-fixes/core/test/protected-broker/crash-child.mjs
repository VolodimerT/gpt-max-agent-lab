// Abrupt BROKER process death after durable Core start and local RUNNING fence.
import {Broker} from '../../experimental/protected-execution/broker.mjs';
import {client} from '../../experimental/protected-execution/transport.mjs';
let raw='';for await(const b of process.stdin)raw+=b;const x=JSON.parse(raw);
const credentials=Object.fromEntries(Object.entries(x.credentials).map(([k,v])=>[k,Buffer.from(v,'base64')]));
const b=new Broker({...x.broker,coreClient:client({...x.client,credentials}),tool:async()=>process.exit(23)});
await b.submit(x.args);process.exit(99);
