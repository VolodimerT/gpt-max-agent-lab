# Independent owner/witness evidence — synthetic preparation only

CURRENT continuation: [EXECUTION-AUDIT-PROVENANCE.md](EXECUTION-AUDIT-PROVENANCE.md) adds a separate receipt-bound signed audit wrapper. This base authorization verifier still reports audit_checkpoint_verified=false; the extended verifier checks only its explicitly pinned receipt-marker/prefix-head scope. Real owner, external services, live revocation/latest checkpoint and privileged-host protection remain unverified.

Continuation from Coree99ac907/PR11 head490caba, same Draft PR, no merge or execution activation. This is author-run remediation and a separate verification algorithm, NOT independent human security review, real owner authentication or deployed external infrastructure.

## Confirmed defect and minimal fix

On e99ac907 an ordinary SQL UPDATE could change an owner decision from REVOKED back to CONSUMED, after which assertCapability accepted it. Safe reproduction used a temporary SQLite store and synthetic keys only. Existing consume signature checks did not make the stored revocation state immutable.

The candidate adds protected state transitions, immutable nonce/intent/expiry/key binding, deletion/duplicate-key REPLACE denial, append-only public signed-decision proofs and one-shot owner-start records. Revocation and rejection are terminal for authorization. Public decision signatures are verified again when authority is checked. The schema protects DML only while it is retained: a privileged administrator can remove triggers or replace all storage. This is not a new malicious-host or global anti-rollback claim.

An owner-start transaction checks current owner approval and spends its right once before external witness/D1/host CAS. Lost responses sacrifice availability and require status-only handling; they never authorize another start. A revocation observed during witness consume prevents child dispatch/acceptance. Revocation after the owner-start linearization point is in-flight cancellation/revalidation, not retroactive erasure of effects. There is no distributed atomic transaction across these stores.

## Migration boundary

The previous decisions table is retained. New proof/start tables and triggers are additive. Old CONSUMED approvals that contain only a signature hash have no reconstructible signature and are denied with owner_evidence_missing_reapproval_required. Old revocations remain terminal. Do not fabricate missing proof or silently trust imported rows. An operator must review a genuinely fresh task/identity/generation/approval path; a legacy capability must not be automatically retried or rebound. Ordinary pending challenges can finish only with their exact valid independent signature before expiry. Runtime signing/enrollment endpoints are still absent.

## Public proof and trusted roots

Core retains only public decision/intent and validated public witness request/response, not owner/witness private keys. The issuance journal binds the owner proof hash; the start journal binds the full authorization tuple. Existing signed Core v2 receipt authenticates that hash chain. Capability/result/receipt formats and Python request format remain unchanged. Independent authorization is mandatory for pinned_sdk_scripted, including mode changes. contract_fixture can explicitly opt into the same gates for safe local verification; default fixture behavior remains unchanged.

Core requires a pinned witness public key distinct from owner/Core/Broker keys. Distinct keys do NOT prove distinct operators/devices; deployment and provisioning remain unverified. The witness adapter returns its already signature-validated public response for evidence, rather than discarding it. The child never receives these proofs, approvals or signing keys.

approvalReview returns the exact public intent alongside its digest challenge for a future independent owner display. It is a trusted-host method only, not a new HTTP/MCP/browser route. Existing approvalChallenge remains compatible. Owner device/passkey enrollment and trusted-display implementation remain separate gates.

authorizationEvidence exports an explicit synthetic-only wrapper of the existing wire proof and owner/start/witness tuple. It contains no trust-root keys. verify-authorization.mjs imports no Core/Broker/owner/witness/contract validators; it verifies signature domains and exact shape, contract/profile/actor/task/policy/scope/expiry/epoch/handoff bindings, one-use journal ordering, witness generation/run/lease/capability hashes and the signed receipt anchor. Trusted public keys, owner key ID and authority pin must come independently from the operator, not from the executor bundle. Private PEM input is rejected.

CLI:

```sh
node experimental/protected-execution/verify-authorization.mjs AUTHORIZATION_JSON INDEPENDENT_PUBLIC_TRUST_JSON
```

PASS_SYNTHETIC_AUTHORIZATION_CHAIN reports exactly the verified cryptographic bindings. It explicitly leaves real_owner_attested=false, external_witness_deployment_attested=false, revocation_currently_verified=false and audit_checkpoint_verified=false. Historical proof is not current authorization. A caller must separately verify live revocation/authority and externally retained audit checkpoints before any future real execution.

## Validation scope and SDK compatibility

Positive evidence uses actual local D1 grant/anchor, mTLS Core/Broker, real stdlib Python contract_fixture, one child and signed v2 receipt. Ephemeral owner/witness fixture keys are deliberately test roots and do not represent the real owner or an independently hosted service. Public-only proof/trust files enable a standalone verifier run; their presence is not attestation that the roots were provisioned outside an agent.

Negative tests cover revocation UPDATE/DELETE/REPLACE/nonce alias, proof mutation, key reuse, old hash-only stores, owner-start replay after restart, witness lost acknowledgement, revocation during consume, forged owner/witness/receipt/journal bindings and fixture/SDK/real-owner relabels. Full regression is required because shared Core/recovery code changed; old SDK Actions runs must not be repeated.

PR10's old registered workflow remains SECURITY_HOLD. A newly reviewed SDK harness must use the new public proof format and independently provisioned trust, add audit checkpoint provenance, and obtain a separate exact owner/job gate with fresh included minutes/blocked overages. No workflow is registered or dispatched here. No real SDK/LLM/provider/user-task execution, account configuration, production deploy, merge or migration is authorized by this candidate.
