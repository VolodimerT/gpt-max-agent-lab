import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const repository = 'VolodimerT/Sefirot';
export const pilot = { number: 90, commit: '26d2ba4d18a9ef8da417060c7019365a60670226' };
const github = 'https://github.com/' + repository;
const paths = ['docs/consolidation/ULTIMATE_PR_INVENTORY.md', 'docs/consolidation/ULTIMATE_CANDIDATE.md'];
const api = endpoint => JSON.parse(execFileSync('gh', ['api', 'repos/' + repository + '/' + endpoint],
  { maxBuffer: 2 * 1024 * 1024, timeout: 15000 }));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const fullSHA = /^[0-9a-f]{40}$/;
export function sourceURLs(commit) {
  if (!fullSHA.test(commit)) throw Error('invalid_bridge_pin');
  return [...paths.map(path => github + '/blob/' + commit + '/' + path), github + '/pull/' + pilot.number + '/checks'];
}
const number = value => Number.isSafeInteger(value) && value > 0;

function exactDocument(path, commit, request) {
  const response = request('contents/' + path + '?ref=' + commit);
  if (response.path !== path || response.type !== 'file' || response.encoding !== 'base64' || response.size > 65536)
    throw Error('invalid_github_document');
  const bytes = Buffer.from(response.content, 'base64');
  const blob = createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
  if (bytes.length !== response.size || blob !== response.sha) throw Error('github_blob_mismatch');
  const content = new TextDecoder('utf8', { fatal: true, ignoreBOM: true }).decode(bytes);
  return { title: path.split('/').at(-1), url: github + '/blob/' + commit + '/' + path, content, blob };
}

function ciMatrix(pr, commit, request) {
  const endpoint = 'actions/runs?head_sha=' + commit + '&event=pull_request&per_page=100';
  const { total_count, workflow_runs } = request(endpoint);
  if (total_count !== workflow_runs.length) throw Error('ci_runs_truncated');
  const runs = workflow_runs.filter(run => ['tests', 'shared-provider-budget'].includes(run.name)
    && run.pull_requests.some(ref => ref.number === pr.number && ref.head.sha === commit && ref.base.sha === pr.base.sha));
  for (const name of ['tests', 'shared-provider-budget'])
    if (runs.filter(run => run.name === name).length !== 1) throw Error('ci_run_missing_or_ambiguous');
  const lines = ['# GitHub Actions · PR #' + pr.number, '', 'state.pr.head: ' + commit, ''];
  const checkTree = request('git/commits/' + pr.merge_commit_sha).tree.sha;
  if (!fullSHA.test(checkTree) || checkTree !== request('git/commits/' + commit).tree.sha) throw Error('ci_merge_tree_differs');
  lines.push('PR test merge tree matches the pinned head tree.', '');
  for (const run of runs.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!number(run.id) || !number(run.run_attempt) || run.head_sha !== commit || run.event !== 'pull_request'
        || run.status !== 'completed' || run.conclusion !== 'success') throw Error('ci_run_not_confirmed');
    const results = request('actions/runs/' + run.id + '/attempts/' + run.run_attempt + '/jobs?per_page=100');
    if (!results.jobs.length || results.total_count !== results.jobs.length) throw Error('ci_jobs_missing_or_truncated');
    lines.push('## ' + run.name + ' — ' + run.conclusion, '', github + '/actions/runs/' + run.id, '',
      '| Job | Conclusion |', '|---|---|');
    for (const job of results.jobs.sort((a,b) => a.name.localeCompare(b.name))) {
      if (job.status !== 'completed' || job.conclusion !== 'success') throw Error('ci_job_not_confirmed');
      lines.push('| ' + job.name.replaceAll('|','\\|').replace(/[\r\n]/g,' ') + ' | ' + job.conclusion + ' |');
    }
    lines.push('', run.name + ' completed with ' + results.jobs.length + ' successful jobs.', '');
  }
  return { title: 'PR #' + pr.number + ' · CI matrix', url: github + '/pull/' + pr.number + '/checks', content: lines.join('\n') };
}

export function collect({number: prNumber, commit} = pilot, request = api, clock = Date.now) {
  if (prNumber !== pilot.number || !fullSHA.test(commit)) throw Error('invalid_bridge_pin');
  function readPR() {
    const pr = request('pulls/' + prNumber);
    if (pr.number !== prNumber || pr.head?.repo?.full_name !== repository || pr.head.sha !== commit)
      throw Error('stale_or_foreign_pr_head');
    if (!fullSHA.test(pr.merge_commit_sha) || !fullSHA.test(pr.base?.sha)) throw Error('ci_merge_commit_unavailable');
    return pr;
  }
  const pr = readPR();
  const docs = paths.map(path => exactDocument(path, commit, request));
  docs.push(ciMatrix(pr, commit, request));
  if (readPR().merge_commit_sha !== pr.merge_commit_sha) throw Error('ci_merge_commit_changed_during_capture');
  const time = clock();
  const captured_at = new Date(time).toISOString();
  const valid_until = new Date(time + 24 * 60 * 60 * 1000).toISOString();
  const sources = docs.map(({ title, url, content }) => ({ title, url, content, captured_at, version: commit, valid_until }));
  return {repository, pull_request:prNumber, commit, captured_at, valid_until, sources,
    pins: docs.map(({url, content, blob}) => ({url, sha256:hash(content), bytes:Buffer.byteLength(content), ...(blob ? {git_blob:blob} : {})}))};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.stdout.write(JSON.stringify(collect({number: pilot.number, commit: process.argv[2] ?? pilot.commit}), null, 2) + '\n'); }
  catch (error) {
    console.error(error instanceof Error && /^[a-z_]+$/.test(error.message) ? error.message : 'github_read_failed');
    process.exitCode = 1;
  }
}
