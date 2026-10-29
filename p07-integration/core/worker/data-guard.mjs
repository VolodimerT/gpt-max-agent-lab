// Bounded heuristic admission/export guard, not proof that arbitrary text contains no secret.
const known=/(?:-----BEGIN\s*[A-Z ]*PRIVATE\s*KEY-----|\b(?:sk|ghp|github_pat)[-_][A-Za-z0-9_-]{20,}|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\bxox[baprs]-[A-Za-z0-9-]{10,}|\bAIza[A-Za-z0-9_-]{30,}|\bsk_(?:live|test)_[A-Za-z0-9]{16,}|\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}|\bAuthorization\s*:\s*Bearer\s+\S{12,}|["']?\b(?:api[_-]?key|access[_-]?token|password|client[_-]?secret|secret[_-]?access[_-]?key)["']?\s*[:=]\s*["']?[^\s"',}]{8,})/i;
const entropy=s=>{const counts=new Map();for(const c of s)counts.set(c,(counts.get(c)||0)+1);return [...counts.values()].reduce((h,n)=>h-n/s.length*Math.log2(n/s.length),0);};
function direct(s){
 if(known.test(s)||known.test(s.replace(/[\s\u200b-\u200d\ufeff]/gu,'')))return true;
 // Entropy is context-bound: ordinary SHA/source pins and public signatures are not credentials.
 for(const m of s.matchAll(/\b(?:credential|secret|token)\s*[:=]\s*["']?([A-Za-z0-9_+/=-]{20,512})/gi))if(entropy(m[1])>=3.5)return true;
 return false;
}
// Serialization and traversal limits are a distinct result, never evidence of a secret.
function boundedJSON(value,max){
 const parts=[],ancestors=new Set();let length=0,nodes=0;
 const add=s=>{length+=s.length;if(length>max)throw Error('limit');parts.push(s);};
 function walk(v,depth){
  if(++nodes>200000||depth>64)throw Error('limit');
  if(v===null||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v)){add(JSON.stringify(v));return;}
  if(typeof v==='string'){if(v.length>max)throw Error('limit');add(JSON.stringify(v));return;}
  if(!v||typeof v!=='object'||ancestors.has(v))throw Error('invalid');
  if(!Array.isArray(v)&&![Object.prototype,null].includes(Object.getPrototypeOf(v)))throw Error('invalid');
  ancestors.add(v);const array=Array.isArray(v);add(array?'[':'{');let first=true;
  // No Object.keys() copy: cap enumeration before allocating a huge key list.
  if(array){for(let i=0;i<v.length;i++){if(!first)add(',');first=false;walk(v[i],depth+1);}}
  else for(const k in v)if(Object.hasOwn(v,k)){if(!first)add(',');first=false;if(k.length>max)throw Error('limit');add(JSON.stringify(k)+':');walk(v[k],depth+1);}
  add(array?']':'}');ancestors.delete(v);
 }
 walk(value,0);return parts.join('');
}
export function scanData(value,{maxChars=4194304}={}){
 let raw;try{raw=typeof value==='string'?value:boundedJSON(value,maxChars);}catch(e){return {status:e.message==='limit'?'limit':'invalid'};}
 if(raw.length>maxChars)return {status:'limit'};
 const initial=raw.replace(/\\u([0-9a-f]{4})/gi,(_,h)=>String.fromCharCode(parseInt(h,16)));
 let frontier=[initial],work=0;
 // At most two URL/Base64 decoding hops, with an aggregate character-work budget.
 for(let depth=0;depth<=2;depth++){
  const next=[];
  for(const s of frontier){
   work+=s.length;if(work>maxChars*8)return {status:'limit'};
   if(direct(s))return {status:'secret'};
   if(depth===2)continue;
   try{const d=decodeURIComponent(s);if(d!==s)next.push(d);}catch{}
   const decoded=[];
   for(const m of s.matchAll(/[A-Za-z0-9_+/-]{20,8192}={0,2}/g)){
    // Direct/contextual matching above still examines hashes; only pointless Base64 work is skipped.
    if(/^[a-f0-9]{32,128}$/i.test(m[0])||/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(m[0]))continue;
    try{decoded.push(atob(m[0].replaceAll('-','+').replaceAll('_','/')));}catch{}
   }
   if(decoded.length)next.push(decoded.join(' '));
  }
  frontier=next;if(!frontier.length)break;
 }
 return {status:'safe'};
}
// New admissions fail closed for invalid/over-limit input; history callers report the exact class.
export function secretLike(value){return scanData(value).status!=='safe';}
