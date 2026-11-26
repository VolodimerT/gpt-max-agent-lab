import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { pilot, repository, sourceURLs } from './collect.mjs';
import { canonical, sourceInput, date } from '../sdk-broker-smoke/runtime/worker/source-rules.mjs';

export const projectName = 'SEFIROT — Engineering Bridge';
const hash = value => createHash('sha256').update(value).digest('hex');
const id = value => typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);

export function proposal(bundle, status, now = Date.now()) {
  if (!id(status?.project_id) || status.project?.id !== status.project_id || status.project.name !== projectName
      || status.state !== 'authorised_revision' || status.provenance?.dataset_kind !== 'real_snapshot'
      || !Number.isSafeInteger(status.revision) || status.revision < 0) throw Error('dedicated_sefirot_project_required');
  if (bundle.repository !== repository || bundle.pull_request !== pilot.number || !Number.isFinite(now))
    throw Error('invalid_bridge_bundle');
  const urls = sourceURLs(bundle.commit);
  if (bundle.sources.length !== urls.length || bundle.pins.length !== urls.length) throw Error('invalid_bridge_bundle');
  const captured = Date.parse(date(bundle.captured_at)), valid = Date.parse(date(bundle.valid_until));
  if (captured > now || valid <= now || valid - captured !== 86400000) throw Error('bridge_bundle_not_current');
  const allowed = new Set(urls);
  const sources = bundle.sources.map((source, index) => {
    const checked = sourceInput(source,allowed);
    const pin = bundle.pins[index];
    if (checked.url !== urls[index] || source.url !== checked.url || pin.url !== checked.url
        || source.captured_at !== bundle.captured_at || source.valid_until !== bundle.valid_until
        || source.version !== bundle.commit || hash(source.content) !== pin.sha256
        || Buffer.byteLength(source.content) !== pin.bytes) throw Error('bridge_source_pin_mismatch');
    return checked;
  });
  return {
    allowlist_entry: { [status.project_id]: urls },
    source_import: { phase:'prepare', project_id:status.project_id, base_revision:status.revision, sources,
      idempotency_key:'sefirot_bridge_'+hash(canonical([status.project_id,status.revision,sources])) },
    owner_confirmation_required: true,
  };
}

export function evidenceHandoff(handoff, read, quote) {
  if (handoff.format !== 'gptmax.handoff.v1' || handoff.permissions?.external_dispatch !== false
      || handoff.project_id !== read.project_id || handoff.project_revision !== read.project_revision
      || read.source.project_id !== read.project_id || read.source.id !== read.source_id
      || read.live !== false || hash(canonical(read.source)) !== read.content_hash
      || hash(read.source.content) !== read.source.sha256) throw Error('handoff_source_scope_or_integrity');
  const fields = ['format','project_id','project_revision','task_id','memory_id','memory_revision','task_hash',
    'executor','instruction','dependencies','source_evidence','permissions','result_contract','executed','assigned_in_external_system'];
  const original = Object.fromEntries(fields.map(key=>[key,handoff[key]]));
  if (hash(canonical(original)) !== handoff.handoff_hash) throw Error('handoff_hash_mismatch');
  if (typeof quote !== 'string' || !quote.trim() || [...quote].length > 500 || !read.source.content.includes(quote))
    throw Error('handoff_quote_not_in_source');
  const evidence = { source_id:read.source_id, source_revision:read.source_revision, record_hash:read.content_hash,
    quote, quote_sha256:hash(quote) };
  const result = { handoff, evidence:[evidence], execution_performed:false };
  return { ...result, packet_sha256:hash(canonical(result)) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [bundle,status] = process.argv.slice(2).map(file=>JSON.parse(readFileSync(file,'utf8')));
    process.stdout.write(JSON.stringify(proposal(bundle,status),null,2)+'\n');
  } catch (error) {
    console.error(error instanceof Error && /^[a-z_]+$/.test(error.message) ? error.message : 'bridge_input_failed');
    process.exitCode = 1;
  }
}
