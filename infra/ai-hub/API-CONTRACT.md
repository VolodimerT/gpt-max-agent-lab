# H1 v1 control / queue contract

LAB API only. Existing A3 `agent.*` methods and single canonical Runtime are unchanged; H1 does not pretend to be the missing protected Core. No public cookies/session minting or arbitrary provider/URL/command options. All requests use trusted local TLS and an `Authorization: Bearer` token held by the operator client, never model-visible. Actor is resolved from host config; project is allowlisted server-side, then checked against the stored mission owner.

Base `/v1/projects/{project}/missions`. Inputs are strict JSON; body<=16KiB, goal<=2048 characters; canonical credential scanner rejects known/encoded/wrapped secrets before durable admission. Mutations require `X-Hub-Intent: 1`, `Content-Type: application/json`, `Idempotency-Key` (1–64 safe identifier characters). If Origin is supplied it must match the configured localhost HTTPS origin. No CORS or ambient cookie identity. Non-JSON/oversized/chunked/ambiguous-length input is denied; client and upstream timeouts are bounded.

| Operation | HTTP | Required body | Result |
|---|---|---|---|
| plan | POST base | `goal`, `profile:"SYNTHETIC_LAB"` | canonical PLANNED mission/plan/binding/revision/pins; RESERVED on uncertain interrupted preparation |
| status/results/evidence | GET base/ID | none | durable state, plan, bounded canonical report/receipt/provenance projection |
| request approval | POST base/ID/approve | `revision,binding,nonce,ttl_seconds,lab_confirmation:true` | new revision, explicit LAB-only confirmation; ttl1–300sec |
| run | POST base/ID/run | `revision,binding,nonce` | QUEUED, never immediate claim of completion |
| cancel/revoke LAB confirmation | POST base/ID/cancel | `revision` | cancellation request/fence; no source-freshness exemption for other operations |

Client generates a fresh nonce per approval and a stable idempotency key per logical mutation. Nonce is mission-, actor-, project-, goal-, plan-, source- and revision-bound through stored fields/binding. There is no new real owner grant/key/signature. Identical key+body replays the original acknowledgement, not current status; same key/different body denies409. Always GET status after a replay/refresh. Repeated Run does not enqueue twice. A second distinct Run after a spent claim is denied; there is no automatic resume/new execution identity.

Both canonical Engine and H1 adapter source pins are bound. Run and approval require current pins; cancellation retains ACL, actor/project ownership, revision and idempotency checks but remains available after drift/expiry. Actor/project revocation is checked on claim and each journal boundary. A pending in-flight tool cannot be undone by cancellation; no exactly-once external-effect claim. Unknown/expired-writer states preserve the spent identity and require review, not replay. PostgreSQL is authoritative for queue/fences; canonical SQLite+external anchor files remain authoritative for actual execution evidence.

Creation commits RESERVED before filesystem preparation. Crash between stores leaves an unresolved identity, never auto-recreated. Worker atomically claims once using `FOR UPDATE SKIP LOCKED`, binds a30sec renewable lease, then compares DB intent to canonical anchored intent. Canonical Runtime handles task steps, budget, tools and result verification. DB or filesystem failure quarantines; lost leases become RECOVERY_REQUIRED. Cancellation during claim must converge to canonical CANCELLED or an honest recovery fence. A restored DB invalidates all approvals/nonces and blocks queued work; running/ambiguous work is recovery-required. Old grants are never activated by restore.

Report `VERIFIED` means integrity/coverage of synthetic fixture analysis, not live GitHub truth. Fixture provenance is retained; no live→fixture fallback. `COMPLETED` only comes from canonical terminal verification. No provider credentials are read; named OpenAI/Anthropic ports are disconnected with zero-cost ceiling. Future provider transport must reserve costs durably across all workers, reconcile uncertain calls and preserve independent authority before any paid dispatch.

Errors:401 missing/wrong token;403 ACL/origin/intent/profile;409 stale revision/idempotency/pin/binding/state;400 contract/admission/approval failure;503 dependency/storage/quarantine. Error codes contain no goal, source body, SQL, token or exception traceback. `/healthz` liveness and `/readyz` DB readiness do not imply protected execution ready. Authenticated `/metrics` is JSON actor/project-scoped counts/zero provider spend, not a Prometheus scraper deployment.

External Core/Broker route is **not registered**. Preserve the future chain in [CORE-BROKER-HANDOFF.md](CORE-BROKER-HANDOFF.md); no endpoint is invented as already deployed.
