# Receipt-bound audit proof — local synthetic continuation

This extends the existing checkpoint v1 and authorization proof v1. No new runtime authority, execution route, workflow, production migration, signing endpoint or private-key provisioning is introduced. PR11 remains a single draft. The missing receipt/checkpoint binding was a DESIGN_GAP, not evidence of a new production exploit.

## Preparation and independent verification

`execution-audit.mjs` verifies the completed authorization proof before writing one synthetic audit marker. Its event contains only `synthetic.execution.receipt.` plus the SHA256 of the signed Core receipt. Project/actor match the verified contract. Request ID and bounded checkpoint configuration are explicit. No memory, proposals or prior audit row bodies are exported.

After insertion one ordered D1 read supplies the snapshot. The marker must be the final row of that snapshot. Its predecessor chain head and marker form the final link in the existing audit chain. The proposed checkpoint retains the original format, domain, row count, scope, generation, predecessor checkpoint digest, head and timestamp. The preparer returns a signing proposal, not a signature or acceptance. A separately administered signer would need to validate the actual DB snapshot and exact receipt before signing; that service is NOT implemented here.

The fixture signs with an ephemeral fifth key. `verify-execution-audit.mjs` is a separate public verifier, importing only the independent authorization verifier, not the audit preparer or runtime/contract validators. The operator must supply the audit public root, key ID, checkpoint digest, generation, previous checkpoint digest and explicit verification time/freshness bound separately. The audit key must differ from Core, Broker, owner and witness keys; private PEM input is rejected. Different keys alone do not prove independent custody/operators.

The verifier checks the existing authorization signatures/receipt chain and the checkpoint signature/domain/external pin, binds the exact marker to that receipt and project/actor, recomputes its final chain link and rejects stale/future checkpoints at the supplied verification time. A cryptographically valid checkpoint for another authentic run cannot be attached. No proof or audit data is passed to the Python child.

CLI (public evidence and separately obtained public trust only):

```sh
node experimental/protected-execution/verify-execution-audit.mjs EXECUTION_AUDIT_JSON INDEPENDENT_PUBLIC_TRUST_JSON
```

`PASS_SYNTHETIC_RECEIPT_AUDIT_CHAIN` sets `audit_checkpoint_verified=true` only for `RECEIPT_MARKER_AND_EXTERNALLY_PINNED_PREFIX_HEAD`. Prior row bodies are intentionally absent: `historical_rows_independently_recomputed=false`. A signer attestation to a head is not independent reconstruction of its entire prefix. The existing `verifyAuditCheckpoint` must be run against an authoritative DB when full prefix reconstruction/current-state comparison is required; the local test does so, then proves it detects privileged DDL/DML tampering.

Public historical evidence can remain valid after the DB changes. It does not establish current permission, current DB state or the latest checkpoint. `audit_freshness_currently_verified=false`, `revocation_currently_verified=false`, `real_owner_attested=false`, `external_audit_service_attested=false`, `external_witness_deployment_attested=false` and `admin_immutable=false` remain explicit. `as_of` is a separately supplied historical verification instant, not a trusted clock supplied by the executor. Operator trust pins must be maintained outside the replayable evidence/stores. Joint rollback of all trust/storage remains unsolved.

## Fail-closed and concurrency limits

Unknown D1 write acknowledgement propagates without an automatic retry. An existing marker request ID cannot be replaced when candidate DML guards are installed. A concurrent suffix observed in the snapshot prevents proof preparation because the marker is no longer last; it never causes a second execution. The inserted marker can remain after a failed preparation and must not be misreported as an externally signed checkpoint. Operators use status/review, not automatic execution retry. There is no distributed transaction across the receipt ledger, D1 and an external signer.

SQL triggers protect ordinary DML only while retained. A DDL administrator can remove them; signed externally retained pins detect changes to covered prefixes when checked, but do not prevent deletion/unavailability or authenticate an uncheckpointed tail. Signer deployment, retention, key rotation, trusted time/current pin retrieval, anti-rollback custody and physical owner confirmation remain separate unverified gates.

## Validation and SDK compatibility

Tests use actual local synthetic D1, mTLS Core/Broker and stdlib Python `contract_fixture`. They cover signed marker/receipt linkage, another authentic run, signature/scope/key/hash/generation/time tampering, public-only trust, forbidden provenance relabels, current DB tampering after trigger removal, lost insert acknowledgement and concurrent tail. They do not execute SDK, LLM, a provider or user tasks. Test-generated signatures/public roots are not actual owner or independently deployed service attestation. This is author-written work awaiting independent review.

The base `verify-authorization.mjs` correctly continues to return `audit_checkpoint_verified=false`; only the extended wrapper validates the extra checkpoint proof. Runtime/SDK source pins, receipt and Python request formats, execution flags and old workflow bytes are unchanged. The old PR10 workflow remains SECURITY_HOLD. A future reviewed harness must use independently provisioned trust and live authority/checkpoint checks, then obtain exact owner consent and fresh included-minute/blocked-overage evidence before any fifth job. No merge/registration/dispatch/deploy/account action is authorized by this prototype.
