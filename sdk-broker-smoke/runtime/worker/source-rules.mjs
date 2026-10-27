// Shared non-writing source validation for Worker and offline CLI.
export const canonical=v=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':v!==null&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
const fail=code=>{throw Error(code);};
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
export const exact=(x,keys)=>{if(!object(x)||Object.keys(x).some(k=>!keys.includes(k)))fail('invalid_fields');};
export const text=(s,max)=>{if(typeof s!=='string'||!s.trim()||[...s].length>max)fail('invalid_text');return s;};
export const secret=/(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk|ghp|github_pat)[-_][A-Za-z0-9_-]{20,}|\bAuthorization\s*:\s*Bearer\s+\S{12,}|\b(?:api[_-]?key|access[_-]?token|password)\s*[:=]\s*[^\s]{12,})/i;
export const date=s=>{if(typeof s!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(s)||!Number.isFinite(Date.parse(s)))fail('invalid_timestamp');const d=new Date(s);if(d.toISOString().slice(0,19)!==s.slice(0,19))fail('invalid_timestamp');return s;};
export function sourceURL(s){
 text(s,2000);let u;try{u=new URL(s);}catch{fail('invalid_source_url');}
 if(u.protocol!=='https:'||u.username||u.password||u.port||secret.test(s))fail('invalid_source_url');
 if([...u.searchParams.keys()].some(k=>/^(token|key|password|secret|auth|authorization|access_token|api_key)$/i.test(k)))fail('credential_in_url');
 u.hash='';for(const key of [...u.searchParams.keys()])if(/^utm_/i.test(key))u.searchParams.delete(key);
 u.searchParams.sort();return u.href;
}
export function sourceInput(source,allowed){
 exact(source,['title','url','content','captured_at','version','valid_until']);
 const uri=sourceURL(source.url);if(!allowed.has(uri))fail('source_not_allowlisted');
 text(source.title,500);text(source.content,64000);text(source.version,200);date(source.captured_at);
 for(const v of [source.title,source.content,source.version])if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(v)||[...v].some(c=>c.codePointAt(0)>=0xd800&&c.codePointAt(0)<=0xdfff))fail('invalid_text_encoding');
 const until=source.valid_until??null;if(until!==null){date(until);if(Date.parse(until)<Date.parse(source.captured_at))fail('invalid_validity_range');}
 if(new TextEncoder().encode(source.content).length>65536)fail('source_bytes_bound');
 if(secret.test(source.title+'\n'+source.content+'\n'+source.version))fail('secret_like_input');
 return {...source,url:uri,valid_until:until};
}
