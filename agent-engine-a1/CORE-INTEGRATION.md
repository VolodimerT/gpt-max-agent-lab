# Core integration contract and closed activation gates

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

A future protected A1 transport requires a separate reviewed capability/result schema and operation allowlist, exact source/lock/profile pins, retained continuity anchors and independent owner/witness/audit gates. Never widen the existing hash scope, set unsigned-fixture flags, change source pins or promote `contract_fixture` to `pinned_sdk_scripted` to make A1 run. The present SDK seam remains independent and `SDK_NOT_RUN`; no fifth Actions job is authorized by this deliverable.

## Default connection status

Core context: **NOT_CONNECTED**. Core task transitions: **NOT_CONNECTED**. Source import: **NOT_CONNECTED**. Protected Broker: **BLOCKED / SECURITY_HOLD**. Production Site31 1.0.0 stable revision 14: unchanged. A1 is an isolated local execution layer pending separate integration and independent review.
