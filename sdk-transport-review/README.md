# P1.2 — reviewed job evidence preparation, NOT_RUN

Core remains `96f89d992dcb0f65f69758a08d7e94030b06030f`. Its twelve source pins and six packaged runtime files were checked against PR7 head `feb3ca8a7b44f14ce9fb0013cecdaa3d7dac35c0`. No SDK code, SDK runner, source integrity algorithm or Broker profile is modified here. The 27/440 historical Core tests are not rerun or relabeled.

## New engineering result

The existing format verifier cannot correlate a result with a fetched GitHub run, job, exact registered commit/tree, decoded job log and reviewed source snapshot. `verify-job.mjs` adds that offline correlation without importing transport implementation validators, launching anything, importing Python/SDK or changing a task. It uses the existing separate format-verification algorithm, pinned runtime hashes and a separately supplied trusted registration review.

`emit-evidence.mjs` emits one bounded, canonical, base64 log record containing only synthetic smoke bytes, runtime hashes and GitHub run identity. It does not sign the record, prove billing or create a Broker receipt. The new `workflow.candidate.json` extends the previous dormant template with this emitter. It remains OUTSIDE `.github/workflows`, and replaces the earlier template only for a future reviewed registration. It is NOT registered or dispatched. The old package is preserved byte-for-byte.

Tests use explicitly fabricated JSON records in memory, including fabricated run/job IDs. They never execute or fabricate an SDK package, and are not GitHub/SDK execution evidence. Run only `node --test sdk-transport-review/verify-job.test.mjs` for these local verifier tests.

## Minimal future execution and acceptance scenario

1. Obtain exact owner permission for reviewed Lab-only package merge/registration and ONE fourth standard Linux job, maximum ten minutes. Confirm fresh included quota >=10 minutes and paid overages BLOCKED. UNKNOWN means STOP. Do not infer approval from previous continuation requests. Do not rerun the three historical workflows.
2. Immediately before registration/dispatch, fetch PR7 plus this review PR heads and compare the reviewed source. Registration is only copying this exact template to `.github/workflows/sdk-transport.yml` in Lab. No other source/configuration change. Read the actual resulting main commit AND tree; verify its source bytes and both execution inputs default false. Main SHA cannot be known in advance.
3. Confirm zero prior runs of the new workflow and exactly three existing successful Lab runs: 40419365384, 40457743047, 40460257583. Dispatch exactly once, on main with `lab_commit` equal to the freshly reviewed registered SHA, both explicit flags true only after authorization/quota. No retry after failure, timeout or ambiguous response. No provider keys, real grants, private data, cache/artifact exports, servers or paid resources.
4. The one job checks source/lock hashes, installs the existing hash-locked wheels and runs only the NEW standalone protected SDK transport: Agent/Runner, SDK0.24.0 at source0dc4cf15, two ScriptedModel calls, one fixed hash tool, provider calls0. The final line is the unique `GPTMAX_SDK_TRANSPORT_EVIDENCE_V1` record. SDK smoke remains NOT_RUN until actual evidence is fetched. No Broker/Core acceptance is attempted in this job.
5. Independently FETCH (do not copy from the smoke output) `/actions/runs/{run_id}`, `/actions/runs/{run_id}/jobs`, `/git/commits/{registered_commit}`, fresh `/actions/runs?per_page=100`, and the exact job's decoded log. Fetch the six runtime files and the registered workflow/emitter/verifier from that same commit. Preserve the returned run/job IDs. SHA256 the UTF8 bytes of the fetched decoded log; this is not a hash of the original ZIP or an independently signed host attestation.
6. Build the input bundle below. Supply a SECOND trusted review JSON from the independently reviewed main commit/tree and workflow/emitter/verifier hashes. Never derive these trust pins from the log or smoke response. Run `node sdk-transport-review/verify-job.mjs fetched-readback.json trusted-review.json`. Archive actual run/job URLs, commit/tree, decoded log SHA, source SHA, smoke SHA and evidence SHA only after PASS. Preserve result provenance and exact hash scopes.
7. Successful `PASS_REVIEWED_JOB_TRANSPORT_BINDINGS` correlates operator-fetched GitHub readbacks with reported SDK execution. It does not authenticate arbitrary supplied JSON, attest a privileged host, establish owner permission, verify billing or accept a Broker result. `SDK_execution_attested=false`, `broker_acceptance=false`, `broker_receipt_sha256=null`, `production_task_transition=false` remain explicit. An actual SDK Broker receipt is incompatible with this stage and is rejected. Only after a real smoke PASS prepare the separately reviewed SDK Broker provenance activation proposal.

## Offline verifier input

`trusted-review.json` must have exactly: `registered_commit`, `registered_tree` (40 lowercase hex), `workflow_sha256`, `emitter_sha256`, `verifier_sha256` (64 lowercase hex). These are future actual reviewed pins, not placeholders to execute.

`fetched-readback.json`:

- `format`: `gptmax.sdk-transport-job-readback.v1`.
- `run`: actual GitHub run object, with repository/private, actor/triggering_actor, SHA/ref/path, run/attempt numbers, status/conclusion.
- `jobs`: actual jobs response with total_count1 and the one successful ubuntu-24.04 sdk-transport job, actual IDs, timestamps, steps.
- `commit`: GitHub Git commit object (`sha`, `tree.sha`).
- `prior_runs`: fresh repository runs response with exactly four runs, including the actual current run and only the three historical successes.
- `files`: `commit` plus `runtime` object mapping all six SOURCE_PINS names to exact fetched UTF8 file text; `workflow`, `emitter`, `verifier` are exact fetched source text at that commit.
- `log`: actual `job_id`, `encoding=base64_utf8_decoded_job_log`, `sha256` of fetched decoded UTF8 job log bytes, `base64` encoding those bytes.
- `broker_receipt`: null. Never attach or relabel a historical fixture receipt as SDK evidence.

Input fields are readbacks, not a self-authenticating certificate. A local hostile operator could fabricate all JSON; network retrieval and trusted exact source review remain part of the verification procedure. The module has no online client, credentials, billing check, dispatch or external writes.

## Remaining separate boundaries

Current Broker accepts only fixed Node/Python fixture profiles, with `requested_engine_executed=false`. `asBrokerFixtureTool()` rejects `pinned_sdk_scripted`; Core/Broker v1 cannot accept a real SDK result by relabeling. Replay/cancel/timeout/stale-grant protection is covered by historical fixture tests, not yet by a real SDK Broker lifecycle. Full Core -> Broker -> SDK -> signed receipt remains UNVERIFIED. OS sandbox, privileged host resistance, production PKI/rotation, all-store rollback recovery, cross-process SDK recovery, live LLM, real user tasks, independent AI Critic, Work/Codex direct dispatch and autonomous multiagent operation are also UNVERIFIED. Production Site31/stable1.0/r14 remains unchanged.
