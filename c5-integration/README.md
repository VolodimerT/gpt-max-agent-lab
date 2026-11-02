# C5 — Working synthetic LAB Agent

Continues exact PR22 fb34fc92a74bc5cdd31a87845664cb1d062f4b62. One existing canonical Planner/Runtime/Verifier is retained. LabExecutor is a process/HTTP projection adapter, not another runtime or planner. No Core rewrite, merge, Langfuse inclusion or production change.

## Complete local/phone demonstration

Python3.12+ on POSIX/Linux (fcntl locks), Node18+; no API key, paid service or dependency installation for basic LAB.

```sh
python3 -B android-control-a3/server.py --database /tmp/gptmax-c5.sqlite --port 8765 --synthetic-executor
```

Open http://127.0.0.1:8765/agent (or /max). Enter repository-review goal, build and inspect initial canonical plan, inspect LAB permission ceiling, explicitly confirm LAB mission, then Run. Real fixture function calls expand the DAG, update budgets/step status, write evidence and a verified lab report. Status auto-refreshes while running; stage details expose bounded observations and source receipts. Final VERIFIED means lab execution/report integrity, not real GitHub truth. Data/transport profile remains contract_fixture and report is SYNTHETIC_LAB_ONLY.

Run a second mission, wait for nonzero calls and cancel. Canonical cancellation fences the task; it can also cancel stopped/source-drifted tasks. Cancelling cannot undo an already completed effect. Refresh/reopen reloads mission ID from localStorage and actual state/report from canonical storage. SQLite/run/anchors are retained beside chosen database path; preserve all of them together, with anchors independently protected. Workspace temporary storage is not hosted permanent storage. Stop the host and take a consistent backup; do not copy only a WAL database main file or discard its WAL/SHM to repair a mismatch.

Without --synthetic-executor, existing Run stays BLOCKED / NOT_CONNECTED / SECURITY_HOLD. Request JSON cannot enable LAB or real execution. Profiles bind at mission creation: enabling LAB cannot promote a default-off mission. A read/cancel-only monitor remains available when dispatch is disabled; create a fresh mission for the new profile. Flag only instantiates fixed ContractTransport; no arbitrary host/provider/credentials are accepted. Loopback synthetic session minting is not production authentication and MUST NOT be exposed publicly.

Phone: on an already authorized workstation/USB debugging setup, operator may `adb reverse tcp:8765 tcp:8765`, then open the same loopback URL in Android Chrome. This is not a published ChatGPT Android plugin; remote Codex loopback is not directly reachable from your phone. Physical Android NOT_TESTED; real Chromium390x844 acceptance passed. Do not bind this lab to public interfaces/tunnels.

## Durable process / recovery contract

Controller stores mission ID, source/plan/actor/project/revision/nonce/expiry/idempotency in SQLite. LAB plan uses Runtime.create directly; hash binds the actual initial Runtime plan/authority. Cancel reports CANCELLING until canonical acknowledgement, preserves INDETERMINATE for uncertain effects and records revoked approval/QUARANTINED when canonical stopping cannot be confirmed. Scope ceiling/budgets are fixed host-side; actual tool checks remain canonical. Worker runs Runtime.run with only fixed fixture tools, never Broker or real HTTP. Same-key Run replays acknowledge the original request, never launch another execution; refresh gives current state. UI requests have a5-second header/body timeout; failed mutations retain a bounded in-memory retry key. A committed/lost plan acknowledgement retries to the same mission ID. Checkbox confirmation resets on actual binding changes, not every status poll.

Progress comes from atomic bounded journal-boundary projections, marked UNVERIFIED while writer lock is held. Terminal report is shown only after acquiring canonical lock, Store.check and canonical Verifier. Thus Control avoids reading a live multi-file snapshot while a writer updates it. This is not a claim to fixing the original W5 lost-tail incident.

If writer disappears, RUNNING becomes RECOVERY_REQUIRED; a worker missing before first runtime step is also detected. Explicitly reconfirm the LAB mission and Run to resume the same Runtime identity. No automatic crash replay. Source-drifted approvals cannot be renewed to silently migrate old authority; cancel/reconcile the old task before a separately approved new task. Never use a new identity to repeat an unresolved effect. Canonical reads/checkpoints recover; uncertain writes remain INDETERMINATE and require existing explicit receipt reconciliation, not a new execution identity. Completed operations are not reexecuted. Anchor/checkpoint mismatch becomes QUARANTINED/BLOCKED; no trusted anchor repair/reset or automatic retry. Preserve artifacts for forensic review.

## Real host GET transport — separate from agent dispatch

Implemented a1/github_http.py supplies fixed api.github.com HTTPS GET only, TLS verification, redirect refusal,5s timeout,64KiB raw response cap, fixed repository/endpoint/query allowlists, encoded traversal refusal and shared thread-locked request budget (max60 per transport instance). TrustedGitHub provides bounded pages, response type/source/HEAD/blob/receipt checks and secret scanning before persistence. Live adapter is NOT passed to LabExecutor. Across restart the existing durable30-call canonical ceiling still bounds total attempts; protected Core must provide a durable HTTP quota before real agent activation.

Host alone may construct GitHubGET(credential=...) from an approved secret provider; no discovery from model input/files/environment or credential export is implemented. No new key was created and no credential was supplied by this code during engineering proof. Session infrastructure may have its own configured access; no claim that access was unauthenticated at every network layer.

Initial repository URL included a trailing slash and returned404. Normalizing official metadata endpoint returned200; the original404 was NOT proof of missing authorization. A second confirmed blocker was benign API avatar URLs with queries causing whole-response unsafe_output. Raw metadata now gets bounded known-credential scanning before a minimizing projection; projected/persisted fields still pass normal admission. A secret in a dropped field remains denied. Tests retain wrapped/encoded-secret defenses. Raw bodies/actor metadata are not exported in live proof. API receipt URIs are bound to exact operation/input paths; live Tool Registry provenance uses the validated receipt URI rather than an operation-name pseudo-path.

Real standalone adapter proof: repository metadata and exact-head PR22 read passed; source URI/time/hash/receipt only are in evidence/live-adapter-final.json. PR22 pin was fb34... at retrieval, before C5 publication; this is historical receipt time, not a claim that the published branch still has that HEAD. TRANSPORT_CONNECTED=true. AGENT_LIVE_CONNECTED=false. PROTECTED_EXECUTION_READY=false. No Work connector result is presented as agent execution.

Large real responses/pages still fail closed at caps; bulk live project analysis and all nine live endpoints are not claimed. All nine typed operations retain contract tests; actual network proof covers metadata and pinned PR only. No fallback to fixtures when a real port fails.

## Actual regression / evidence

122 Engine tests pass normally and same122 optimized;16 real pinned official SDK ScriptedModel tests;34 Control/LAB tests pass normally and same34 optimized;172 distinct Python tests, zero skips. Original153 Python tests retained. All15 validator command outcomes meet expectations. No paid LLM/provider call. Existing source/HEAD/rate/pagination/secret/injection/budget/tamper/unknown-write regressions remain enabled.

C5 tests cover complete Controller→Runtime→Verifier report after Controller reopen, duplicate Run, cancellation after actual tool progress, source-drifted stopped cancellation, actual process exit87/explicit reconfirmation/recovery without duplicate calls, and missing worker requiring manual approval. Additional profile-switch regressions prevent promotion, retain cancellation after dispatch disablement and avoid falsely claiming stopped/quiescent state for uncertain or quarantined tasks. Engine adds9 HTTP/path/budget/raw-metadata tests. Chromium C5 full-cycle/report refresh/cancel and existing default-off mobile11/HTTP5 checks pass. Screenshots are real captures, not image generation. Client resilience also verifies a hung request timeout, same-ID retry after lost plan acknowledgement and status recovery after a transient RECOVERY_REQUIRED view. An intermediate browser timeout occurred while canonical state was already COMPLETED/16 calls/41 events; original UI state was not captured, so this is not attributed to W5. Deterministic startup-status injection now verifies continued read-only polling, without automatically restarting a worker.

Prepared optional SDK is still official0.24.0 /0dc4cf152bff1f50bdc0e41f28808563406545b2 and unchanged hash lock/source manifest. Basic UI LAB execution is local canonical policy/runtime, not an LLM. SDK tests prove actual ScriptedModel calls, not independent owner approval or protected Broker activation.

```sh
cd agent-engine-a1
python3 -B -m unittest discover -s tests -v
python3 -O -B -m unittest discover -s tests -v
# Prepared pinned SDK only, no install/provider:
PYTHONDONTWRITEBYTECODE=1 /workspace/gpt-max-a11-sdk-env/bin/python -B validate.py --sdk-root /workspace/gpt-max-a11-sdk-source --output /tmp/gptmax-c5-sdk
cd ..
python3 -B -m unittest discover -s android-control-a3 -v
python3 -O -B -m unittest discover -s android-control-a3 -v
C5_BASE=http://127.0.0.1:8765 node c5-integration/mobile-lab.cjs
# Or automate both profiles on private ephemeral loopback ports:
node c5-integration/browser_acceptance.cjs /tmp/gptmax-c5-browser-new
```

Initial failed working-directory/import attempts and staged validation logs are retained; current authoritative validator is evidence/release/. Repeated suites are not extra distinct tests. Live proof stores no source bodies. User databases/runtime files are excluded from source package; portable fixture exports/anchors are intentionally synthetic.

## W5 targeted investigation and release gates

W5 report/archive not found among available attached/library files, not claimed used. Existing anchor probes reproduced five clean eight-demo invocations and three controlled rollback/commit-window/read-snapshot mechanisms during C5. Their source fingerprint is recorded; original W5 DB18/anchor26/23 incident remains ROOT_CAUSE_NOT_CONFIRMED. No Store/anchor verifier code changed, anchor was not rewritten for PASS. Independent release acceptance of committed-tail stability remains BLOCKED pending original artifacts or reproducible unexplained failure. UI coherent read/quarantine does not resolve WAL/filesystem loss.

Before GPT MAX1.1: accepted full Core/W2 tree and review/regression; independent owner/witness/audit/ingress/OS trust; reviewed narrow live GET capability and durable network quota; authenticated production UI/HTTPS instead of synthetic lab session; signed receipts/source/task pins and revoked/uncertain-outcome fencing; original W5 forensic acceptance; physical Android/ChatGPT integration. None is inferred from local LAB approval. SECURITY_HOLD remains; no merge/deploy/migration/Actions/real grant/key/paid API/external write performed.
