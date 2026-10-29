# P0.6 — fixes for Claude NEW-1 / NEW-3 / NEW-4

This change corrects three defects in the existing PR #11 Core runtime closure. It does not activate a release or SDK. Lab branch base is exact PR #11 HEAD `6752f88364a8719c3ca9532b5682211b8279992b`; PR #12 remains `a51d4d0136b9dd147fbde2b36f1ddb7256cf3d8e`, a descendant of that base. All existing Lab paths, workflows and the two original PR branches are unchanged. Only this new `p06-security-fixes/` namespace is added.

**Source boundary:** the author-referenced Core is `eafd75c9243c12657255564cabdf3642b0ac8dbe`. Its complete Git tree and the original Claude markdown were not available in this environment. Implementation follows the three detailed findings supplied by the owner. The runtime starts from the byte-verified 79-file current PR archive, retaining its explicit fail-closed owner-attestation privacy stub. This is an 87-file corrected source derivative, not a fabricated descendant commit of an unavailable Core object. The complete 559-test regression remains BLOCKED; all 199 original tests actually present in the closure are retained and run, with 178 new checks. Do not merge or claim full Core acceptance until the complete source is obtained and retested.

## Concrete corrections

| Finding | Corrected behavior | Evidence |
|---|---|---|
| NEW-1 | Candidate `0005_replace_guards.sql` checks PK and every UNIQUE conflict before replacement of immutable revisions/proposals/changes/events/receipts. Approval identities get duplicate-insert guards while legal `used_at` transitions remain allowed. Authority execution fences check both capability and execution identity. Host entries/events/spent/results/restore-request identities are guarded. Existing owner decision/proof/start guards are retained. | `test/p06-immutability.test.mjs`; actual PK/index/trigger inventory for native SQLite and Miniflare/D1 in `evidence/immutability-inventory.json`. Host `recursive_triggers=ON` is defense in depth; tests deliberately turn it OFF and still reject REPLACE. Ordinary inserts and all existing crash/replay/recovery tests pass. |
| NEW-3 | Long-token count no longer means a secret. Bounded serialization, depth/node limits and a character-work budget produce explicit safe/secret/invalid/limit results. Existing history distinguishes known-secret 403, resource-limit 413 and malformed-input 400. Admission remains fail-closed. Known formats/context, Unicode, split-Base64 and bounded URL/Base64 composition are scanned. | `test/p06-history.test.mjs`: 510 SQL-gated synthetic commits, export and isolated restore; thousands of SHA256/UUID/idempotency tokens; known synthetic secret in large export/restore; encoded/split tokens; oversized and cyclic inputs. Restore rotates the epoch and restores no CSRF sessions. |
| NEW-4 | Independent authorization defaults to true for v1 and SDK profiles. Unsigned execution requires both explicit `syntheticFixture:true` and `requireIndependentAuthorization:false`, exact synthetic actor/project, and a null or `contract_fixture` profile. An SDK profile with its activation flag off is rejected. Trust-mode properties and the nested execution profile are immutable; mutation cannot downgrade/promote an existing instance. | `test/p06-owner-default.test.mjs` and retained owner/witness/receipt tests: unsigned/default, wrong key, stale/revoked decision, mismatched profile, SDK fixture promotion and flag mutations denied. Independent v1 intent is supported. Existing nonce, TTL, intent/hash binding, replay, key separation and revocation checks remain intact. |

The unsigned fixture operation remains the exact signed synthetic public-text hash scope, with zero provider/network/cost budget and no private memory export. Transport fixtures listen on loopback. Trusted application code/OS operators remain outside this boundary; the fixture flags are not an OS sandbox. Generated test keys are never evidence of a real person's independent confirmation.

## Validation actually performed

- Final unchanged-source negative set: **178 tests, 103 pass / 75 fail**, with failures reproducing the requested defects and parent-test failures. This is not 75 distinct vulnerabilities.
- Final corrected available regression: **377/377 pass, zero skip**, consisting of 178 new tests/subtests and all 199 original available tests.
- Intermediate failures and an interrupted early run are retained under `evidence/`; only `available-regression-final-pass.log` is the final corrected result.
- Scoped delta applied to all 79 exact available base files, then every patched byte compared with the corrected source. Both normal and optimized Python verifier runs pass.
- Two local in-memory esbuild Worker bundles are byte-identical. This does not reproduce the original full Core release build or change its release identity.
- Node/Python/lock dependencies are documented in the evidence. Tests use local Miniflare/D1, SQLite, loopback mTLS and explicitly non-SDK Python fixtures. No real SDK, provider, LLM, Actions dispatch or production action occurred.

The known author-reported **559/559** remains historical. Missing tests were neither recovered nor silently replaced with old native tests. No available original test was deleted/skipped; profile-mutation tests were strengthened/adapted to the new immutable configuration and fixtures explicitly opt into the synthetic exception. See `evidence/runs.json`.

## Reproduce locally

Use Node 24 (`node:sqlite`), Python 3, Git and OpenSSL, with permission for temporary files/localhost test sockets.

```sh
cd core
npm ci --ignore-scripts --no-audit --no-fund
cd ..
node tools/run-tests.mjs --targeted
node tools/run-tests.mjs
node tools/build-local.mjs
node tools/inventory.mjs
python tools/verify-source.py --baseline /path/to/original-79-file-candidate
python -O tools/verify-source.py --baseline /path/to/original-79-file-candidate
```

Use the `baseline/` directory in the standalone review ZIP for the last two commands. `core.delta.patch` applies to the available eafd-referenced bytes, not to the historical 2df base. Do not stack the older cumulative patches. Two unchanged carried dependencies (the SDK lock and dormant workflow test fixture) are documented separately in `carried-source.json`; their presence is not proof of the full Core Git tree. Do not use the original `npm test`/release scripts as a full-Core result for this partial source export.

## Acceptance and operational boundary

No production deployment/migration, merge, GitHub Actions dispatch, real user grant, account/key/service change or paid API call is authorized/performed. SQL migration 0005 exists only as candidate code and was applied only to temporary synthetic test databases. Native SQL triggers protect ordinary SQL writes; a DDL administrator can remove them. No exactly-once external-effect guarantee is made.

Remaining gates/risks are in [REMAINING-RISKS.md](REMAINING-RISKS.md). Reviewer instructions are in [CLAUDE-REACCEPTANCE.md](CLAUDE-REACCEPTANCE.md). The future PR #12 compatibility update is described in [SDK-HARNESS-NEXT.md](SDK-HARNESS-NEXT.md); it is not performed here.
