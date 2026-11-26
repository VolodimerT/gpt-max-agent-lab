import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import worker, { canonical, sha } from '../sdk-broker-smoke/runtime/worker/index.js';
import { initialise } from '../sdk-broker-smoke/runtime/worker/p31.mjs';
import { pilot, repository } from './collect.mjs';
import { evidenceHandoff, projectName, proposal } from './proposal.mjs';

const runtime = new URL('../sdk-broker-smoke/runtime/', import.meta.url);
const require = createRequire(new URL('../sdk-broker-smoke/package.json', import.meta.url));
const { Miniflare } = require('miniflare');
const owner = 'bridge-test-owner';
const identity = { 'oai-authenticated-user-id': owner, 'oai-authenticated-user-email': 'owner@example.test' };
const project = '1'.repeat(32), control = '2'.repeat(32);
const origin = 'https://bridge.test';
const capture = process.env.SEFIROT_PILOT_BUNDLE;
const stamp = '2026-11-26T00:00:00Z';

async function seed(db, project_id, name, commit) {
  const payload = { projects:[{ id:project_id, name, created_at:stamp }], sources:[], memories:[] };
  const hashes = {};
  for (const [key, value] of Object.entries({ ...payload, payload })) hashes[key] = await sha(canonical(value));
  const header = { schema_version:1, source_commit:commit, counts:{projects:1,sources:0,memories:0}, hashes };
  const snapshot = { ...header, exported_at:stamp, payload, snapshot_id:await sha(canonical(header)) };
  const record = canonical(snapshot);
  await db.batch([
    db.prepare('INSERT INTO gpt_p2_snapshots VALUES(?,?,?,?,?)').bind(snapshot.snapshot_id,owner,record,await sha(record),stamp),
    db.prepare('INSERT INTO gpt_p2_projects VALUES(?,?,?)').bind(project_id,owner,snapshot.snapshot_id),
  ]);
  await initialise(db,owner,project_id,snapshot,crypto.randomUUID().replaceAll('-',''));
  return snapshot.snapshot_id;
}

test('PR #90 uses the original MCP and owner approval in isolated D1', { skip: !capture }, async () => {
  const bundle = JSON.parse(readFileSync(capture,'utf8'));
  assert.equal(bundle.repository,repository);
  assert.equal(bundle.commit,pilot.commit);
  assert.equal(bundle.pull_request,pilot.number);
  assert.equal(bundle.sources.length,3);
  for (let i = 0; i < bundle.sources.length; i++) {
    assert.equal(bundle.sources[i].version,pilot.commit);
    assert.equal(bundle.sources[i].url,bundle.pins[i].url);
    assert.equal(await sha(bundle.sources[i].content),bundle.pins[i].sha256);
  }

  const sourceMigration = execFileSync('git', ['show',
    'a51d4d0136b9dd147fbde2b36f1ddb7256cf3d8e:sdk-broker-p0-preparation/runtime/drizzle/0002_source_import.sql'], { encoding:'utf8' });
  assert.equal(await sha(sourceMigration),'0d7767f77742b17b5c492a53e3b60a778eceb124abb101eb299420fc4b25fe15');
  const migrations = ['0000_p2_native.sql','0001_controlled_memory.sql','0003_check_receipts.sql']
    .map(name => readFileSync(new URL('drizzle/'+name,runtime),'utf8')).concat(sourceMigration);
  const instance = new Miniflare({ modules:true, scriptPath:fileURLToPath(new URL('worker/index.js',runtime)),
    compatibilityDate:'2026-07-30', d1Databases:{ DB:'sefirot-bridge-local' }, cf:false });
  try {
    const db = await instance.getD1Database('DB');
    await db.batch(migrations.flatMap(sql=>sql.split('--> statement-breakpoint').filter(s=>s.trim())).map(sql=>db.prepare(sql)));
    const seedId = await seed(db,project,projectName,bundle.commit);
    const otherId = await seed(db,control,'GPT MAX · isolation control','a'.repeat(40));
    const policy = { [project]:bundle.sources.map(s=>s.url), [control]:['https://example.test/control'] };
    const env = { DB:db, GPT_MAX_OWNER_EMAIL:identity['oai-authenticated-user-email'],
      GPT_MAX_ALLOWED_PROJECTS:[project,control].join(','), GPT_MAX_WRITE_PROJECTS:[project,control].join(','),
      GPT_MAX_WRITE_ENABLED:'true', GPT_MAX_APPROVAL_FLOW_VERIFIED:'true', GPT_MAX_SOURCE_WRITE_ENABLED:'true',
      GPT_MAX_SOURCE_ALLOWLIST:JSON.stringify(policy),
      GPT_MAX_DATASET_REGISTRY:JSON.stringify({ [seedId]:'real_snapshot',[otherId]:'real_snapshot' }) };
    const request = (url, options={}, settings=env) => worker.fetch(new Request(new URL(url,origin),{
      ...options,headers:{...identity,...options.headers},
    }),settings);
    const call = async (name,args,settings=env) => {
      const response = await request('/mcp',{method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify({jsonrpc:'2.0',id:name,method:'tools/call',params:{name,arguments:args}})},settings);
      const payload = await response.json();
      const result = payload.result;
      assert.ok(result,name + ' · ' + response.status + ' · ' + (payload.error ?? 'invalid result'));
      return result.structuredContent;
    };
    let sequence = 0;
    const key = () => 'bridge_local_test_'+String(++sequence);
    const prepare = (tool, fields, project_id=project) => call(tool,{
      phase:'prepare',project_id,idempotency_key:key(),...fields,
    });
    async function ownerClick(proposal, verifyReceipt = false) {
      assert.equal(proposal.approval_required,true,JSON.stringify(proposal));
      const view = await request(proposal.approval_url);
      const html = await view.text();
      assert.equal(view.status,200,html.slice(0,150));
      const fields = Object.fromEntries([...html.matchAll(/<input[^>]+name="([^"]+)" value="([^"]*)"/g)]
        .map(([,field,value])=>[field,value]));
      const r = await request(new URL(proposal.approval_url).pathname,{method:'POST',
        headers:{origin,'sec-fetch-site':'same-origin','sec-fetch-mode':'navigate','sec-fetch-dest':'document',
          'content-type':'application/x-www-form-urlencoded',cookie:view.headers.get('set-cookie').split(';')[0]},
        body:new URLSearchParams({...fields,acknowledge:'yes',decision:'approve_and_save'})});
      assert.equal(r.status,303,(await r.text()).slice(0,420));
      if (verifyReceipt) assert.equal((await request(r.headers.get('location'))).status,200);
    }
    const context = (revision, project_id=project) => call('project_context',{project_id,revision});
    const cert = (tool,revision,extra={}) => call(tool,{ project_id:project,revision,...extra });
    const sourceRead = (record,project_revision,project_id=project) => call('source_read',{
      project_id,project_revision,source_id:record.source_id,source_revision:record.source_revision,
    });

    const plan = proposal(bundle,await call('project_status',{project_id:project}));
    assert.deepEqual(plan.allowlist_entry,{[project]:policy[project]});
    const importFields = {base_revision:plan.source_import.base_revision,sources:plan.source_import.sources};
    const denied = await call('source_import',{phase:'prepare',project_id:project,idempotency_key:key(),...importFields},
      {...env,GPT_MAX_SOURCE_ALLOWLIST:JSON.stringify({[project]:[]})});
    assert.equal(denied.error,'source_not_allowlisted');
    assert.equal((await prepare('source_import',importFields,control)).error,'source_not_allowlisted');
    for (const url of [bundle.sources[0].url.replace('/VolodimerT/Sefirot/', '/VolodimerT/other/'),
      bundle.sources[0].url.replace(pilot.commit,'main'),bundle.sources[0].url+'?token=dummy']) {
      const denied = await prepare('source_import',{base_revision:0,sources:[{...bundle.sources[0],url}]});
      assert.match(denied.error,/^(source_not_allowlisted|credential_in_url)$/);
    }
    const pending = await prepare('source_import',importFields);
    assert.equal(pending.imported,false);
    assert.equal((await cert('research_review',0)).sources.length,0);
    const noApproval = await call('source_import',{phase:'commit',project_id:project,idempotency_key:key(),proposal_id:pending.proposal_id});
    assert.equal(noApproval.error,'source_approval_stale_reused_or_audit_failure');
    await ownerClick(pending,true);

    const replay = await prepare('source_import',{base_revision:1,sources:plan.source_import.sources});
    assert.equal(replay.phase,'unchanged');
    const review = await cert('research_review',1,{query:'holdout completed'});
    assert.equal(review.sources.length,3);
    assert.equal(review.external_live_fetch,false);
    assert.deepEqual(review.sources.map(s=>s.content_sha256).sort(),bundle.pins.map(s=>s.sha256).sort());
    const ci = review.sources.find(s=>s.url.endsWith('/checks'));
    assert.equal((await sourceRead(ci,0)).error,'source_revision_denied');
    assert.equal((await sourceRead(ci,0,control)).error,'source_revision_denied');
    const read = await sourceRead(ci,1);
    assert.ok(read.source.content.includes('tests completed with 9 successful jobs.'));

    const summary = await prepare('memory_save',{base_revision:1,title:'Project summary · SEFIROT',
      body:'tests completed with 9 successful jobs.\nshared-provider-budget completed with 1 successful jobs.\nstate.pr.review: engineering\nIndependent holdout remains an outstanding engineering gate.',
      source_ids:review.sources.map(s=>s.source_id)});
    await ownerClick(summary);
    const ctx = await context(2);
    assert.equal(ctx.sources.length,3);
    const critic = await cert('critic_max',2);
    assert.equal(critic.independent_model_review,false);
    assert.equal(critic.model_calls,0);
    assert.ok(critic.counts.VERIFIED>=2);
    assert.ok(critic.counts.UNVERIFIED>=1);
    assert.equal((await cert('critic_max',2)).report_hash,critic.report_hash);

    // A controlled competing note measures the exact rule, separate from observations about PR #90.
    const conflict = await prepare('memory_save',{base_revision:2,title:'Local regression · competing state',
      body:'state.pr.review: released',source_ids:[ci.source_id]});
    await ownerClick(conflict);
    const later = await cert('critic_max',3,{from_revision:2});
    assert.ok(later.state_review.conflicts.some(item=>item.key==='pr.review'));
    assert.ok(later.state_review.stale_assertions.some(item=>item.key==='pr.review'));

    // Refresh the stable checks URL with the same CI bytes and a short historical validity fixture.
    const refreshed = await prepare('source_import',{base_revision:3,sources:[
      {...bundle.sources.find(s=>s.url===ci.url),captured_at:stamp,valid_until:'2026-11-26T00:00:01Z'},
    ]});
    await ownerClick(refreshed);
    const history = await sourceRead(ci,4);
    assert.equal(history.source.sha256,read.source.sha256);
    assert.equal(history.content_hash,read.content_hash);
    const refreshedReview = await cert('research_review',4);
    const newest = refreshedReview.sources.find(s=>s.source_id===ci.source_id);
    assert.equal(newest.source_revision,2);
    assert.equal((await sourceRead(newest,3)).error,'source_revision_denied');
    assert.ok(refreshedReview.state_review.expired_sources.some(s=>s.source_id===ci.source_id));

    let revision = 4;
    const task = await prepare('agent_task',{base_revision:revision,operation:'create',
      title:'SEFIROT PR #90. Find the original C2 calendar, receipt archive, checkpointed SQLite and W1. Run the existing offline qualifier and report missing inputs.'});
    assert.equal((await cert('agent_tasks',revision)).tasks.length,0);
    await ownerClick(task);
    const task_id = task.record_id;
    ++revision;
    assert.equal((await cert('agent_handoff',revision,{task_id})).error,'task_not_ready_for_handoff');
    for (const operation of ['approve','assign']) {
      await ownerClick(await prepare('agent_task',{base_revision:revision,operation,task_id,
        ...(operation==='assign'?{assignee:'codex'}:{})}));
      ++revision;
    }
    const handoff = await cert('agent_handoff',revision,{task_id});
    assert.match(handoff.handoff_hash,/^[a-f0-9]{64}$/);
    assert.equal((await cert('agent_handoff',revision,{task_id})).handoff_hash,handoff.handoff_hash);
    assert.equal(handoff.permissions.external_dispatch,false);
    const candidate = review.sources.find(s=>s.title==='ULTIMATE_CANDIDATE.md');
    const pinned = await sourceRead(candidate,revision);
    const quote = 'Нужны оригинальные календарь и архив квитанций, checkpointed SQLite и W1.';
    const packet = evidenceHandoff(handoff,pinned,quote);
    assert.equal(packet.evidence.length,1);
    assert.equal(evidenceHandoff(handoff,pinned,quote).packet_sha256,packet.packet_sha256);
    assert.throws(()=>evidenceHandoff(handoff,{...pinned,project_id:control},quote),/scope_or_integrity/);
    assert.throws(()=>evidenceHandoff(handoff,pinned,'A missing quote.'),/quote_not_in_source/);
    assert.throws(()=>evidenceHandoff({...handoff,instruction:'Altered task'},pinned,quote),/handoff_hash_mismatch/);
    assert.equal((await context(0,control)).sources.length,0);
    console.log(JSON.stringify({
      mode:'local_d1_simulated_owner', revision, sources:review.sources.length,
      verified_quotes:critic.counts.VERIFIED, unverified_claims:critic.counts.UNVERIFIED,
      deterministic_critic:true, controlled_state_conflicts:later.state_review.conflict_count,
      expired_version: newest.source_revision, revision_history:true, handoff_reproduced:true,
      native_handoff_source_evidence_count:handoff.source_evidence.length,
      verified_handoff_attachment_count:packet.evidence.length,
      approved_tasks:(await cert('agent_tasks',revision)).tasks.length, separated_projects:true, model_calls:0,
    }));
  } finally { await instance.dispose(); }
});
