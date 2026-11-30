import test from 'node:test';
import assert from 'node:assert/strict';
import {projectReview} from './project-review.mjs';
const args={project_id:'a'.repeat(32), revision:7, link_id:'fixture'};
test('three existing read operations share the explicit project and revision',async()=>{
    const names=[];
    const tools=new Proxy({}, {get:(_,name)=>async input=>{
        assert.deepEqual(input,args);
        names.push(name.split('_p1_').pop());
        return {content:[{type:'text',text:'untrusted fixture'}]};
    }});
    const data=await projectReview(tools,args);
    assert.deepEqual(names,['project_context','critic_review','agent_tasks']);
    assert.equal(data.execution_authority,false);
});
test('error stops the review before registry and no partial receipt escapes',async()=>{
    let count=0;
    const tools=new Proxy({}, {get:()=>async()=>++count===2?{isError:true}:{content:[{}]}});
    await assert.rejects(projectReview(tools,args), /critic_review_unavailable/);
    assert.equal(count,2);
});
test('human-readable LAB alias cannot select an owner project',async()=>{
    await assert.rejects(projectReview({}, {...args,project_id:'lab'}), /explicit_project/);
});
