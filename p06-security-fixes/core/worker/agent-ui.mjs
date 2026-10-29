// Owner-facing proposal builder. Every saved transition still uses the existing
// personal confirmation UI and the managed ledger's commit revalidation.
import {escapeHTML as h,shell} from './ui-save.mjs';
import {canonical,digest,refuse} from './evidence.mjs';

const labels={proposed:'Предложена',approved:'Согласована',assigned:'Назначена',in_progress:'В работе',blocked_owner:'Ожидает владельца',done:'Результат записан',verified:'Атрибуция принята владельцем',cancelled:'Отменена'};
const actionLabels={create:'Создать предложение задания',edit:'Изменить задание',approve:'Согласовать задание',assign:'Назначить исполнителя',start:'Зафиксировать начало работы',block:'Зафиксировать ожидание владельца',resume:'Возобновить задание',complete:'Передать результат на приёмку',verify:'Принять атрибуцию результата',cancel:'Отменить задание',reopen:'Открыть заново'};
const actions={proposed:['edit','approve','block','cancel'],approved:['edit','assign','block','cancel'],assigned:['start','block','cancel'],in_progress:['complete','block','cancel'],blocked_owner:['resume','cancel'],done:['verify','reopen','cancel'],verified:['reopen'],cancelled:[]};
const id=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const hidden=(name,value)=>'<input type="hidden" name="'+name+'" value="'+h(value)+'">';
const panelURL=pid=>'/agent?project_id='+pid;

export async function taskFormArguments(actor,form){
 const operation=form.get('operation'),fields={create:['title','dependency'],edit:['task_id','title','dependency'],approve:['task_id'],assign:['task_id','assignee'],start:['task_id'],block:['task_id','reason'],resume:['task_id'],complete:['task_id','result'],verify:['task_id'],cancel:['task_id','reason'],reopen:['task_id','reason']}[operation];
 if(!fields)refuse('invalid_task_operation',400);
 const allowed=['project_id','base_revision','operation','attempt',...fields],keys=[...form.keys()];
 if(keys.some((k,i)=>!allowed.includes(k)||k!=='dependency'&&keys.indexOf(k)!==i)||!id(form.get('project_id'))||!/^(0|[1-9][0-9]*)$/.test(form.get('base_revision')??''))refuse('invalid_agent_form',400);
 const base_revision=Number(form.get('base_revision')),attempt=Number(form.get('attempt'));if(!/^(0|[1-9][0-9]*)$/.test(form.get('attempt')??'')||!Number.isSafeInteger(attempt)||!Number.isSafeInteger(base_revision))refuse('invalid_agent_form',400);
 const args={phase:'prepare',project_id:form.get('project_id'),base_revision,operation};
 for(const name of ['task_id','title','assignee','reason'])if(fields.includes(name)){if(!form.has(name))refuse('invalid_agent_form',400);args[name]=form.get(name);}
 if(fields.includes('dependency'))args.dependencies=form.getAll('dependency').sort();
 if(operation==='complete'){
  const result=JSON.parse(form.get('result')??'null');
  if(!result||typeof result!=='object'||Array.isArray(result)||Object.keys(result).some(k=>!['evidence','handoff_hash','handoff_revision'].includes(k)))refuse('invalid_agent_result_form',400);
  Object.assign(args,result);
 }
 // Exact form retries share a key, including after commit. A fresh ten-minute
 // form generation permits re-preparation after proposal expiry. It grants no rights.
 args.idempotency_key='agent_ui_'+await digest(canonical([actor,attempt,args]));return args;
}

function dependencies(reg,task,prefix){return reg.tasks.filter(t=>t.task_id!==task?.task_id).map(t=>'<label for="'+prefix+'-dep-'+t.task_id+'"><input id="'+prefix+'-dep-'+t.task_id+'" type="checkbox" name="dependency" value="'+t.task_id+'"'+(task?.dependencies.includes(t.task_id)?' checked':'')+'> '+h(t.title)+' · '+h(labels[t.state]??t.state)+'</label>').join('');}
function taskForm(reg,operation,task=null){
 const prefix=operation+'-'+(task?.task_id??'new');let fields='';
 if(['create','edit'].includes(operation))fields='<label for="'+prefix+'-title">Название задания</label><input id="'+prefix+'-title" name="title" maxlength="200" required value="'+h(task?.title??'')+'"><details><summary>Зависимости</summary>'+ (dependencies(reg,task,prefix)||'<p>Других заданий пока нет.</p>')+'</details>';
 if(operation==='assign')fields='<label for="'+prefix+'-assignee">Исполнитель</label><select id="'+prefix+'-assignee" name="assignee"><option value="work">ChatGPT Work · ручная передача</option><option value="codex">Codex · ручная передача</option><option value="owner">Владелец</option></select>';
 if(['block','cancel','reopen'].includes(operation))fields='<label for="'+prefix+'-reason">Причина</label><textarea id="'+prefix+'-reason" name="reason" maxlength="500" rows="3" required></textarea>';
 if(operation==='complete')fields='<p>Приложите фактический результат с цитатами уже сохранённых источников и исходным handoff_hash. Архивирование нового источника требует личного подтверждения. <a href="/sources/import?project_id='+reg.project_id+'">Подготовить источник результата</a>.</p><label for="'+prefix+'-result">Пакет результата JSON</label><textarea id="'+prefix+'-result" name="result" maxlength="16000" rows="8" required>'+h(JSON.stringify({handoff_hash:'',handoff_revision:reg.revision,evidence:[]},null,2))+'</textarea>';
 const blocked=operation==='start'&&task.blockers.length>0;
 return '<form method="post" action="/agent">'+hidden('project_id',reg.project_id)+hidden('base_revision',reg.revision)+hidden('operation',operation)+hidden('attempt',Math.floor(Date.now()/600000))+(task?hidden('task_id',task.task_id):'')+fields+'<button'+(blocked?' disabled':'')+'>'+h(actionLabels[operation])+'</button></form>';
}

export function agentPage(reg,{current_revision,can_prepare,request_id,selected_task_id=null}){
 const ready=can_prepare&&current_revision===reg.revision&&reg.coverage.complete;
 const cards=reg.tasks.filter(t=>!selected_task_id||t.task_id===selected_task_id).map(t=>'<article><h2>'+h(t.title)+'</h2><p>Статус: <strong>'+h(labels[t.state]??t.state)+'</strong>. Исполнитель: '+h(t.assignee??'не назначен')+'.</p><p>Задание '+h(t.task_id)+' · версия '+t.memory_revision+'.</p>'+(t.block_reason?'<p>'+h(t.block_reason)+'</p>':'')+(t.blockers.length?'<p>Незавершённые или устаревшие зависимости: '+t.blockers.length+'. Начало работы заблокировано.</p>':'')+(t.result?'<p>Результат записан. Независимое доказательство внешнего исполнения не предоставляется этим статусом.</p>':'<p>Результата пока нет.</p>')+(['assigned','in_progress'].includes(t.state)&&!t.blockers.length?'<p><a href="/max?'+h(new URLSearchParams({project_id:reg.project_id,revision:String(reg.revision),mode:'agent_handoff',task_id:t.task_id}))+'">Получить пакет для Work/Codex</a> — ручная передача, без запуска исполнителя.</p>':'')+'<p><a href="/agent?project_id='+reg.project_id+'&amp;revision='+reg.revision+'&amp;task_id='+t.task_id+'">Управлять этим заданием</a></p>'+(ready&&selected_task_id===t.task_id?(actions[t.state]??[]).map(op=>'<details><summary>'+h(actionLabels[op])+'</summary>'+taskForm(reg,op,t)+'</details>').join(''):'')+'</article>').join('');
 const pending=reg.pending_proposals.filter(p=>p.kind==='task').map(p=>'<li>'+h(p.record_id)+' · '+(p.status==='BLOCKED_OWNER_ACTION'&&id(p.proposal_id)?'<a href="/write/approve?proposal_id='+p.proposal_id+'&amp;save=1">Проверить и лично подтвердить изменение</a>':h(p.status==='EXPIRED_REPREPARE_REQUIRED'?'Срок предложения истёк':'Предложение относится к старой ревизии'))+'</li>').join('');
 return shell('Agent MAX · задания','<style>form{margin:1rem 0;padding:.6rem;border:1px solid #d5dce4}input:not([type=hidden]):not([type=checkbox]),textarea,select{box-sizing:border-box;width:100%;font:inherit}button{min-height:44px;max-width:100%;overflow-wrap:anywhere}</style><h1>Agent MAX · задания</h1><p>Ревизия '+reg.revision+'. <a href="'+panelURL(reg.project_id)+'">Обновить реестр</a> · <a href="/max?project_id='+reg.project_id+'">Рабочий контур</a></p><p>Кнопка готовит точное изменение. Оно попадёт в реестр только после вашего личного подтверждения на следующей странице. Первое сохранение создаёт задание со статусом «Предложена». Согласование, назначение и приёмка — отдельные подтверждаемые шаги. Начало работы фиксирует статус; Work/Codex получают пакет вручную.</p>'+(!ready?'<p>Этот экран доступен для чтения. Для изменений нужны актуальная ревизия, полный реестр и разрешённая запись.</p>':'')+(ready&&!selected_task_id&&reg.tasks.length<50?'<details><summary>Новое задание</summary>'+taskForm(reg,'create')+'</details>':'')+(cards||'<p>Сохранённых заданий нет. Кандидаты плана не становятся заданиями автоматически.</p>')+(pending?'<h2>Несохранённые предложения</h2><ul>'+pending+'</ul>':'')+'<p>HTTP request_id: '+h(request_id)+'</p>');
}
