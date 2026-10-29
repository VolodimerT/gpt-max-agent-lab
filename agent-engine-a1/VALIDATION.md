# Executed validation — 2026-10-29

Final release validation: **57/57 PASS, zero skip** in normal Python, and the same **57/57 PASS, zero skip** under `python -O`. These are two modes of one suite, not 114 distinct tests. Earlier 41-, 47- and 56-test development runs are historical checkpoints, not extra tests to sum into the release total.

The final `validate.py` run completed nine commands: normal tests, optimized tests, five-demo execution, optimized verification of four completed portable bundles, verification rejection of the permission-denial bundle, and SDK status. Exact argv, exit codes and log SHA256 values are in `evidence/commands.json`; raw logs are retained. The negative verifier exit code 4 is expected and required, not a failed test hidden as success.

| Demo | Observed outcome |
|---|---|
| Project Analyst | COMPLETED; 9 local calls; report and PR/head CI gaps verified |
| Adaptive Planning | COMPLETED; 10 local calls; plan v2; CI source error retained; commit-status alternative; Actions gaps explicit |
| Crash Recovery | Child exit 87 after 8 calls; new process exit 0; 9 calls total; exactly one report invocation |
| Permission Denial | BLOCKED for `github.merge`; zero tool calls |
| Evidence Integrity | Clean bundle VERIFIED; changed output/checkpoint/source pin and rehashed transcript all NOT_VERIFIED |

The automated suite also starts real separate processes for unfinished read recovery and unknown report/status outcomes. Unknown writes stay INDETERMINATE until an explicit manual decision checks an existing local receipt; task revision and report count prove no second write. A post-effect output-contract fault is also INDETERMINATE, not mislabeled as a pre-execution rejection.

Tests cover scoped tool selection from natural-language goals, missing requested PR evidence, DAG cycles, typed inputs/outputs, permission revocation and scope expansion denial, all four budgets, source changes, report/receipt tampering, external-anchor loss, transcript rehash, database rollback, optimized verification, symlink escape prevention, secret redaction, version conflicts and concurrent executor exclusion. GitHub transport tests are synthetic request/response tests, not live connections.

**SDK_NOT_RUN:** no installed SDK, no dependency installation in Work, no SDK calls or paid provider calls. The prepared SDK seam is untested. Existing Broker stays SECURITY_HOLD. Core context/task/source-import adapters and live GitHub remain NOT_CONNECTED. Fixture evidence is not a real external tool result or a claim about current GitHub CI success.

Engineering read-only GitHub snapshot retained four historical completed Actions runs. No fifth job, dispatch, merge, deploy, production activation, real grant or external task write was performed. No files outside `agent-engine-a1/` differ from the confirmed Lab base. Base source was recovered through the connector after shell proxy access failed; all 133 original blobs, the complete tree and the exact original base commit were independently matched to Git object hashes locally.

`SHA256SUMS` covers the delivered source, documentation and evidence, excluding itself, bytecode, caches and transient SQLite/lock files. Its digest is supplied with the Draft PR handoff. External anchors and the verifier commit must be independently retained: same-host validation is not independent security approval.
