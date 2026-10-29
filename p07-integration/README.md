# GPT MAX — P0.7 Core Integration Readiness

**FULL_REGRESSION_BLOCKED. Full original Core was not recovered. SECURITY_HOLD remains.**

This independent engineering pass starts at exact PR13 `fe994e698fe508b99eb9cb24e144d5d4ff5bdafc`. All additions are isolated under `p07-integration/`; PR11, PR12, PR13, A1 and production are unchanged. `core/` is a **90-file corrected archive derivative**, never an original/full Core checkout or a descendant Core commit.

| Result | Evidence |
|---|---|
| Exact PR13 available source/delta verified | Python and Python `-O`; `evidence/pr13-source*.log` |
| Independent PR13 available regression | **377/377**, zero skip; `evidence/pr13-available-regression-network.log` |
| P07 corrected available regression | **395/395**, zero skip; `evidence/p07-available-regression-final.*` |
| Old tests retained | All **21** PR13 test/fixture files byte-identical; three additional test files; `evidence/source-report.log` |
| Fixture-only harness | **70/70**, zero skip; `evidence/harness-tests.*`; fresh CLI/public proof in `evidence/fresh-cli-proof/` |
| Source pipeline | Archive → exact PR13 delta → P07 delta → all 90 runtime files; normal Python, `-O`, `PYTHONOPTIMIZE=1`, Node package verification |
| Reproducible local build | Byte-identical in-memory esbuild bundles from package root and core/; SHA256 `1bbf22af8290e2fde085f18b9a1275dac3b9ca1e2016d46e11c1566868e34298`, 389753 bytes |
| Complete Core regression / original release build | **BLOCKED**: exact Core Git object, complete tests and build scripts unavailable |

The 395 checks are the retained 377 plus 18 new checks; totals from successive runs must not be summed. They are synthetic local tests, not real owner/device, external-service or SDK assurance.

## Reproduced defects closed here

1. **UPDATE OR REPLACE bypass remains after PR13 INSERT guards.** Approval request-id collision deleted an existing memory/source approval in native SQLite and Miniflare/D1 with recursive triggers off. The same class deleted host Store entries through mutable identities and owner decisions through a permitted transition to a conflicting capability id. Before/after logs demonstrate row count falling from two to one before correction. Guards now preserve identities/bindings and reject conflicting transitions. Ordinary INSERT, Store state updates, approval consumption, owner consumption/revocation, recovery and original tests continue to pass.
2. **Ambiguous write outcomes misclassified as409.** Adapter messages containing `constraint`, `UNIQUE`, `immutable_` or an embedded known denial could produce a permanent-denial classification after a possible commit. Only exact known trigger diagnostics (including observed D1 extended constraint formatting) now establish409. Unknown outcomes remain503 with `status_readback_only_no_automatic_write_retry`. Tests also prove a durable write with lost acknowledgement/unavailable readback occurs once. No DB text is returned to callers.

NEW-3 large safe-history export/restore and secret blocking, and NEW-4 mandatory independent owner authorization / fixture confinement pass the retained tests. They remain limited by heuristic scanning and synthetic trust roots. See [REMAINING-RISKS.md](REMAINING-RISKS.md).

## Sources and handoff

| Source | Exact identity |
|---|---|
| Lab PR11 / archive authority | `6752f88364a8719c3ca9532b5682211b8279992b` |
| PR12 harness import | `a51d4d0136b9dd147fbde2b36f1ddb7256cf3d8e` |
| PR13 upstream derivative | `fe994e698fe508b99eb9cb24e144d5d4ff5bdafc` |
| Referenced Core, **not verified as Git object** | `eafd75c9243c12657255564cabdf3642b0ac8dbe` |
| PR11 candidate archive SHA256 | `0c251edc82aa39fb3c5b2884a200e021817943a2c6627bda5f36b4d4b3d3a468` |
| P07 source-map fingerprint SHA256 | `869b64065856bff03ee417c14dc0f9841b7cbab3a11e9476ef8e0c28349730fc` |

Source-map fingerprints hash sorted path→SHA256 JSON (UTF-8, compact separators). They are not Git commit ids. Exact per-file hashes and scoped delta are in `source-pins.json` and `core.delta.patch`.

[CORE-RECOVERY.md](CORE-RECOVERY.md) identifies missing source and owner recovery commands. [SDK-COMPATIBILITY.md](SDK-COMPATIBILITY.md) maps PR12 changes. [A1-INTEGRATION-CONTRACT.md](A1-INTEGRATION-CONTRACT.md) defines the future connection boundary. [REPRODUCE.md](REPRODUCE.md) explains local verification and Claude review. No second planner/runtime or A1 adapter was created.
