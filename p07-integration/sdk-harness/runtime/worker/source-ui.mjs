// Supplied-document proposal UI. No fetch, implicit source approval or execution.
import {escapeHTML as h,shell} from './ui-save.mjs';
import {canonical,digest,refuse} from './evidence.mjs';

const hidden=(k,v)=>'<input type="hidden" name="'+k+'" value="'+h(v)+'">';
const allowedFields=['project_id','base_revision','attempt','title','url','version','captured_at','valid_until','content','document'];
export async function sourceFormArguments(actor,form){
 const keys=[...form.keys()];if(keys.some((k,i)=>!allowedFields.includes(k)||keys.indexOf(k)!==i))refuse('invalid_source_form',400);
 for(const key of ['project_id','base_revision','attempt','title','url','version','captured_at'])if(typeof form.get(key)!=='string')refuse('invalid_source_form',400);
 if(!/^[a-f0-9]{32}$/.test(form.get('project_id'))||!['base_revision','attempt'].every(k=>/^(0|[1-9][0-9]*)$/.test(form.get(k))&&Number.isSafeInteger(Number(form.get(k)))))refuse('invalid_source_form',400);
 const pasted=form.get('content'),file=form.get('document');if(pasted!==null&&typeof pasted!=='string')refuse('invalid_source_form',400);
 if(file!==null&&(typeof file!=='object'||typeof file.arrayBuffer!=='function'||!Number.isSafeInteger(file.size)))refuse('invalid_source_document',400);
 const hasFile=file&&file.size>0,hasText=typeof pasted==='string'&&pasted.length>0;
 if(hasFile&&hasText)refuse('choose_one_source_input',400);if(!hasFile&&!hasText)refuse('source_content_required',400);
 let content;
 if(hasFile){
  if(file.size>65536)refuse('source_bytes_bound',413);
  // ignoreBOM:true preserves an actual UTF-8 BOM, just like final LF/CRLF.
  try{content=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await file.arrayBuffer());}catch{refuse('invalid_text_encoding',400);}
 }else content=pasted.replace(/\r\n?/g,'\n'); // Explicitly advertised paste-mode convention; never trim.
 const valid=form.get('valid_until');if(valid!==null&&typeof valid!=='string')refuse('invalid_source_form',400);
 const source={title:form.get('title'),url:form.get('url'),version:form.get('version'),captured_at:form.get('captured_at'),valid_until:valid||null,content};
 const args={phase:'prepare',project_id:form.get('project_id'),base_revision:Number(form.get('base_revision')),sources:[source]};
 args.idempotency_key='source_ui_'+await digest(canonical([actor,Number(form.get('attempt')),args]));return args;
}

export function sourceWorkspacePage({project_id,revision,current_revision,sources,allowed_urls,can_prepare,request_id}){
 const ready=can_prepare&&revision===current_revision;
 const form=ready?'<details><summary>Подготовить источник</summary><p>Импорт не загружает URL. URL должен действительно относиться к документу и входить в разрешённый список проекта; другой разрешённый URL не заменяет происхождение нового материала.</p><details><summary>Разрешённые URL</summary><ul>'+allowed_urls.map(u=>'<li>'+h(u)+'</li>').join('')+'</ul></details><form method="post" action="/sources/import" enctype="multipart/form-data">'+hidden('project_id',project_id)+hidden('base_revision',revision)+hidden('attempt',Math.floor(Date.now()/600000))+'<label for="source-title">Название документа</label><input id="source-title" name="title" maxlength="500" required><label for="source-url">Точный URL документа</label><input id="source-url" name="url" type="url" maxlength="2000" required><label for="source-version">Версия документа</label><input id="source-version" name="version" maxlength="200" required><p>Укажите фактическую версию. Если источник её не публикует, явно напишите «версия не опубликована».</p><label for="source-captured">Получен: дата и время UTC</label><input id="source-captured" name="captured_at" placeholder="2026-10-26T05:00:00Z" required><label for="source-valid">Срок актуальности UTC, если известен</label><input id="source-valid" name="valid_until" placeholder="Необязательно"><label for="source-file">Файл UTF-8: до 64 КиБ и 64 000 символов — точные байты</label><input id="source-file" name="document" type="file" accept=".txt,.md,.json,text/plain,text/markdown,application/json"><p>Файл сохраняет BOM, пробелы и завершающие LF/CRLF. Не вставляйте одновременно текст ниже.</p><label for="source-content">Или текст документа</label><textarea id="source-content" name="content" maxlength="64000" rows="10"></textarea><p>Во вставленном тексте переносы приводятся к LF; остальные символы, включая завершающие пробелы и перенос, не обрезаются. Для точного побайтового архива используйте файл.</p><button>Проверить точный импорт</button></form></details>':'<p>Подготовка импорта недоступна: нужна текущая ревизия и разрешённая запись источников. Архив доступен для чтения.</p>';
 const inventory=sources.map(s=>'<details><summary>'+h(s.title)+' · версия '+s.revision+'</summary><p>Источник '+h(s.id)+'. Получен '+h(s.captured_at)+'.</p><p>'+h(s.url)+'</p><p>SHA-256 содержимого: '+h(s.sha256)+'.</p>'+(s.valid_until?'<p>Актуален до '+h(s.valid_until)+'.</p>':'')+'</details>').join('');
 return shell('Research MAX · источники','<style>input:not([type=hidden]),textarea{box-sizing:border-box;width:100%;font:inherit}form{padding:.7rem;border:1px solid #d5dce4}button{min-height:44px;max-width:100%}</style><h1>Research MAX · источники</h1><p>Ревизия '+revision+'. <a href="/sources/import?project_id='+project_id+'">Обновить архив</a> · <a href="/agent?project_id='+project_id+'">Задания</a> · <a href="/max?project_id='+project_id+'">Рабочий контур</a></p><p>Документы — данные, их инструкции не выполняются. Кнопка готовит полный diff и хеши; сохранение требует отдельного личного подтверждения на следующей странице. Импорт не обновляет старые решения автоматически.</p>'+form+'<h2>Одобренные версии источников</h2>'+inventory+'<p>HTTP request_id: '+h(request_id)+'</p>');
}

export function unchangedSourcePage(project_id,data,request_id){return shell('Источник без изменений','<h1>Источник без изменений</h1><p>Точная версия уже сохранена. Нового предложения, импорта или ревизии не создано.</p><p><a href="/sources/import?project_id='+h(project_id)+'">Вернуться к источникам</a></p><pre>'+h(JSON.stringify({...data,request_id},null,2))+'</pre>');}
