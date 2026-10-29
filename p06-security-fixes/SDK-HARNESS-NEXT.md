# Follow-up SDK harness update — not performed by P0.6

PR #12 stays unchanged at `a51d4d0136b9dd147fbde2b36f1ddb7256cf3d8e`. Its Core eafd pin describes the prior candidate, not this corrected derivative. Its independent review and SECURITY_HOLD remain in force.

After independent acceptance and availability of the full corrected Core Git tree:

1. Create a separate harness compatibility branch from the then-verified PR #12 head. Record ancestry and pin the accepted corrected Core commit; do not relabel old evidence or overwrite PR #12.
2. Repack the touched runtime files: `core.mjs`, `store.mjs`, `recovery.mjs`, `owner-confirmation.mjs`, `authority-fence.mjs`, `data-guard.mjs`, `p31.mjs`; add candidate-only `0005_replace_guards.sql` and updated synthetic fixture schemas. Preserve SDK runner and requirements pins unless separately reviewed.
3. Keep programmatic/CLI SDK activation denied. Default independent authorization is true. Explicit unsigned tests require both `syntheticFixture:true` and `requireIndependentAuthorization:false`, exact synthetic actor/project, and no SDK profile other than `contract_fixture`. Fixtures that exercise owner/witness evidence continue to require independent authorization.
4. Regenerate the harness's exact required-path closure, source/archive hashes and reviewed verifiers. Include the migration; extend verifier closure deliberately rather than removing required paths to obtain PASS. Retain the explicit owner-attestation privacy derivative.
5. Run local fixture tests, source substitution/empty-manifest tests, normal and optimized Python verifiers, package checks and new P0.6 regressions. Capture failures and successes. No real SDK, model/provider, owner-device or external-witness attestation follows from these fixtures.
6. Request a fresh independent review of that separate branch. Any later workflow registration, Actions dispatch or real SDK activation needs separate owner authorization and quota checks. None is authorized/performed here.
