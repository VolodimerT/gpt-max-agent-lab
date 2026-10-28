# SDK Broker v2 smoke — prepared, NOT RUN with SDK

Core candidate: `2df6394bebd4e514df80e531f772be5929f2a891`. Lab v2 review PR9 was merged as `ee0c0f6796c51973a698873c394a793440169749`, exact reviewed tree `778177131dd33cf5f972acadcb65e14670582343`. No Core algorithm was changed to prepare this package.

This package contains the minimum existing import closure needed for the real local D1 synthetic grant, retained anchor, mTLS Core/Broker and protected Python transport. The 48 files under `runtime/` are byte-for-byte Core candidate snapshots, including the original Node lock and Python hash lock. `source-pins.json` records SHA256 and Git blob OIDs. The two package-root npm files are identical copies of the candidate lock/config; npm install scripts are disabled. There is no deployment configuration or production database connection.

`smoke.mjs` dynamically imports the execution code only after explicit gates. Both the transport and Broker are off by default; SDK execution additionally needs its own flag. Fixture mode cannot be emitted as an SDK job record. The synthetic owner approval is simulated through the existing local UI protocol, never a real grant or owner attestation. Ephemeral signing and mTLS private keys are deleted after the run and never serialized. Python receives only the fixed public hash material and validated execution context.

The prepared cycle checks one child, signed v2 result and Core receipt, independent signatures/transcript, replay without a second child, one D1 start/result fence, one retained-anchor entry and unchanged synthetic task head. Other cancellation, timeout, stale-policy, recovery and signed-result substitution cases already passed in the unchanged Core candidate's 466 tests; those are local fixture evidence, not real SDK fault tests.

## Current local evidence

26/26 new package tests PASS, using the real stdlib Python `contract_fixture` mode and existing locked local Node dependencies. They include gates, signed fixture receipt, package source pins, separately labelled fixture GitHub envelopes and 18 adversarial readback cases. The complete SDK job verifier rejects that fixture evidence. No fake SDK package or fabricated run is reported as an actual result. The emitter's actual SDK-positive path and fresh CI dependency installation remain unexecuted until the owner gate.

The unchanged Core candidate retains its previously completed 26 targeted /466 full local tests and identical builds; they were not rerun or added to the package's 26. No new build, SDK execution, provider call, Actions run, paid resource or production change occurred during preparation.

## Commands

With the exact locked Node dependencies already available, local preparation only:

```sh
node verify-package.mjs
node --test test/preparation.test.mjs
node smoke.mjs --contract-fixture /absolute/synthetic-output
```

The third command launches a new fixture cycle; it is not necessary after the package tests pass. Do not repeat unchanged checks or any historical SDK smoke to advance the checkpoint.

`workflow.candidate.json` is outside `.github/workflows/`, so it registers nothing. After a separately approved reviewed merge and registration, its intended path is `.github/workflows/sdk-broker-v2.yml`. Its exact bytes must be retained. One manual job on standard `ubuntu-24.04`, ten minutes maximum, attempt1/run_number1, main exact commit, two default-false owner inputs, read-only token scoped only to run inventory, pinned actions/Node/Python/SDK, hash-locked wheels, `npm ci --ignore-scripts`, no provider secrets. It rejects any prior run inventory except the four completed historical runs plus itself. It never invokes the old workflows.

## Owner gate and independent readback

Not authorized by preparation: merge of this package, workflow registration, SDK Broker activation or fifth job. Request one exact owner decision only after final PR/head review. Before any future dispatch, obtain fresh evidence of >=10 included Linux minutes and paid overages blocked, verify exact PR head/source and registered main SHA, confirm zero previous runs of this new workflow and exactly four historical runs. Any mismatch stops the job. The old fourth-job permission is consumed.

After registration, the operator prepares trusted review JSON with `registered_commit`, `registered_tree`, `workflow_sha256`, `package_manifest_sha256` from reviewed source, not the job output. Do not invent the future registration SHA. Fetch the completed run metadata, sole job, commit, recursive Git tree, exact manifest/workflow, all-run inventory and decoded UTF8 job log independently from GitHub. Build a `gptmax.sdk-broker-job-readback.v1` wrapper as specified in `verify-job.mjs`; log wrapper encoding is `base64_utf8_decoded_job_log`, SHA scope includes the fetched BOM/bytes. The sole marker is `GPTMAX_SDK_BROKER_EVIDENCE_V1 `. Then:

```sh
node verify-job.mjs FETCHED_READBACK_JSON TRUSTED_REVIEW_JSON
```

Only `PASS_REVIEWED_JOB_SDK_BROKER_BINDINGS` after an actual SDK-mode job supports SDK execution plus synthetic Broker acceptance. It reports actual GitHub run/job/commit, log/source/full evidence/proof hashes and signed Broker result/Core receipt hashes. `PASS_JOB_RECORD_BINDINGS_ONLY` is an internal correlation stage and must not be advertised as SDK execution. Synthetic test metadata are never actual run IDs. No result causes a production task transition.

This is correlation of operator-fetched GitHub readbacks and synthetic host signatures, not malicious-host or OS attestation. Production PKI/rotation, joint rollback of all stores and anchor, SDK cross-process RunState, real user tasks, live LLM, AI Critic, Work/Codex automatic dispatch and multiagent autonomy remain unverified.
