import https from 'node:https';
import tls from 'node:tls';
import {sha,canonical,must} from './contract.mjs';
const LIMIT=16384;
function credentialsOnly(c){must(c&&c.ca&&Object.keys(c).every(k=>['ca','key','cert'].includes(k)),'credentials_config');return c;}
async function body(stream){let n=0,parts=[];for await(const b of stream){n+=b.length;must(n<=LIMIT,'body_limit');parts.push(b);}return JSON.parse(Buffer.concat(parts).toString('utf8'));}
// Real loopback mTLS. Keys are generated only inside the synthetic fixture's private temporary directory.
export async function serve({credentials,peerPin,handler,enabled=false}){
 credentialsOnly(credentials);must(credentials.key&&credentials.cert&&/^[a-f0-9]{64}$/.test(peerPin),'transport_config');
 const server=https.createServer({...credentials,requestCert:true,rejectUnauthorized:true,minVersion:'TLSv1.3'},async(req,res)=>{
  try{
   must(enabled===true,'transport_disabled');must(req.socket.authorized&&sha(req.socket.getPeerCertificate().raw)===peerPin,'peer_pin_denied');
   must(req.method==='POST'&&req.headers['content-type']==='application/json'&&/^\/[a-z]+$/.test(req.url),'http_shape');
   req.setTimeout(2000,()=>req.destroy());const args=await body(req),out=await handler(req.url,args,peerPin);
   const raw=canonical(out);must(Buffer.byteLength(raw)<=LIMIT,'response_limit');res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});res.end(raw);
  }catch(e){if(!res.destroyed){res.writeHead(403,{'content-type':'application/json','cache-control':'no-store'});res.end(canonical({error:e.code&&/^[a-z_]+$/.test(e.code)?e.code:'protocol_denied'}));}}
 });
 server.headersTimeout=2000;server.requestTimeout=2000;server.maxConnections=16;server.on('tlsClientError',()=>{});
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});
 return {port:server.address().port,close:()=>new Promise((ok,no)=>server.close(e=>e?no(e):ok()))};
}
export function client({credentials,port,servername,peerPin,timeoutMs=1500}){
 credentialsOnly(credentials);must(/^[a-f0-9]{64}$/.test(peerPin),'transport_config');
 must(Number.isInteger(port)&&port>0&&port<=65535&&['core.test','broker.test'].includes(servername)&&timeoutMs>=20&&timeoutMs<=5000,'transport_config');
 return (path,args)=>new Promise((ok,no)=>{
  const raw=canonical(args);if(Buffer.byteLength(raw)>LIMIT){no(Error('body_limit'));return;}
  const req=https.request({host:'127.0.0.1',port,servername,path,method:'POST',...credentials,agent:false,rejectUnauthorized:true,minVersion:'TLSv1.3',
   checkServerIdentity:(name,cert)=>tls.checkServerIdentity(name,cert)|| (sha(cert.raw)!==peerPin?Error('server_pin_denied'):undefined),
   headers:{'content-type':'application/json','content-length':Buffer.byteLength(raw)}},async res=>{
   try{const out=await body(res);if(res.statusCode!==200){no(Object.assign(Error(out.error||'transport_denied'),{code:out.error}));return;}ok(out);}catch(e){no(e);}
  });
  req.setTimeout(timeoutMs,()=>req.destroy(Object.assign(Error('transport_timeout'),{code:'transport_timeout'})));req.on('error',no);req.end(raw);
 });
}
