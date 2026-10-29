# Executed A1.1 validation — 2026-10-29

Tested implementation: **0a26adb01dfe6646d400aa069d8a3db42f1dd821**. Base PR15: **c4040a9a254c46f8f782ed33182a05ee0040de85**. Only agent-engine-a1/ changes. Both original test files are byte-identical: all **57** tests retained, none disabled/skipped.

Final: **80/80** standard tests; the **same 80/80** under Python -O; **16/16** separate actual SDK integration tests, zero skips. This is 96 distinct tests, not 176. Eight CLI scenarios are demonstrations. All **15 validator commands** met expected exit codes. Exact argv/exit/log hashes: evidence/a11/release/commands.json. All final log_redacted flags are false.

```sh
PYTHONDONTWRITEBYTECODE=1 /workspace/gpt-max-a11-sdk-env/bin/python -B validate.py --sdk-root /workspace/gpt-max-a11-sdk-source --output /workspace/gpt-max-a11-artifacts-2026-10-29/release-validation
```

README gives portable setup/new paths. Evidence retains actual engineering paths, not a claimed installed user environment.

| Scenario | Observed result |
|---|---|
| Analyst | COMPLETED; 9 tools/Runner runs; 18 actual ScriptedModel requests; scoped RESULT_VERIFIED |
| Adaptive | COMPLETED; 10 attempts; source error retained, plan v2; Actions gap explicit |
| Crash recovery | Child exit 87 after 8 calls; new process exit 0; 9 total calls, exactly one report |
| Denial | BLOCKED; github.merge unregistered; zero calls; verifier exit4 expected |
| Integrity | Clean accepted; output/checkpoint/source/transcript-rehash changes rejected |
| Secret | BLOCKED unsafe_output; synthetic secret absent from persisted/exported observation |
| Mixed | MIXED/incomplete/live_truth UNVERIFIED; offline live-shaped fixture; SDK_NOT_RUN |
| Cancel/revoke/replay | CANCELLED zero calls; WAITING_APPROVAL one call; completed replay adds zero |

Five completed exports pass the sole verifier. Denial/secret/cancel/revoke exports require exit4. Checkpoint-only check on a blocked task returns CHECKPOINT_VALID and RESULT_NOT_EVALUATED: no result acceptance.

SDK source 0dc4cf152bff1f50bdc0e41f28808563406545b2 / 0.24.0, exact requirements.lock, Python3.12.14 Linux. Its 16 tests exercise actual Runner/function calls, prior observations and goal binding, adaptation, wrong operation/hash, false model success, synthetic secrets, network denial, source tamper, profile downgrade, crash/reconciliation, cancellation/revocation. Actual model inputs/output hashes/counts are persisted. Provider calls zero; Broker remains SECURITY_HOLD. Temporary SDK source mutations are restored; SDK tests and demos run sequentially.

New unit regressions cover known credentials/encodings, bounded/deep/cyclic data, outputs/exceptions/CLI secrecy, goal/plan changes, mutable-anchor replacement with retained initial seal, full DB/local rehash, missing seal, per-run nonce separation, export injection, metadata, falsey real-port no-fallback and source-profile substitution. Existing tests preserve scope/budgets, recovery/manual decisions, optimistic versions and executor exclusion.

Historical PR15 evidence is outside evidence/a11/. development-logs/ preserves failed/interrupted attempts, not extra PASS counts. SDK smoke context-budget failures led to bounded observation projection; wrapped SDK exception classification failures led to domain error preservation. Current acceptance uses release/ only.

source-manifest.json identifies current source/upstream pins. SHA256SUMS covers files except itself and review/ to avoid ZIP recursion; review/artifact.json seals ZIP separately. No runtime DB, private key/provider credential or user memory included. Synthetic credential probes in source tests are intentional.

Limits: original independent QA markdown unavailable; supplied QA-01–QA-05 used. No independent security approval, live GitHub result, paid model run, owner-device proof, full original Core regression or production integration is claimed. P0.7 full-Core source blocker remains separate.
