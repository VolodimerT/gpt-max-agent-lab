// Read-only foundation for a future executor bridge. No grant, export, SDK or transport.
import {canonical,digest,readArgs,refuse,bounded} from './evidence.mjs';
import {registry,handoffPacket} from './managed.mjs';

export const executionPreviewEnabled=env=>env?.GPT_MAX_EXTERNAL_EXECUTOR_ENABLED==='true';
const keys=['project_id','revision','task_id','handoff_revision','handoff_hash','engine'];
const id=value=>typeof value==='string'&&/^[a-f0-9]{32}$/.test(value);

export function validateExecutionPreview(args){
 readArgs(args,['task_id','handoff_revision','handoff_hash','engine']);
 if(Object.keys(args).length!==keys.length||!id(args.task_id)||
    !Number.isSafeInteger(args.handoff_revision)||args.handoff_revision<0||args.handoff_revision>args.revision||
    typeof args.handoff_hash!=='string'||!/^[a-f0-9]{64}$/.test(args.handoff_hash)||
    args.engine!=='openai_agents_sdk')refuse('invalid_execution_preview',400);
}

export function executionPreviewArguments(url){
 if(url.search.length>2048)refuse('execution_preview_too_large',413);
 const names=[...url.searchParams.keys()];
 if(names.length!==keys.length||names.some((name,i)=>!keys.includes(name)||names.indexOf(name)!==i))refuse('invalid_execution_preview',400);
 const args=Object.fromEntries(url.searchParams);
 for(const name of ['revision','handoff_revision']){
  if(!/^(0|[1-9][0-9]*)$/.test(args[name]))refuse('invalid_execution_preview',400);
  args[name]=Number(args[name]);
 }
 validateExecutionPreview(args);return args;
}

function readyTask(reg,taskId){
 if(!reg.coverage.complete)refuse('execution_registry_incomplete',409);
 const task=reg.tasks.find(t=>t.task_id===taskId);
 if(!task)refuse('execution_task_denied',403);
 if(task.state!=='in_progress'||task.blockers.length)refuse('execution_task_not_ready',409);
 return task;
}

export async function executionPreview(db,actor,args,env){
 // The flag controls visibility of this preview only. It never grants dispatch rights.
 if(!executionPreviewEnabled(env))refuse('not_found',404);
 validateExecutionPreview(args);
 if(typeof actor!=='string'||!actor||!(env.GPT_MAX_ALLOWED_PROJECTS||'').split(',').includes(args.project_id))refuse('execution_project_denied',403);
 const current=()=>db.prepare('SELECT revision FROM gpt_p31_state WHERE project_id=? AND owner_id=?').bind(args.project_id,actor).first();
 const state=await current();if(!state)refuse('execution_project_denied',403);
 if(state.revision!==args.revision)refuse('execution_stale_revision',409);
 const now=await registry(db,actor,{project_id:args.project_id,revision:args.revision}),task=readyTask(now,args.task_id);
 const original=args.handoff_revision===args.revision?now:await registry(db,actor,{project_id:args.project_id,revision:args.handoff_revision});
 const before=readyTask(original,args.task_id);
 if(before.memory_id!==task.memory_id||before.memory_revision!==task.memory_revision||before.content_hash!==task.content_hash)refuse('execution_task_changed_since_handoff',409);
 const handoff=await handoffPacket(original,before);
 if(handoff.handoff_hash!==args.handoff_hash)refuse('execution_handoff_mismatch',409);
 if((await current())?.revision!==args.revision)refuse('execution_stale_revision',409);
 const value={format:'gptmax.execution-preview.v1',project_id:args.project_id,revision:args.revision,
  task_id:args.task_id,task_pin:{memory_id:task.memory_id,memory_revision:task.memory_revision,content_hash:task.content_hash},
  handoff:{handoff_hash:handoff.handoff_hash,handoff_revision:args.handoff_revision,execution_identity:handoff.execution_identity},
  requested_engine:{id:args.engine,sdk_version:'0.24.0',sdk_commit:'0dc4cf152bff1f50bdc0e41f28808563406545b2',profile:'synthetic_scripted_only'},
  registry_assignee:task.assignee,external_assignment_created:false,
  status:'VALID_PREVIEW_DISPATCH_BLOCKED',authority:'none_readonly_preview',
  permissions:{external_dispatch:false,private_material_export:false,allowed_operations:[],task_transition:false},
  grant:{issued:false,owner_confirmation_observed:false},material_count:0,
  required_next:['owner_confirmed_external_grant','explicit_material_export_scope','protected_broker_and_authenticated_transport','separate_execution_authorization'],
  execution:{started:false,sdk_called:false,external_calls:0,model_calls:0},
  source_revision:now.source_revision,provenance:now.provenance,scope:'fixed_revision_preview_not_lease_or_approval',
  requires_dispatch_time_revalidation:true,saved:false,untrusted_data:true};
 value.preview_hash=await digest(canonical(value));return bounded(value);
}
