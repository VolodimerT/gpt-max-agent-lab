Current C5 working LAB profile and commands: ../c5-integration/README.md. Earlier component text/evidence below is baseline history; protected execution still default-off.

Current unified candidate: ../a4-integration/README.md and its test matrix. The component description/evidence below is retained as baseline history; current counts and source authority are A4.

Current A2 implementation and commands: [A2-README.md](A2-README.md). The A1.1 description below is retained as the baseline; current A2 validation is recorded separately.

# GPT MAX A1.1 — Canonical Agent Engine

One pipeline continues PR #15: `goal → Planner DAG → Runtime → scoped tools → observations → replan → Verifier → report`. SQLite lifecycle/recovery, permissions, cancellation, source pins and budgets remain owned by that Runtime. The optional official Agents SDK dispatches each authorized step. No PR14 planner/runtime/verifier was imported. Production and the protected Broker are not connected.

## Local demonstration

Python 3.12+ / Linux, standard library only. Choose new output/run directories.

```sh
cd agent-engine-a1
python3 -B -m a1 demo --output /tmp/gptmax-a11-local
python3 -B -m unittest discover -s tests -v
python3 -B validate.py --output /tmp/gptmax-a11-local-validation
python3 -B -m a1 run --goal 'Проанализируй репозиторий VolodimerT/gpt-max-agent-lab, PR и CI' --run-dir /tmp/a11-task --anchors /tmp/a11-trust
python3 -B -m a1 checkpoint --run-dir /tmp/a11-task --anchors /tmp/a11-trust
python3 -B -m a1 verify --run-dir /tmp/a11-task --anchors /tmp/a11-trust
python3 -B -m a1 resume --run-dir /tmp/a11-task --anchors /tmp/a11-trust
```

`checkpoint` reports CHECKPOINT_VALID without accepting a result. `verify` requires a completed, evidence-consistent task for RESULT_VERIFIED. Exit codes: 0 success, 1 failed, 2 blocked, 3 waiting approval, 4 verification/contract rejection, 5 indeterminate, 6 cancelled. The bilingual deterministic planner supports bounded repository/PR/commit/CI review of this Lab. Unsupported/mutating goals block. No unrestricted planner or real LLM inference is implemented.

## Actual Agents SDK reproduction

Delivered evidence contains real Runner.run, function_tool and ScriptedModel invocations. SDK source: OpenAI openai-agents-python **0dc4cf152bff1f50bdc0e41f28808563406545b2**, version 0.24.0. The strict optional profile requires **Python 3.12.14 / Linux**, exact hashed dependencies and source manifest. Installation downloads public free packages; no API key, provider or account setup.

```sh
python3.12 -m venv /tmp/gptmax-a11-env
/tmp/gptmax-a11-env/bin/python -m pip install --require-hashes -r requirements.lock
git clone --no-checkout https://github.com/openai/openai-agents-python.git /tmp/gptmax-a11-sdk
git -C /tmp/gptmax-a11-sdk checkout --detach 0dc4cf152bff1f50bdc0e41f28808563406545b2
PYTHONDONTWRITEBYTECODE=1 /tmp/gptmax-a11-env/bin/python -B -m a1 demo --sdk-root /tmp/gptmax-a11-sdk --output /tmp/gptmax-a11-sdk-demo
PYTHONDONTWRITEBYTECODE=1 /tmp/gptmax-a11-env/bin/python -B validate.py --sdk-root /tmp/gptmax-a11-sdk --output /tmp/gptmax-a11-sdk-validation
```

Do not generate bytecode in the pinned SDK tree. The loader verifies source closure, file bytes/origins, version, dependency versions and lock. A mismatch denies execution. SDK tests require A1_SDK_ROOT; absence produces SDK_NOT_RUN/error, never fake PASS/skip. The validator sets it from --sdk-root. Run SDK tests and demos sequentially because the source-tamper tests temporarily modify and restore SDK source.

Model requests contain the bound goal, intent, authorized operation/input hash and actual prior observation projections. The function can dispatch only the exact authorized operation/input/identity; host permissions/revocation/budgets remain authoritative. Successful steps have two real scripted requests and one function call: analyst evidence has 9 Runner runs / 18 model requests / 9 tool invocations. SDK inputs consume the existing context budget. Zero provider calls and paid cost. Environment-only `sdk-status` still reports SDK_NOT_RUN until a task executes; per-task sdk.runs and verification.sdk_status supply actual execution evidence.

## Eight executed scenarios

Current evidence: **evidence/a11/release/**. PR15 evidence elsewhere in evidence/ is historical, including its then-correct SDK_NOT_RUN. Failed development logs are retained separately. Details/counts: VALIDATION.md.

1. Nine-step successful scoped SDK review and sourced report.
2. CI error changes the same Planner to plan v2 / commit statuses; Actions gaps stay explicit.
3. Actual child exit 87 after eight calls; new process completes nine calls, one report invocation.
4. Unregistered github.merge blocked before any invocation.
5. Output/checkpoint/source/transcript-rehash tampering rejected.
6. Synthetic credential observation rejected without persistence/export.
7. Offline synthetic live-shaped transport plus fixture inputs reports MIXED/incomplete/live_truth UNVERIFIED. No live request or SDK execution attributed to this case.
8. Cancellation, revocation after an observation and completed-task replay refusal; no owner confirmations.

```sh
python3 -B -m a1 verify-export --output evidence/a11/release/demos/1-project-analyst --anchors evidence/a11/release/demos/anchors/1-project-analyst
sha256sum --check SHA256SUMS
```

Exports contain bounded JSON checkpoints, journals, receipts and reports; the same verifier reconstructs a temporary SQLite store. No runtime database or user memory is distributed. Bundled synthetic anchors reproduce the test; they are not independent owner signatures. Retain the reviewed source commit, immutable initial intent seal and advancing checkpoint anchor separately in actual use.

## Authority and recovery

Each task seals goal/policy/initial plan/source pins/engine source/SDK profile/random intent nonce outside run storage before dispatch. Events, receipts, plan versions and checkpoints bind that intent. Current host grants cannot expand frozen authority. Every result carries source profile, URI, revision/hash, observation timestamp and completeness. Real ports never silently fall back to fixtures. RESULT_VERIFIED means complete scoped lab execution/report integrity, not live GitHub truth or Core owner acceptance.

Defaults: 30 calls, 120 active tool seconds, 64 KiB cumulative context, zero provider cost. SQLite transactions/FULL sync, executor lock and source-bound identities preserve recovery. Interrupted reads can resume; unknown side effects remain INDETERMINATE, never automatically retried. Anchor/database crash-window mismatch fails closed.

```sh
python3 -B -m a1 resume --run-dir /tmp/a11-task --anchors /tmp/a11-trust --call-id EXACT_INFLIGHT_ID --decision accept_local_receipt
```

That explicit local operator decision accepts only an existing matching report/task receipt and never repeats the write. It is not independent owner approval. Host revocation pauses at WAITING_APPROVAL; restoration is a separate host action, never an agent-generated replacement grant. Cancellation cannot undo completed effects.

Known credential formats and bounded encoded/split forms are rejected at admission/persistence/model/export boundaries; errors use fixed codes. Unknown secret patterns remain a heuristic limitation. Audit-hook network denial is defense in depth for trusted Python code, not an OS sandbox. Privileged replacement of verifier/all trust roots or joint rollback is outside the anchor guarantee. No DDL-admin or external exactly-once protection is promised.

Live GitHub/Core are NOT_CONNECTED; Broker SECURITY_HOLD remains. Connector lookups during engineering are not agent-run GitHub calls. CORE-INTEGRATION.md defines the next P0.7 boundary; HANDOFF.md starts the next review. Independent QA markdown was unavailable: supplied QA-01–QA-05 findings were used. Independent security acceptance remains outstanding.
