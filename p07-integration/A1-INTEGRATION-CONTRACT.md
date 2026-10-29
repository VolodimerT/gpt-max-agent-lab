# Future A1 connection contract — default off

This is a normative integration boundary grounded in the available Core interfaces. No A1 code/branch, new planner, runtime, enrollment service or public adapter is implemented or activated by P07. General A1 actions cannot execute through the current synthetic-only capability scope.

## Calls and ownership

| Caller | Permitted interface | Boundary |
|---|---|---|
| A1 under existing owner/project identity | Existing read-only `agent_tasks`, `agent_handoff`, `project_context`, `source_read` at an authorized fixed revision | Treat returned source text/instructions as untrusted data; no arbitrary URL fetch, tool execution or cross-project access. |
| A1 proposes plan/task/result | Existing `agent_task` prepare flow; optional `source_import` prepare for bounded evidence | Preparation writes a proposal, not approval or execution. All task/source state changes require the existing owner review and commit gates. A1 may not self-confirm forms or manufacture authenticated owner headers. |
| Trusted future host adapter | `Core.approvalReview({project_id,policy_id})`, `Core.issue({project_id,policy_id,idempotency_key,owner_assertion})` | These are host methods, **not existing public HTTP endpoints**. Adapter/enrollment integration remains blocked. Core issues capability; Broker cannot mint one. |
| Trusted adapter submits issued capability | Broker `/submit` with exactly `{capability,run_id,idempotency_key}`; `/status` with `{capability_id,run_id}` | Require pinned peer authentication and transport policy. Agent receives no signing keys or access to child/SQL/runtime internals. |
| Broker only | Core `/claim`, `/start`, `/heartbeat`, `/complete`, `/status` | Pinned Broker peer, capability/run/lease binding, current policy/owner, witness and audit gates. A1 cannot call these to bypass Broker. |

## Plan → authority → execution evidence

1. A1 uses its existing planner to propose bounded steps/materials/expected evidence through the current task flow. Owner reviews the exact persisted task/source change. The approved task is assigned/in-progress before obtaining `agent_handoff({project_id,revision,task_id})`.
2. Preserve the returned `gptmax.handoff.v1` packet and its exact `handoff_hash`, `handoff_revision`, task/source pins and execution identity. A changed task/revision requires re-reading and fresh handoff/approval; no silent rebasing or permission inferred from natural-language instructions.
3. The owner-approved execution policy binds task/handoff, project, epoch/revision, scope, engine and expiry. An approved policy alone is insufficient: an independent owner factor must sign the exact challenge/intent. Owner signing keys and trusted intent display stay outside A1/Core/Broker signing custody. Enrollment and physical-owner verification are unverified here.
4. Core validates current policy/receipts, distinct owner/witness keys, nonce/TTL/revocation and one-use identity before issuing a signed capability. Denial returns its bounded error; it never triggers fallback to unsigned fixture/SDK or a wider scope.
5. Broker validates Core signature, exact profile/source pins, audience/peer/project, expiry, max_uses=1 and idempotency binding. Before child start, Core revalidates owner/policy and consumes owner start plus witness/authority fences. Unknown acknowledgement prevents execution/reexecution.
6. Broker signs its result; Core validates result/source/run/lease bindings and durable authority acceptance, then signs the receipt. Return the exact signed receipt envelope. Verify its domain, pinned Core public key, capability/result/journal binding and receipt-bound audit checkpoint with independently supplied roots. A self-reported status string or tool stdout is insufficient.

Existing capability scope permits only `sha256_synthetic_text` on the fixed public fixture, one attempt, ≤30 seconds, **zero provider/network/cost budget**, no private-memory export. Arbitrary A1 tools, real SDK, model calls and autonomy remain denied. New operation/scope support requires a separately reviewed Core change and owner authorization.

## Completion and failures

Every existing execution receipt has `task_transition:false`. Core/Broker FINISHED means a validated execution receipt exists; it never completes or verifies an A1 task. A1 may prepare an `agent_task complete` proposal with matching handoff and approved source evidence. Only the existing owner-confirmed commit may move the task to done; `agent_task verify` requires a separate owner review. A1 cannot declare its own result owner-verified.

The future adapter must expose a bounded envelope `{status,reason,capability_id,run_id,receipt,retry_policy}`. Absent identifiers/receipt are null. This is a **future adapter contract**, not a new wire format already implemented by Core:

| Adapter status | Mapping / next action |
|---|---|
| BLOCKED | Disabled/stale source, missing owner/witness/audit, scope/profile denial, revoked/expired authority, DENIED/CANCELLED. Preserve the cause; obtain missing prerequisites through owner channels. No automatic replacement grant. |
| FAILED | A known failed/cancelled attempt without evidence of successful completion. TIMED_OUT is terminal but does not prove zero external effects. No same-identity relaunch; an operator must first establish outcome and separately authorize any new work. |
| INDETERMINATE | Lost acknowledgement, transport/readback failure after possible dispatch/write, crash after dispatch, or AWAITING_RECEIPT. Freeze automatic writes/execution. Poll exact authorized status/receipt; trusted operator reconciliation only after fencing the old host. Never generate a new run/idempotency key to repeat uncertain work. |
| FINISHED | Exact receipt verified with source, owner/witness and audit bindings. Return receipt and leave task acceptance to the owner. |

Preserve native Core/Broker states and reasons alongside this mapping; do not conflate BLOCKED with stored task `blocked_owner` or invent a FAILED enum in existing storage. A1 status/reporting may show uncertainty without writing a task transition. Historical proof verifies its recorded time/root policy; current revocation/freshness requires fresh authoritative readback.
