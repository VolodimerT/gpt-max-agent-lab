> Historical PR12 document retained for provenance; P07 status and pins are in README.md and source-pins.json.

# Fixture-only compatibility with Core eafd75c

Base: PR #11 HEAD 6752f88364a8719c3ca9532b5682211b8279992b.
Target: eafd75c9243c12657255564cabdf3642b0ac8dbe.
Previous target: b2a40653b86983bc3bfa0b0829eea250abbbe9f5.

The candidate archive committed at that exact Lab HEAD is the available source
authority. Its SHA-256 is
0c251edc82aa39fb3c5b2884a200e021817943a2c6627bda5f36b4d4b3d3a468.
`python verify-source.py` checks the archive, its manifest and 62 runtime files
against the archive's candidate bytes. It also checks the one SDK requirements
lock against the historical harness archive: the newer archive omits that lock.
This is archive-based provenance, not an independent checkout of the Core repo.
The owner release attestation remains the same explicit fail-closed derivative;
its original bytes are omitted and are not audited here.

Only three existing runtime snapshots change: worker/index.js, sources.mjs and
write-failure.mjs. The shared classifier adds source_head_changed as a known409
denial; source prepare/commit/approval transport faults become phase-specific503
with status_readback_only_no_automatic_write_retry. Exact durable readback can
reconcile a lost acknowledgement. Unknown readback/receipt outcomes never permit
an automatic write retry. MCP retains HTTP200 tool-error handling; an audit
failure returns503 and preserves the previously computed retry policy.

The source-import schema, source-write fault fixture and its13 exact Core tests
are added to the runtime solely for local regression coverage. Existing public
API shapes, v2 capability/receipt contract, owner challenge/decision/start,
witness request/consume, audit signatures/checkpoints, scope, CSRF, epoch and
atomic approval gates are byte-identical to the candidate archive and previous
harness. No protected-execution runtime implementation is modified.

New integration checks revoke owner permission before submission and during
witness consumption, and lose a witness acknowledgement. Each must prevent a
child start; submission replay after the unknown witness outcome cannot start a
child. Existing replay, signature/audit corruption, source-byte tampering,
extra imports, symlink rejection, SDK relabelling and mandatory gate tests remain.
Explicit stale b2 and downgrade base pins must fail package verification.

Source manifest and verification.json describe this package. Evidence contains
local logs and a separate CLI fixture proof/public-roots pair; all roots are
synthetic and host-generated. No run/job readback is fabricated or presented as
GitHub Actions evidence. Historical Core regression totals are not new evidence.

The next gate is independent exact-source review of this branch's commit,
source-pins.json digest, candidate archive provenance (including the carried SDK
lock and omitted owner attestation), and local evidence hashes. SECURITY_HOLD
stays in force. Real owner-device custody, an external witness, OS sandbox and
end-to-end SDK execution remain unverified. Any later SDK activation requires a
separate reviewed source change, exact owner/job authorization, fresh quota and
blocked paid overages, and exact registered source/workflow hashes. This PR
authorizes no workflow registration or job. PR10 workflow remains on hold.
