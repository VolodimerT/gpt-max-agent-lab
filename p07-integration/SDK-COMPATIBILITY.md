# PR12 → corrected P0.6/P0.7 compatibility

The exact machine-readable map is `evidence/source-report.log`: every changed/added path includes PR12 and P07 SHA256. PR12 itself remains unchanged at `a51d4d0136b9dd147fbde2b36f1ddb7256cf3d8e`.

| Area | Required change / preserved behavior |
|---|---|
| Source identity | Replace the old eafd target label with `p07-partial-closure-sha256:869b64065856bff03ee417c14dc0f9841b7cbab3a11e9476ef8e0c28349730fc`. This pins reviewed derivative bytes, not a verified original Core commit. Reject bare eafd, b2 and2df pins. |
| Runtime | Replace touched Core/owner/store/recovery/authority-fence and Worker data-guard/history/write-failure snapshots; include candidate0005 SQL and updated explicit synthetic fixtures. Package all90 available paths (63→90); do not reduce closure to obtain PASS. |
| Wire contracts | Capability/result/receipt v1/v2 formats, signature domains, Broker/routes, runner, transport, SDK requirements, witness and audit contracts remain byte-identical to PR12. Exact hashes for nine contract files are in the map. No new route or real SDK mode is enabled. |
| Owner | Independent authorization defaults true. Unsigned fixture exception needs both flags, fixed synthetic actor/project and null/contract_fixture profile. Never pass owner signature/nonce/private approval data into the child. |
| Storage | INSERT and UPDATE OR REPLACE protections cover protected identities. Existing approval consumption, owner revocation, durable Store state transitions and recovery pass regression. SQL guards protect ordinary writers, not DDL administrators. |
| Witness/audit | Retain distinct pinned keys, one-use start/witness consume and receipt-bound audit checkpoints. Revocation before submission/during witness consumption prevents child creation. Lost witness acknowledgement spends the right; replay starts no child. |
| Retry/result | Uncertain source writes:503/readback-only/no automatic write retry. Broker `AWAITING_RECEIPT` means reconcile the persisted result, not rerun. Crash after dispatch/unknown status yields INDETERMINATE; no new run/idempotency key as a retry. Durable exact receipt readback can settle uncertainty. |
| Verification | Normal/optimized Python reconstructs79-file archive → exact PR13 patch → exact P07 patch, validating carried artifacts and every90 runtime byte. Node additionally pins complete runtime paths/content. Negative tests cover deleted source+pin, coordinated manifest substitution, symlinks, stale pins and tampered patches. |

The new harness lives only in `sdk-harness/`. CLI/programmatic SDK activation remains unconditionally denied; fresh proof is `contract_fixture`, `SDK_execution_reported:false`. Seventy harness checks pass, including retained63, one additional stale-eafd case and six provenance regressions. Original available Core checks are run independently against `core/`.

The imported offline GitHub correlator now uses the new package namespace and partial-source identity. It has **no registered workflow or execution authorization**. Its run/job objects exist only inside labelled tests; no fabricated GitHub run evidence is exported. Any future actual SDK integration must first pin a recovered/accepted full corrected Core Git commit and undergo separate source, owner-device, witness, audit and OS-isolation acceptance. SECURITY_HOLD remains.
