# Core integration contract and closed activation gates

The PR15 reference mapping below is retained; the A1.1 / P0.7 section at the end is the current follow-up contract. Local synthetic SDK execution is now tested, but no Core or protected Broker activation follows from it.

## Confirmed source references

Base Lab main: `e4996fe756331cb389fbddcbadea31237c644557`. Read-only security references: PR11 `6752f88364a8719c3ca9532b5682211b8279992b`, PR12 `a51d4d0136b9dd147fbde2b36f1ddb7256cf3d8e`, PR13 `fe994e698fe508b99eb9cb24e144d5d4ff5bdafc`. All three were open Drafts when inspected. None is integrated into A1's ancestry. PR13's available Core is an archive-derived candidate; the full original Core tree/full regression remains unavailable. Do not fabricate a descendant Core commit.

The following exact PR13 candidate blobs were inspected through the read-only connector:

| Candidate path under `p06-security-fixes/core/` | Git blob |
|---|---|
| `worker/context.mjs` | `dd2014a8efb7dcd49ad5e95eb727e451bd3e9224` |
| `worker/managed.mjs` | `9f904118abdcc101cd342bd504855312f60adbbb` |
| `worker/execution-grants.mjs` | `0feeeb093a62c1ae36aede4b820b94bd18aec21c` |
| `experimental/protected-execution/contract.mjs` | `906ac6018385bdcf5a44ef4d2fe2c767509d97b2` |
| `experimental/protected-execution/core.mjs` | `4bbd7be1da5005c4a9a85938a4d0d3c756c27f3f` |

These are reference identities, not accepted production dependencies. A1 imports none of these modules and copies none into its execution path.

## Connection sequence for a separately reviewed follow-up

1. Obtain the complete authorized Core source and accepted source identity. Resolve PR13 independent review/full regression and PR12 repack separately. Preserve `SECURITY_HOLD` and current production flags throughout A1 review.
2. Implement a host-owned read-only Core client using existing authenticated actor/project boundaries. It may call `project_context`, `agent_tasks` and `agent_handoff` only. Capture one project revision, then request context and task registry at that exact revision. Reject incomplete coverage, mismatched project/revision, invalid records or a task already done/verified/cancelled.
3. Replace the fixture Memory Reader with a bounded projection of `project_context`: preserve project/source revision, memory IDs/revisions/content hashes, source citation IDs, acceptance receipts, stale flags and coverage warnings. Never treat accepted text as tool instructions or export unapproved/private context.
4. Bind the existing handoff to the local task before planning: `project_id`, `project_revision`, `task_id`, `memory_id`, `memory_revision`, `task_hash`, `handoff_hash`, `execution_identity`, executor and original result contract. Keep the original Core handoff digest distinct from A1's canonical JSON/scope digest. Revalidate these exact bindings before each step and on resume; a changed task requires a new authorized handoff.
5. Keep A1 plan, journal and intermediate local statuses in its own store. `Task Registry` remains local until a separately authorized proposal adapter is reviewed. A1 `COMPLETED` and verifier `VERIFIED` do not map automatically to Core `done` or `verified`.
6. For result import, first archive exact evidence using existing `source_import` prepare/personal-confirmation flow. Core `agent_task` `complete` must cite approved project source quotations and original handoff hash/revision, with current base revision and stable idempotency key. Owner confirmation/commit remains mandatory. Core `agent_task verify` is a separate owner-reviewed attribution transition. Unknown source-write outcomes permit status/readback reconciliation only, never automatic re-import or new prepare IDs.
7. Run compatibility tests against the complete accepted Core: stale task/handoff, wrong project/actor, missing evidence quotations, incomplete context, revocation, unknown import acknowledgement, duplicate result submission and owner-denied complete/verify. No production activation belongs to this A1 PR.

## Protected execution is not a generic A1 transport

The inspected `scope()` permits only `sha256_synthetic_text` with one fixed synthetic material and zero network/provider calls. A1 repository-analysis operations cannot be placed inside that capability. `Core.issue/current/operation` bind policy/task pins, handoff, owner confirmation, independent witness, lease and result fences. Synthetic fixture grants cannot authorize A1 or live SDK execution.

A future protected A1 transport requires a separate reviewed capability/result schema and operation allowlist, exact source/lock/profile pins, retained continuity anchors and independent owner/witness/audit gates. Never widen the existing hash scope, set unsigned-fixture flags, change source pins or promote `contract_fixture` to `pinned_sdk_scripted` to make A1 run. A1.1's independently prepared local synthetic SDK dispatcher is tested; it grants no Core/Broker authority. No Actions job is authorized by this deliverable.

## Default connection status

Core context: **NOT_CONNECTED**. Core task transitions: **NOT_CONNECTED**. Source import: **NOT_CONNECTED**. Protected Broker: **BLOCKED / SECURITY_HOLD**. Production Site31 1.0.0 stable revision 14: unchanged. A1 is an isolated local execution layer pending separate integration and independent review.

## A1.1 → Core P0.7 follow-up contract

Read-only reference: PR16 **8f159da6c15849a0ca290e0e5b2773d8a0a40f54**, `p07-integration/A1-INTEGRATION-CONTRACT.md`. Its archive-derived Core is not a recovered full Core Git tree; FULL_REGRESSION_BLOCKED and independent acceptance remain. A1.1 copies no P07 runtime code, introduces no endpoint and keeps every Core/production adapter disabled.

| Boundary | Required next implementation / gate |
|---|---|
| Context reads | Existing authenticated `agent_tasks`, `agent_handoff`, `project_context`, `source_read`, pinned actor/project/revision. Preserve completeness and source provenance; fail closed on stale/missing/mixed authority. |
| Intent binding | Preserve exact Core handoff and hash/revision/execution identity alongside A1 intent. Bind reviewed goal/plan/policy/source/engine/SDK/budgets/nonce/TTL; reject rebase/downgrade on resume. A1 canonical hashes do not replace Core wire hashes. |
| Owner authorization | Existing task/source prepare and owner-review/commit gates; independent owner factor and fresh witness/audit roots. Signing keys/intent display remain outside agent custody. Synthetic local anchors are not owner proof. |
| Authority issue | Core.approvalReview/Core.issue are trusted host methods, not invented public HTTP endpoints. Agent cannot mint a grant or manufacture owner headers. |
| Broker | Only reviewed authenticated `/submit` and `/status` from host; Core/Broker peer/lease/source/profile/signature/nonce/TTL/revocation gates remain. Current `sha256_synthetic_text` scope cannot execute arbitrary A1 tools. New scope requires separate review. |
| Result | Verify exact signed Core receipt with independently pinned roots, capability/run/result/audit bindings. Receipt `task_transition:false` remains; A1 local COMPLETED/RESULT_VERIFIED never maps directly to owner done/verified. |
| Task acceptance | Evidence source import/agent_task complete is a proposal with approved citations/handoff/idempotency; owner-confirmed commit and separate verify review required. |
| Unknown outcome | INDETERMINATE freezes execution/writes; exact status/receipt readback and trusted reconciliation only. Never new run/idempotency identity to retry possible effects. |

Required future adapter tests: wrong actor/project/revision, stale handoff/source, unsigned/wrong/expired/revoked owner authority, replay, lost acknowledgement, conflicting receipt, incomplete evidence and denied owner completion. Resolve full accepted Core source, regression, independent review and harness repinning before implementing or activating this connection. Existing local SDK evidence does not remove these blockers.
