// Bounded heuristic admission/export guard, not proof that arbitrary text contains no secret.
const known=/(?:-----BEGIN\s*[A-Z ]*PRIVATE\s*KEY-----|\b(?:sk|ghp|github_pat)[-_][A-Za-z0-9_-]{20,}|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\bxox[baprs]-[A-Za-z0-9-]{10,}|\bAIza[A-Za-z0-9_-]{30,}|\bsk_(?:live|test)_[A-Za-z0-9]{16,}|\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}|\bAuthorization\s*:\s*Bearer\s+\S{12,}|["']?\b(?:api[_-]?key|access[_-]?token|password|client[_-]?secret|secret[_-]?access[_-]?key)["']?\s*[:=]\s*["']?[^\s"',}]{8,})/i;
const entropy=s=>{const counts=new Map();for(const c of s)counts.set(c,(counts.get(c)||0)+1);return [...counts.values()].reduce((h,n)=>h-n/s.length*Math.log2(n/s.length),0);};
function direct(s){
 if(known.test(s)||known.test(s.replace(/[\s\u200b-\u200d\ufeff]/gu,'')))return true;
 // Entropy is context-bound: ordinary SHA/source pins and public signatures are not credentials.
 for(const m of s.matchAll(/\b(?:credential|secret|token)\s*[:=]\s*["']?([A-Za-z0-9_+/=-]{20,512})/gi))if(entropy(m[1])>=3.5)return true;
 return false;
}
export function secretLike(value){
 const raw=typeof value==='string'?value:JSON.stringify(value);if(typeof raw!=='string')return false;
 if(raw.length>4194304)return true;
 let s=raw.replace(/\\u([0-9a-f]{4})/gi,(_,h)=>String.fromCharCode(parseInt(h,16)));
 for(let depth=0;depth<2;depth++){
  if(direct(s))return true;
  try{const d=decodeURIComponent(s);if(d!==s&&direct(d))return true;}catch{}
  let decoded='';let count=0;
  for(const m of s.matchAll(/[A-Za-z0-9_+/-]{20,8192}={0,2}/g)){
   if(++count>2048)return true;
   try{const b=m[0].replaceAll('-','+').replaceAll('_','/');const d=atob(b);if(direct(d))return true;decoded+=' '+d;}catch{}
  }
  s=decoded;if(!s)break;
 }return false;
}
