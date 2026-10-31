# Agent Control contract: implemented LAB, future protected binding disabled

LAB HTTP adapter: POST /api/{operation} JSON; Content-Type application/json, same-origin session cookie, exact Host127.0.0.1:port, Origin and X-CSRF. These are isolated harness paths, not existing deployed Core APIs. No permissive CORS. Server-generated IDs; request body <=8192 bytes. Project always lab-project/actor lab-owner in this harness. Foreign actor/project/mission denied403.

| Method | Input / behavior |
|---|---|
| agent.plan | project_id,goal,idempotency_key; safe bounded goal through existing Planner; persist initial plan/hash,mission,revision1,pinned A2 HEAD |
| agent.request_approval | mission_id,project_id,revision,head,plan_hash,idempotency_key,confirmed:true; exact binding; create LAB-only nonce/expiry60s; increment revision |
| agent.run | same binding plus nonce/idempotency_key; validate not cancelled, revision/plan/HEAD, exact nonce/expiry; always return BLOCKED/NOT_CONNECTED, no executor |
| agent.status | project_id,mission_id; authoritative persisted snapshot, server time and current approval_expired |
| agent.cancel | binding/idempotency_key; clear nonce, increment revision, record CANCELLED; no active executor exists |
| agent.results | project_id,mission_id; snapshot with absent report; never manufactures result |
| agent.evidence | project_id,mission_id; snapshot with empty execution evidence and local history |

Responses include mission ID, goal, plan/stages/hash, revision, head, state/current_step, history, approval LAB metadata, executor NOT_CONNECTED, mode LAB/SIMULATED, verification UNVERIFIED/BLOCKED, budgets/zero usage, absent report/evidence. Replayed mutations return the originally stored response only after ACL/CSRF validation; conflicting payload under same key409. Non-idempotent revision/HEAD/hash conflict409; invalid/expired approval403; malformed data400. Network errors are not task completion. VERIFIED must only come from a future trusted evidence verifier; this lab cannot set it.

Approval after expiry may be requested afresh only via another explicit user confirmation; no automatic nonce renewal. LocalStorage holds mission ID only, not approval/session credentials. Session cookie is HttpOnly/SameSite Strict; lab uses loopback HTTP, so no production authentication/security claim is made. Goal and other data pass the existing common secret scanner before persistence. No real user data is included in evidence.

## Future existing Core/router integration prerequisites

Mount panel export in the existing authenticated /agent and /max router only after source/review acceptance. Do not copy the loopback session minting into production. Map to existing owner/project ACL, CSRF, revisions, nonce/expiry, permission ceilings, one-use idempotency/revocation, independent owner/witness/audit roots and source/task/handoff pins. LAB confirmation must never be accepted as a real grant or owner factor. Preserve existing task prepare/owner-confirmed commit and separate verification flows.

A2 live transport is NOT_CONNECTED. Protected Core/Broker remains SECURITY_HOLD and current synthetic-only capability cannot run A2/A3 tools. Full accepted Core/W2 result, independently reviewed adapter, pinned executor/source profile, authenticated owner transport, signed results and unknown-outcome reconciliation are all missing prerequisites. No assumption that W2 finished. Real run must remain disabled until separately authorized integration; no client-controlled switch. Future actual cancel must reach and fence the executor; changing a displayed state alone is insufficient.
