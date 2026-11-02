# A4 Unified Agent Integration & W3 Security Fixes

Exact base PR21 de4b2682410d4f17b4c4f03e48f582e7e05b4918, already containing PR18/A2 and PR17/A1.1. No cumulative reapplication, merges, alternative engine or Langfuse integration. Production1.0.0/revision14 and protected Broker remain unchanged/default-off.

W3 markdown/evidence ZIP/fixes.patch were not found in available attached/library files. Owner-supplied W3-01/W3-02 descriptions were independently reproduced on exact baseline code. baseline-w3.log records9 tests with38 failing assertions/subtests, not38 vulnerabilities. The same probes now pass.

## Fixed

- W3-01: AWS/STS ID recognition no longer relies on word boundaries, so alphanumeric/underscore prefixes/suffixes do not hide credential-like substrings. Same bounded shared scanner, depth/node/work/payload limits and secret/invalid/limit refusal reasons retained. Synthetic wrappers, base64, URI and split strings tested. Runtime goal admission, tool outputs, durable JSON/SQLite/report/export and Control goal admission reject before credential bytes persist. Existing model/input/log/report security tests and actual SDK regressions remain enabled. This is bounded heuristic scanning, not proof against every unknown encoding.
- W3-02: compare responses require exact base_commit.sha AND head_commit.sha matching requested immutable pins. Missing/wrong HEAD is rejected before API receipt creation. Correct/wrong/missing HEAD and wrong base tested; existing PR-head changes, pages, diff caps and receipt checks retained. Contract fixture now supplies a real head_commit field, not a bypass.
- Additional reproduced A3 stale replay: cached old Run after Cancel returned an older snapshot. Replayed mutation whose mission revision advanced now409, preventing a cancelled mission from being replaced by old BLOCKED state. Baseline failure and fixed test retained.
- A3 now records current Engine fingerprint and rejects mutation after engine source drift; HEAD identifies integration base rather than the superseded A2-only candidate. LAB approval is never real owner authority.

One Planner, Runtime and Verifier remain. Android Control uses the same Planner; A2 tool/observation/report/verification path uses the same Runtime. A3 Run remains blocked, so no fabricated Android-to-executor success is claimed. Repeated source fingerprints and canonical receipt bindings unify these lab components without bypassing Core.

## Reproduce

```sh
cd agent-engine-a1
python3 -B -m unittest discover -s tests -v
python3 -O -B -m unittest discover -s tests -v
python3 -B validate_a2.py --output /tmp/gptmax-a4-scenarios
cd ..
python3 -B -m unittest discover -s android-control-a3 -v
python3 -B android-control-a3/server.py --database /tmp/gptmax-a4-ui.sqlite --port 8765
# Existing prepared Playwright/Chromium only:
A3_BASE=http://127.0.0.1:8765 node android-control-a3/browser-test.cjs
A3_BASE=http://127.0.0.1:8765/agent node android-control-a3/http-security.cjs
```

Actual SDK command: prepared Python3.12.14/Linux environment `/workspace/gpt-max-a11-sdk-env/bin/python -B validate.py --sdk-root /workspace/gpt-max-a11-sdk-source --output /workspace/gpt-max-a4-final-validation`, run from agent-engine-a1 with PYTHONDONTWRITEBYTECODE=1. Official SDK commit0dc4cf152bff1f50bdc0e41f28808563406545b2/version0.24.0, unchanged hash lock/source manifest. No provider key/inference/paid service. If unavailable elsewhere, report SDK_NOT_REPRODUCED instead of PASS.

## Actual results

113/113 normal Engine tests, same113 optimized;16/16 real SDK ScriptedModel tests;22/22 Control tests, zero skips. These are151 distinct Python tests, not264. All15 final validator commands meet expected outcomes, including negative verifier exits4. Original8 demos plus11 A2 scenarios retained/reproduced. Real Chromium390x844 mobile11 checks and HTTP5 checks pass. Physical Android NOT_TESTED. LIVE_NOT_CONNECTED. SDK_RUN only denotes isolated ScriptedModel execution, never protected Broker or LLM inference.

Current logs/traces: evidence/. Original A1.1/A2/A3 evidence/manifests elsewhere are historical baseline records and must not be relabelled as A4 validation. A4 source-manifest.json/SHA256SUMS are authoritative for the changed candidate. Proofs do not establish independent owner approval, production readiness or external live truth.

See TEST-MATRIX.md and INTEGRATION-CONTRACT.md. Next blockers: accepted full Core/W2 source and regression; independent owner/witness/audit and scope-bound authority; reviewed trusted live GET transport with credentials outside model; signed receipts/ingress/OS isolation and unknown-outcome fencing; physical Android acceptance. No new grants/keys or real write operations are issued here. PR19/20 are excluded; observability remains separate/default-off.
