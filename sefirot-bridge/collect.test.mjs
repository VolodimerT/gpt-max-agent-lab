import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { collect, pilot, repository } from './collect.mjs';
import { proposal, projectName } from './proposal.mjs';

const sha = n => n.repeat(40);
const project = '6'.repeat(32);
const clock = () => Date.parse('2026-11-26T00:00:00Z');
const status = {project_id:project,project:{id:project,name:projectName},state:'authorised_revision',
  provenance:{dataset_kind:'real_snapshot'},revision:0};
function mock(fault) {
  let reads = 0;
  return endpoint => {
    if (endpoint === 'pulls/90') {
      reads++;
      return {number:90,base:{sha:sha('a')},head:{repo:{full_name:fault==='foreign'?'Elsewhere/Fork':repository},
        sha:fault==='stale' || (fault==='race' && reads===2)?sha('1'):pilot.commit},merge_commit_sha:sha('b')};
    }
    if (endpoint.startsWith('contents/')) {
      assert.ok(endpoint.endsWith('?ref='+pilot.commit));
      const path = endpoint.slice('contents/'.length).split('?')[0];
      const bytes = Buffer.from('Проверяемый файл.\n');
      const blob = createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
      return { path,type:'file',encoding:'base64',size:bytes.length,content:bytes.toString('base64'),
        sha:fault==='blob'?sha('4'):blob };
    }
    if (endpoint.startsWith('git/commits/')) return {tree:{sha:fault==='tree'&&endpoint.endsWith(sha('b'))?sha('5'):sha('4')}};
    if (endpoint.startsWith('actions/runs?')) {
      const workflow_runs = ['tests','shared-provider-budget'].map((name,index)=>({
        id:index+1,name,run_attempt:1,event:'pull_request',head_sha:pilot.commit,status:'completed',conclusion:'success',
        pull_requests:[{number:90,head:{sha:pilot.commit},base:{sha:fault==='base'?sha('0'):sha('a')}}],
      }));
      return {total_count:workflow_runs.length,workflow_runs};
    }
    if (/^actions\/runs\/[12]\/attempts\/1\/jobs/.test(endpoint)) {
      return {total_count:1,jobs:[{name:'matrix',status:'completed',conclusion:fault==='job'?'failure':'success'}]};
    }
    assert.fail(endpoint);
  };
}

test('collects immutable bytes and CI bound to the PR head and base', () => {
  const bundle = collect(pilot,mock(),clock);
  assert.equal(bundle.sources.length,3);
  assert.ok(bundle.sources.every(s=>s.version===pilot.commit));
  assert.equal(bundle.pins.filter(p=>p.git_blob).length,2);
  const plan = proposal(bundle,status,clock());
  assert.deepEqual(plan.allowlist_entry[project],bundle.sources.map(s=>s.url));
  assert.deepEqual(proposal(bundle,status,clock()),plan);
  assert.equal(plan.source_import.phase,'prepare');
});

for (const [fault,reason] of Object.entries({foreign:'stale_or_foreign_pr_head',stale:'stale_or_foreign_pr_head',
  race:'stale_or_foreign_pr_head',blob:'github_blob_mismatch',tree:'ci_merge_tree_differs',
  base:'ci_run_missing_or_ambiguous',job:'ci_job_not_confirmed'})) {
  test('refuses '+fault+' evidence', () => assert.throws(()=>collect(pilot,mock(fault),clock),{message:reason}));
}

test('cannot prepare writes for GPT MAX memory, expired captures or altered content',()=>{
  const bundle = collect(pilot,mock(),clock);
  assert.throws(()=>proposal(bundle,{...status,project:{id:project,name:'GPT MAX'}},clock()),
    {message:'dedicated_sefirot_project_required'});
  assert.throws(()=>proposal(bundle,status,Date.parse(bundle.valid_until)),{message:'bridge_bundle_not_current'});
  bundle.sources[0].content+='Altered.';
  assert.throws(()=>proposal(bundle,status,clock()),{message:'bridge_source_pin_mismatch'});
});
