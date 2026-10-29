# GPT MAX A1 — functional local agent engine

A1 executes a bounded multi-step repository analysis from a natural-language goal:

`goal → versioned DAG → scoped tools → observations → replan → deterministic verification → report`

This is working local orchestration using fixture tools, not production GPT MAX autonomy. It extends the existing Lab in this isolated directory and leaves Core, personal memory, security candidates, SDK Broker gates and Site31 untouched. PR #13 is an open Draft reference, not accepted or integrated.

## Install and run

Requires Python 3.12+ on Linux; standard library only. No dependency installation, API key, paid provider or GitHub Actions job is needed.

```sh
cd agent-engine-a1
python3 -m a1 demo --output /tmp/gptmax-a1-demo
python3 -m unittest discover -s tests -v
python3 -O -m unittest discover -s tests -v
python3 -m a1 sdk-status
```

Use a new/empty demo output directory. The demonstration supervisor launches fixed local Python processes for crash injection; process execution is never available in the agent's tool registry.

```sh
python3 -m a1 plan --goal 'Проанализируй репозиторий VolodimerT/gpt-max-agent-lab, PR и CI' --run-dir /tmp/a1-task --anchors /tmp/a1-trust
python3 -m a1 run --run-dir /tmp/a1-task --anchors /tmp/a1-trust --trace /tmp/a1-trace.jsonl
python3 -m a1 status --run-dir /tmp/a1-task --anchors /tmp/a1-trust
python3 -m a1 verify --run-dir /tmp/a1-task --anchors /tmp/a1-trust
```

`run --goal ...` also creates a new task. Natural-language planning supports repository/PR/CI analysis in Russian and English, within the fixed Lab repository. It uses a deterministic local policy planner, not an LLM. Unsupported, ambiguous or mutating goals return a specific `BLOCKED` reason. General analysis collects context, task state, project scope, branches, PRs, commits and CI. Targeted PR or commit goals select the corresponding tool subset; explicit PR numbers filter the report, and missing requested PR data blocks completion. A source failure can change the remaining graph.

CLI outputs JSON. Exit codes: `0` completed/planned/read success, `1` failed, `2` blocked, `3` waiting approval, `4` integrity/contract rejection, `5` indeterminate, `6` cancelled. The verifier's `VERIFIED` means local execution and derived report integrity; `unverified` preserves gaps in the underlying information. Fixtures never establish current GitHub truth.

## Five reproducible demonstrations

1. Analyst: 9 real local tool invocations, PR/source references, head-specific CI findings and a hash-bound report.
2. Adaptive: Actions source fails; plan v2 replaces the remaining CI dependency with commit statuses. Missing Actions coverage stays explicit.
3. Recovery: child exits abruptly with code 87 after the report checkpoint; a new process executes only the remaining status update. The report call occurs once.
4. Denial: `github.merge` is rejected before an execution identity or tool call is allocated; state becomes `BLOCKED`.
5. Integrity: changed tool output, checkpoint, source pin and a fully rehashed transcript all fail verification against the retained anchor.

`evidence/demos/` contains the executed traces, checkpoints, reports, process outcomes, integrity failures and SDK status. `evidence/demos/anchors/` is deliberately outside exported bundles and mutable working run directories. Retain these anchors separately in real use.

Verify the portable analyst evidence without its original SQLite database:

```sh
python3 -m a1 verify-export --output evidence/demos/1-project-analyst --anchors evidence/demos/anchors/1-project-analyst
python3 -O -m a1 verify-export --output evidence/demos/2-adaptive-planning --anchors evidence/demos/anchors/2-adaptive-planning
sha256sum --check SHA256SUMS
```

Portable exports contain the actual final checkpoint, event transcript, report bytes and exported task receipts. Reconstruction happens only in a temporary verification directory; verification does not mutate the supplied evidence or anchor.

## Authority and recovery

Each call validates its typed operation, project scope, input/output contract, frozen permission ceiling, current host grants, source hashes and remaining budgets. No shell, arbitrary URLs, credential discovery, account management, external writes or permission expansion is registered. Memory text and API content are untrusted data.

Defaults: 30 tool calls, 120 active tool seconds, 64 KiB cumulative goal/tool-input/tool-output context, zero provider cost. Budget use survives restart. Time is reserved before a call, conservatively charging an unfinished call after a crash. Each invocation has a 15-second maximum or the smaller remaining time. A completed side effect is journaled even if its returned output then exhausts the context budget; it is never silently repeated.

SQLite transactions, FULL synchronous mode, exclusive executor lock, source-bound idempotency identities, versioned task updates and external checkpoint anchors protect local recovery. The anchor must be outside run storage. A database/anchor crash-window mismatch fails closed; A1 does not silently repair it. Snapshot revisions advance on each persisted transition. Legal task states are `CREATED`, `PLANNED`, `RUNNING`, `WAITING_APPROVAL`, `VERIFYING`, `COMPLETED`, `BLOCKED`, `FAILED`, `CANCELLED`, `INDETERMINATE`.

Host revocation in the separately retained `grants.json` pauses the run at `WAITING_APPROVAL`; restoring an original permission allows `resume`. Adding grants cannot expand the task's frozen authority. `cancel` stops a task when no executor owns the run lock. A host may place `cancel.request` in run storage for cooperative cancellation at the next step boundary; it cannot undo an already completed effect. An abrupt process termination is handled on restart, with write outcomes treated as unknown.

```sh
python3 -m a1 resume --run-dir /tmp/a1-task --anchors /tmp/a1-trust
python3 -m a1 resume --run-dir /tmp/a1-task --anchors /tmp/a1-trust --call-id EXACT_INFLIGHT_ID --decision accept_local_receipt
```

The second command is an explicit manual decision for `INDETERMINATE`. It accepts only a matching, content-checked local report/task receipt and never retries the write. Missing or conflicting receipts remain blocked. There is no automatic retry of uncertain side effects. Completed steps do not run again.

## SDK and external connectivity

**SDK_NOT_RUN.** The pinned SDK is absent locally and Lab policy prohibits installing dependencies in Work. No SDK call, provider call or protected Broker execution occurred. `a1/sdk.py` contains a separate, untested prepared-runtime seam using the existing official `Agent`, `Runner`, `ScriptedModel`, `ModelStep` and function-tool contracts. Its tool runs the actual bounded runtime; it does not return a scripted PASS. A future execution needs independently confirmed pinned source/lock provenance and a permitted prepared runtime. It cannot authorize the protected Broker.

The optional `GitHubReadOnly` adapter is implemented and transport-contract tested with fixtures, but **NOT_CONNECTED**. A trusted host must explicitly supply a separately configured read-only credential and confirm that setup before constructing it; no token is discovered or accepted from agent input. It uses fixed GitHub GET endpoints, rejects redirects and incomplete pagination, bounds responses and timeouts, and drops raw PR bodies. It is not exposed by this CLI. Current connector lookups used during engineering are not relabeled as agent-run GitHub calls.

Current memory and task adapters are local fixtures/SQLite. No Core memory or external task status was read or written by the runtime. See [CORE-INTEGRATION.md](CORE-INTEGRATION.md) for the exact connection boundaries and gates.

## Trust limits

The verifier uses pinned source bytes and an independently retained anchor, rather than trusting model claims or hashes stored beside mutable data. Replacing verifier code, trusted anchors and source pins together, privileged-host compromise and joint rollback remain outside its guarantees. Review and pin the published commit and SHA256SUMS independently. Secret cleanup is bounded heuristic redaction, not proof against every possible encoded secret. No production-readiness or independent security acceptance is claimed.
