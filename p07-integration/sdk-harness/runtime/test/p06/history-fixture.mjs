// Bulk synthetic commits through the real SQL gates/apply triggers; no live owner or data.
import {canonical,sha} from '../../worker/index.js';
import {actor,pid} from '../fixtures/execution-grant-fixture.mjs';
export async function seedSafeChanges(g,count=510){
 const now=new Date().toISOString(),expires=new Date(Date.now()+600000).toISOString(),epoch=(await g.db.prepare('SELECT epoch FROM gpt_p31_epochs WHERE project_id=?').bind(pid).first()).epoch;
 const memory='d'.repeat(32),commands=[];
 for(let i=0;i<count;i++){
  const base=12+i,proposal=g.uid(),request=g.uid(),session=await sha('synthetic_history_session_'+i),digest=await sha('public_sha256_'+i);
  const record=canonical({title:'Safe fixture '+i,body:'Public history '+digest+' '+await sha('second_public_'+i)+' '+crypto.randomUUID(),source_ids:[],source_pins:[],valid_until:null,created_at:now}),hash=await sha(record);
  commands.push(g.db.prepare('INSERT INTO gpt_p31_proposals VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(proposal,actor,pid,memory,base,i,record,hash,digest,'fixture_prepare_'+digest,now,expires,null));
  // Explicit columns avoid relying on table declaration order in generated approval fixtures.
  commands.push(g.db.prepare('INSERT INTO gpt_p31_csrf(session_hash,form_hash,actor_id,project_id,proposal_id,content_hash,base_revision,expires_at,used_at) VALUES(?,?,?,?,?,?,?,?,NULL)').bind(session,await sha('form_'+i),actor,pid,proposal,hash,base,expires));
  commands.push(g.db.prepare('INSERT INTO gpt_p31_approvals VALUES(?,?,?,?,?,?,?,?,?,?,NULL,?)').bind(g.uid(),proposal,actor,pid,hash,base,epoch,session,now,expires,request));
  commands.push(g.db.prepare('INSERT INTO gpt_p31_changes VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').bind(g.uid(),proposal,actor,pid,memory,hash,base,base+1,i+1,'fixture_commit_'+digest,g.uid(),now));
 }
 // Bound statement batches; real commit triggers create revisions, consume approval and append audit.
 for(let start=0;start<commands.length;start+=100)await g.db.batch(commands.slice(start,start+100));
}
