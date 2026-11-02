# GPT MAX A4.1 — Cancel safety & anchor recovery QA

## Checkpoint / artifact availability

PR22 HEAD before work75bb83fabbdce462daeb4002b2cb60e3b20569ea, base de4b2682410d4f17b4c4f03e48f582e7e05b4918, confirmed through GitHub. Existing lab/a4-unified-w3-fixes branch continued, no new engine/merge/reapplication. PR17/18/21 untouched. Original Work W4 markdown/ZIP/patch/probes were not found in available attachment/library files; no claim to using or reviewing unavailable cancel-drift.patch. Supplied symptoms were used for independent baseline reproduction.

## W4-01 FIXED / locally verified

New two regression methods fail on original A4 because Cancel raises engine_source_drift. One-line fix restricts freshness guard to agent.run and agent.request_approval; it does not exempt Cancel from ACL, ownership, CSRF, revision type/exact revision, pinned HEAD, plan hash or idempotency/payload conflict checks. Existing stale-replay protection retained. Cancellation clears approval and persists CANCELLED; no executor exists or starts.

New tests cover drift+expired confirmation+database reopen+repeat request, Run denial after Cancel, foreign actor/project, stale revision/HEAD/hash, CSRF and approval freshness. Existing22 Control tests preserved unchanged; new total24 pass normally and optimized. Existing Run drift and client-flag/default-off tests still pass. LAB session is not production owner authentication.

## W4-02 ROOT_CAUSE_NOT_CONFIRMED

The Work failed-demo artifact (reported journal3/anchor26 and journal11/anchor23) was unavailable, so its original PID/files/transactions cannot be established. Do not substitute newly generated faults for the original incident.

10 fresh full demo invocations pass, in two series of5 (8 distinct scenarios repeated; not80 new scenarios). Absolute and relative output paths alternate; each invocation uses a new non-reused directory and a fresh process. Existing demo code rejects nonempty output. Diagnostics record PID,cwd,source fingerprint,resolved paths,event counts,anchor sequence,WAL mode,synchronous setting and file sizes. Existing113 Engine tests retain concurrent-executor denial, crash/new-process recovery, rollback/tamper rejection and uncertain-write no-retry.

Inspected Store uses SQLite WAL, synchronous FULL, autocommit connection, BEGIN IMMEDIATE transaction for event+snapshot, COMMIT then atomic fsynced anchor file+directory. DB and external anchor cannot be committed atomically. Store.check intentionally rejects unequal sequences/hashes; no automatic repair or trust reset is introduced. Connections in demos close in finally; crash worker deliberately exits87 and recovery is tested.

Controlled fault probes reproduce three mechanisms:

1. Restore an early SQLite backup while retaining the later trusted anchor: mismatch rejected. This proves old database/new anchor is detectable, not that Work restored a database.
2. Inject error immediately after SQLite COMMIT/before anchor write: DB ahead of anchor, rejected. This is the documented fail-closed crash window; no automatic rollback/anchor advancement.
3. Explicit read BEGIN pins an old WAL snapshot while a separate writer advances the current database+anchor: reader sees old events/new anchor and rejects. Ending the probe's read transaction restores its view of current committed state without changing anchor or data. This demonstrates a transient-reader hypothesis, not proof Work had a pinned transaction.

Hypotheses for original incident: restored/reused old database or lost WAL state, stale read snapshot/concurrent verifier, or differing original run/anchor paths. New output guards/path normalization/clean repeats do not establish which occurred. No Store code changed; integrity remains fail-closed. Release acceptance of W4-02 remains open pending original evidence or a reproducible unexplained failure. Do not call rerun PASS a fix.

## Regression and exact reproduction

-113/113 Engine normal, same113 optimized.
-16/16 actual pinned official Agents SDK0.24.0/0dc4cf152bff1f50bdc0e41f28808563406545b2 ScriptedModel tests, zero paid/provider calls; SDK_RUN.
-24/24 Control normal and same24 optimized, no skips.
-153 distinct Python tests, not290; repeat modes/clean repetitions not extra tests.
-11 A2 scenarios pass; original8 Agent demos pass in final validator and10 clean repeated invocations.
-All15 validator commands meet expected exit codes including negative verifier4. Commands/log hashes retained in evidence/release/commands.json; top-level actual invocation records in evidence/commands.json.

```sh
python3 -B -m unittest discover -s android-control-a3 -v
python3 -O -B -m unittest discover -s android-control-a3 -v
python3 -B a41-remediation/anchor_probes.py --output /tmp/gptmax-a41-fresh
cd agent-engine-a1
python3 -B -m unittest discover -s tests -v
python3 -O -B -m unittest discover -s tests -v
python3 -B validate_a2.py --output /tmp/gptmax-a41-a2
# In existing authorized prepared SDK environment only:
PYTHONDONTWRITEBYTECODE=1 /workspace/gpt-max-a11-sdk-env/bin/python -B validate.py --sdk-root /workspace/gpt-max-a11-sdk-source --output /tmp/gptmax-a41-sdk
```

No physical Android or new live tool execution claimed. UI markup is unchanged. Production1.0.0/revision14, migrations, Actions, real grants/keys, paid APIs and Broker activation untouched. SECURITY_HOLD and LIVE_NOT_CONNECTED remain.

## Handoff / blockers

Re-review narrow Cancel exemption and preserved authorization guards. Obtain original W4 ZIP through an approved owner channel (no secrets in chat), preserve exact failed directories including WAL/SHM and anchors before opening/cleanup, record writer/read transaction lifecycle and paths. Run anchor_probes on the original filesystem and compare sequences/source fingerprints. If transient concurrency is demonstrated, design a separately tested consistent verification read/lock boundary, never repair an anchor to match untrusted state. Full Core/owner/witness/live transport gates from A4 remain; W4-02 acceptance stays ROOT_CAUSE_NOT_CONFIRMED.
