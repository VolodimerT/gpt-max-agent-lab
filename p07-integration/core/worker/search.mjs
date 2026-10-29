// Deterministic lexical ranking. No embeddings, network, models or writes.
const stop=new Set('а в во и или на не но о об от по про с со у к ко до за из для при мы вы я ты он она они это этой этот что как где какие какой какая когда ли же бы уже еще пожалуйста покажи the a an and or of to in for is are what how please'.split(' '));
const normal=s=>s.normalize('NFKC').toLowerCase().replaceAll('ё','е');
const word=/[\p{L}\p{N}_]+/gu;
function stem(s){
 if(!/^[а-я]{5,}$/u.test(s))return s;
 const value=s.replace(/(?:иями|ями|ами|ого|его|ому|ему|ыми|ими|иях|ах|ях|ить|ать|ять|ия|ие|ий|ии|ию|ые|ое|ая|ую|яя|ей|ов|ев|ам|ям|ом|ем|а|я|ы|и|у|ю|е|о|й|ь)$/u,'');
 return value.length>=4?value:s;
}
const tokens=s=>[...normal(s).matchAll(word)].map(m=>({value:m[0],stem:stem(m[0])}));
const equal=(a,b)=>a.value===b.value||a.stem===b.stem;
const textOrder=(a,b)=>a===b?0:a<b?-1:1;
function termsFor(query){return [...new Map(tokens(query).filter(t=>!stop.has(t.value)).map(t=>[t.stem,t])).values()];}
function excerpt(body,terms,limit){
 const points=[...body];let start=0;
 if(points.length>limit){
  // Locate in the original string: NFKC can change offsets, so normalised
  // indexes must never be used to slice source text.
  const hit=[...body.matchAll(word)].find(m=>terms.some(t=>equal(t,{value:normal(m[0]),stem:stem(normal(m[0]))})));
  if(hit){const offset=[...body.slice(0,hit.index)].length;start=Math.max(0,Math.min(offset-160,points.length-limit));}
 }
 const end=Math.min(points.length,start+limit);
 return {body:points.slice(start,end).join(''),excerpt_truncated:start>0||end<points.length,excerpt_start:start,excerpt_end:end,body_length:points.length};
}
export function rankedSearch(memories,args,at=Date.now()){
 const terms=termsFor(args.query),limit=args.limit??5;
 if(!terms.length)return {matches:[],limit,search_mode:'ranked_lexical_unicode_v1',query_terms:[]};
 const phrase=tokens(args.query).map(t=>t.value).join(' ');
 const contextIntent=/(?:восстанов\p{L}*.*контекст|контекст.*восстанов\p{L}*|последн\p{L}* состояни|где останов)/u.test(normal(args.query));
 const candidates=[];
 for(const m of memories){
  if(m.valid_until&&Date.parse(m.valid_until)<=at)continue;
  const title=tokens(m.title),body=tokens(m.body),all=[...title,...body];
  const matched=terms.filter(t=>all.some(w=>equal(t,w)));
  const contextCard=contextIntent&&/\bGPTMAX_CONTEXT_[A-Z0-9_]+\b/u.test(m.body);
  if(!matched.length&&!contextCard)continue;
  const inTitle=terms.filter(t=>title.some(w=>equal(t,w)));
  const exactTitle=title.map(t=>t.value).join(' ')===phrase;
  const exactPhrase=all.map(t=>t.value).join(' ').includes(phrase);
  const exactIdentifier=terms.some(t=>/[_\d]/u.test(t.value)&&all.some(w=>w.value===t.value));
  const rank=[+exactIdentifier,+contextCard,+exactTitle,matched.length/terms.length,inTitle.length/terms.length,+exactPhrase];
  candidates.push({memory:m,rank,relevance:{matched_terms:matched.map(t=>t.value),missing_terms:terms.filter(t=>!matched.includes(t)).map(t=>t.value),title_terms:inTitle.map(t=>t.value),coverage:matched.length/terms.length,context_marker_routed:contextCard,exact_phrase:exactPhrase,interpretation:'lexical_evidence_not_truth_or_probability'}});
 }
 candidates.sort((a,b)=>{for(let i=0;i<a.rank.length;i++){if(a.rank[i]!==b.rank[i])return b.rank[i]-a.rank[i];}return textOrder(b.memory.updated_at??'',a.memory.updated_at??'')||textOrder(a.memory.memory_id??a.memory.id,b.memory.memory_id??b.memory.id);});
 return {matches:candidates.slice(0,limit).map(c=>({...c.memory,...excerpt(c.memory.body,terms,limit===1?8000:1500),relevance:c.relevance})),limit,search_mode:'ranked_lexical_unicode_v1',query_terms:terms.map(t=>t.value)};
}
