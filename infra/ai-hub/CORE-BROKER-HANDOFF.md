# Protected integration / migration handoff

No production migration has occurred. PostgreSQL `hub` schema is a new LAB queue/control projection; existing Core memory, ACL, revisions, approvals, audit and Broker data are neither replaced nor imported. No old data export, grants, keys, production resources or Langfuse code are included. H1 starts at PR22 C5, not a reimport of earlier engines.

Target contract: existing authenticated A3 owner intent → canonical Planner → **actual Core Policy** → independently verified owner/witness/audit roots → scope-bound signed Broker authority → reviewed read-only A2/provider ports → source-bound immutable receipt → canonical Verifier → owner-visible A3 results.

The current H1 LAB token and `lab_confirmation:true` cannot satisfy the bold step. Fixed synthetic hash gates in available Core candidates do not authorize agent tools. `provider_call` fails closed regardless of budget/config; worker network is internal and only fixed ContractTransport is instantiated. No hidden flag enables protected dispatch. Existing Broker remains SECURITY_HOLD and is not mounted/started in Compose.

Before protected connection:

1. Recover canonical complete Core Git tree, original tests/build and signed release provenance for production rev14. Confirm exact migration target; do not treat P0.7 partial/archive derivative or source package as original source.
2. Independent acceptance of A4.1/W5 storage committed-tail stability. Keep DB/WAL/SHM/checkpoints/anchors together; any mismatch quarantines. Do not reseal trusted anchors, silently downgrade integrity or automatically replay uncertain actions.
3. Real independent owner signatures, externally trusted witness/audit roots, revocation and nonce/TTL/task/plan/policy/source/SDK/tool bindings. Keep owner private material outside runtime/model; synthetic test signers are not owner proof.
4. Production authentication (reviewed OIDC/passkey/owner scheme), tenant/project ACL, CSRF/revision validation, TLS/public ingress and OS/principal isolation. Never publish C5 loopback session minting or H1 LAB tokens as real identity.
5. Durable cross-worker API spend/request reservation, timeout/retry/circuit policy and reconciliation for uncertain cost/effects. Current ceiling is zero; no provider API is connected. A rate error cannot cause unbounded retry or fixture fallback.
6. Separate custody for anchors/receipts and encrypted off-host backup retention, with restore generation/authority invalidation and externally accepted witness continuity. H1 restore only fences its LAB authority; it does not reset independent production authority or restore production grants.
7. Operator-reviewed VPS/firewall/DNS/secret custody/alerting, load test and physical Android acceptance. H1 proves container/HTTP operation on this managed Linux host, not a purchased VPS, mobile plugin or production SLA.

Migration sequence after those gates: snapshot/backup → empty parallel candidate → code/schema/version compatibility → sanitized synthetic import contract tests → authorized data migration rehearsal → independent receipts/restore acceptance → separate owner go/no-go. No data migration SQL for absent Core schemas is invented. Keep old resources until explicit owner authorization; rollback to preserved matched source/images and fresh restored volumes, never blind in-place schema downgrade.

Next Codex: verify current H1 branch HEAD and `source-manifest.json`, image digests, command/evidence hashes. Run existing suites sequentially (they can share source fixtures). Run H1 stack tests only on new synthetic projects. Inspect initial failed logs as well as final passes. Reproduce backup/restore and ensure old queued/claimed identities remain fenced. Do not dispatch Actions, enable providers/Broker, deploy or merge as part of validation.
