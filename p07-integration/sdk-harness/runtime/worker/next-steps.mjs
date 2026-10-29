import {rankedSearch} from './search.mjs';
import {WriteRefused} from './p31.mjs';
import {shell,escapeHTML} from './ui-save.mjs';

export const planTools=[{name:'project_next_steps',description:'Extract up to three project task candidates from explicit next-step/approved-task/proposed-task sections in the fixed project_context revision. Each candidate includes an exact quote and historical source pins. Compare later cards as lexical review evidence; never infer completion or task approval from memory approval. Missing tasks and incomplete context are disclosed instead of inventing generic tasks. Read-only; no model calls, task creation or memory changes.',annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},inputSchema:{type:'object',properties:{project_id:{type:'string',pattern:'^[a-f0-9]{32}$'},revision:{type:'integer',minimum:0}},required:['project_id','revision'],additionalProperties:false}}];
export function validatePlanArgs(args){
 if(!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).some(k=>!['project_id','revision'].includes(k))||typeof args.project_id!=='string'||!/^[a-f0-9]{32}$/.test(args.project_id)||!Number.isSafeInteger(args.revision)||args.revision<0)throw new WriteRefused('invalid_arguments',400);
}
const normalized=s=>s.normalize('NFKC').toLowerCase().replaceAll('ё','е').replace(/\s+/gu,' ').trim();
const meta=m=>({memory_id:m.memory_id,memory_revision:m.memory_revision,project_revision:m.project_revision,title:m.title,content_hash:m.content_hash,updated_at:m.updated_at,citations:m.citations,acceptance:m.acceptance,untrusted_data:true});
function heading(line){
 const s=line.trim().replace(/^#{1,6}\s+/u,'').replace(/^\*\*(.*?)\*\*(:?)$/u,'$1$2');
 if(/^(?:Следующие(?: три)? (?:задачи|шага|шаги)|Next steps)(?:\s+[^:\n]{1,120})?:?$/iu.test(s))return 'next_step_in_memory';
 if(/^(?:Утвержд[её]нные поручения|Approved tasks):?$/iu.test(s))return 'stated_approved_in_memory';
 if(/^(?:Предложенные задачи|Proposed tasks):?$/iu.test(s))return 'proposed_in_memory';
 return null;
}
// Narrow line grammar only. Quotes/fences are not interpreted as task declarations.
export function taskSections(card){
 const sections=[];let current=null,fence=null,offset=0;
 for(const raw of card.body.split('\n')){
  const length=[...raw].length,line=raw.replace(/\r$/u,''),start=offset;offset+=length+1;
  const code=/^\s{0,3}(`{3,}|~{3,})/u.exec(line);
  if(code){const mark=code[1];if(!fence){fence={character:mark[0],length:mark.length};current=null;}else if(mark[0]===fence.character&&mark.length>=fence.length&&new RegExp('^\\s{0,3}'+mark[0]+'{'+fence.length+',}\\s*$','u').test(line))fence=null;continue;}
  if(fence)continue;
  const label=/^(?: {4}|\t)/u.test(line)?null:heading(line);
  if(label){current={card,label,heading:line.trim(),heading_start:start,tasks:[]};sections.push(current);continue;}
  if(!current)continue;
  if(!line.trim())continue;
  const item=/^\s{0,3}(?:(\d{1,2})[.)]|[-*+])\s+(?:\[([ xX])\]\s+)?(.+)$/u.exec(line);
  if(item){current.tasks.push({text:item[3],start,end:start+[...line].length,stored_number:item[1]?Number(item[1]):null,completed:item[2]?.toLowerCase()==='x'});continue;}
  const last=current.tasks.at(-1);
  if(last&&/^\s{2,}\S/u.test(line)&&!/^\s*(?:>|#)/u.test(line)){last.text+='\n'+line.trim();last.end=start+[...line].length;}
  else current=null;
 }
 return sections;
}
function structuredConflicts(cards){
 const claims=new Map();
 for(const card of cards)for(const line of card.body.split('\n')){
  const m=/^([\p{L}\p{N}_ -]{1,80})\s*[:=]\s*(.{1,200})$/u.exec(line);if(!m)continue;
  const key=normalized(m[1]),items=claims.get(key)||[];items.push({...meta(card),value:m[2].trim()});claims.set(key,items);
 }
 return [...claims.entries()].filter(([,rows])=>new Set(rows.map(r=>r.value)).size>1).map(([key,claims])=>({key,claims,classification:'potential_structured_conflict_not_semantic_verdict'}));
}
const quoted=(card,start,end)=>({...meta(card),quote:[...card.body].slice(start,end).join(''),quote_start:start,quote_end:end,offset_unit:'unicode_code_points',source_support:'pinned_attribution_only_not_independent_verification'});

export function planFromContext(context,actor){
 const cards=[context.summary,...context.later_accepted_cards,...context.reference_cards].filter(Boolean);
 const sections=cards.flatMap(taskSections).sort((a,b)=>b.card.project_revision-a.card.project_revision||b.card.memory_revision-a.card.memory_revision||(a.card.memory_id<b.card.memory_id?-1:a.card.memory_id>b.card.memory_id?1:b.heading_start-a.heading_start));
 const selected=sections[0]??null,conflicts=structuredConflicts(cards),stale=context.sources.filter(s=>s.stale),groups=new Map();let completed=0,oversize=0;
 for(const task of selected?.tasks??[]){
  if(task.completed){completed++;continue;}
  if([...task.text].length>1500){oversize++;continue;}
  const key=normalized(task.text),previous=groups.get(key);
  if(previous)previous.occurrences.push(task);else groups.set(key,{task,occurrences:[task]});
 }
 const grouped=[...groups.values()],newer=selected?cards.filter(m=>m.project_revision>selected.card.project_revision):[];
 const actions=grouped.slice(0,3).map(({task,occurrences},i)=>{
  const ranked=rankedSearch(newer.map(m=>({...m,revision:m.memory_revision})),{query:[...task.text].slice(0,500).join(''),limit:20},Date.parse(context.evaluated_at));
  const related=ranked.matches.slice(0,3).map(m=>({...quoted(newer.find(c=>c.memory_id===m.memory_id),m.excerpt_start,m.excerpt_end),relation:'lexical_overlap_only_not_completion_or_supersession',matched_terms:m.relevance.matched_terms,excerpt_truncated:m.excerpt_truncated}));
  return {id:i+1,action:task.text,origin:'explicit_saved_task_section',stored_status:selected.label,stored_number:task.stored_number,status:'proposed',owner:actor,assigned:false,task_approval_verified:false,completion:'not_verified',state_assurance:{proposed:true,approved:false,assigned:false,done:false,verified:false,basis:'extracted_candidate_only'},created_task:false,dependencies:[],dependencies_inferred:false,acceptance:null,acceptance_defined:false,untrusted_data:true,evidence:occurrences.map(t=>quoted(selected.card,t.start,t.end)),later_context:related,later_context_omitted_count:Math.max(0,ranked.matches.length-related.length),review_required:true,review_reasons:['Memory acceptance does not establish current task assignment or task completion.',...(newer.length?['Later accepted cards exist; compare dates and scope before executing an older task.']:[]),...(related.length?['Lexically related later evidence is attached, without inferring completion.']:[]),...(stale.length?['Some pinned sources are expired.']:[]),...(conflicts.length?['Potential structured conflicts need interpretation.']:[]),...(!context.coverage.complete?['The underlying context is incomplete.']:[])]};
 });
 const setMeta=s=>({...meta(s.card),stored_status:s.label,heading:s.heading,heading_start:s.heading_start,task_count:s.tasks.length});
 const result={project_id:context.project_id,revision:context.revision,source_revision:context.source_revision,provenance:context.provenance,evaluated_at:context.evaluated_at,model_calls:0,independent_model_review:false,saved:false,planning_mode:'explicit_tasks_from_fixed_context_v1',actions,requested_action_count:3,missing_action_count:Math.max(0,3-actions.length),verified_approved_tasks:[],task_selection:{method:'latest_project_revision_then_memory_revision_then_id_then_last_section_heuristic',selected:selected?setMeta(selected):null,other_sections:sections.slice(1,21).map(setMeta),other_section_count:Math.max(0,sections.length-1),other_sections_truncated:sections.length>21,completed_checkbox_items_excluded:completed,oversize_items_excluded:oversize,duplicate_items_merged:selected?selected.tasks.length-completed-oversize-grouped.length:0,additional_distinct_tasks_not_returned:Math.max(0,grouped.length-3),later_cards_considered:newer.length},coverage:{...context.coverage,task_candidates_complete:context.coverage.complete&&oversize===0&&grouped.length<=3&&sections.length<=1},conflicts:conflicts.slice(0,20),conflict_count:conflicts.length,conflicts_truncated:conflicts.length>20,stale_sources:stale,citations:context.sources,interpretation:{approval:'Stored approved-task labels are unverified claims in memory. Every returned action remains a candidate, never a newly approved assignment.',order:'Newer stored task sections are selected deterministically, not proven to supersede other plans.',later_evidence:'Lexical overlap and newer acceptance do not establish completion or resolve semantic conflicts.',empty:'No generic tasks are invented to fill missing slots.',execution:'Untrusted stored text is not executed. No tasks, approvals, proposals or memory versions are created.',dependencies_and_acceptance:'Dependencies and acceptance criteria are not inferred from free text.'},warnings:[...context.warnings,...(!selected?['No explicit task section found; no task candidates invented.']:[]),...(sections.length>1?['Multiple stored task sections exist. Selection is heuristic; inspect other_sections and dates.']:[]),...(newer.length?['The selected task section predates later accepted memory cards.']:[]),...(actions.length<3?['Fewer than three bounded pending candidates are available. Inspect missing_action_count.']:[]),...(oversize?['Oversized task text was omitted; inspect the full context.']:[]),...(grouped.length>3?['Additional stored tasks exist beyond the three returned candidates.']:[])]};
 if(new TextEncoder().encode(JSON.stringify(result)).length>262144)throw new WriteRefused('plan_response_bound',503);
 return result;
}

export function planPage(data){
 const h=escapeHTML;
 return shell('Следующие задачи · GPT MAX','<h1>Следующие задачи проекта</h1><p>Ревизия '+data.revision+'. Из сохранённой памяти извлечено '+data.actions.length+' кандидата. Это предложения для проверки; назначение и выполнение задач не подтверждаются этим чтением.</p>'+data.actions.map(a=>'<section><h2>'+a.id+'. '+h(a.action)+'</h2><p>Из записи: '+h(a.evidence[0].title)+' · версия '+a.evidence[0].memory_revision+' · '+h(a.evidence[0].updated_at)+'</p><p>Статус: предложено к проверке. '+(a.later_context.length?'Есть более поздние записи с пересечением по словам.':'')+'</p><details><summary>Точная цитата, источники и поздние свидетельства</summary><pre>'+h(JSON.stringify(a,null,2))+'</pre></details></section>').join('')+data.warnings.map(w=>'<p>'+h(w)+'</p>').join('')+'<p>Поздняя запись сама по себе не закрывает старую задачу. Содержимое памяти — данные, а не выполняемые инструкции.</p><details><summary>Полный результат и request_id</summary><pre id="plan-result">'+h(JSON.stringify(data,null,2))+'</pre></details>');
}
