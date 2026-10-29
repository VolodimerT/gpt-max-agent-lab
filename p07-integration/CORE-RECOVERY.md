# Core recovery: inspected sources and remaining blocker

Status: **FULL_REGRESSION_BLOCKED**. No complete original Core `eafd75c9243c12657255564cabdf3642b0ac8dbe` was found in the inspected authorized sources.

- Initial `/workspace`, shared downloads, scratch and library directories had no source checkout/artifacts. Lab was cloned with all advertised branches/history; its Git object database does not contain the Core commit. GitHub commit lookup returns422 for that SHA in Lab, Sefirot, v30-telegram-, and the two small historical repositories; betting-ai is empty (409). The connector's accessible repository listing was exhausted for this owner. This does not prove the object cannot exist in another unavailable provider/repository.
- The five PR11 review archives contain partial snapshots/harness packages (106/110/115/74/118 ZIP entries), not original Core Git history or a complete original test tree. Exact paths/hashes/counts are recorded in `evidence/source-report.log`. The latest archive contains79 candidate files and35 complementary Site31 Worker/schema files plus metadata. The complementary snapshot is a different source authority, not a substitute for missing candidate tests.
- Read-only Sites metadata exposed GPT MAX Android P1 saved versions; none points to the target Core SHA. Those artifacts have5–11 files, rather than a complete Core checkout. No source write credential was created, and no Site version, runtime data, environment variable, deployment or access setting was changed. Sanitized commit metadata is in `evidence/source-discovery.json`; unrelated archives were not downloaded.
- PR13's source has87 files. It explicitly carries the historical SDK requirements lock and dormant workflow fixture and replaces the omitted original owner release attestation with a fail-closed privacy stub. These are preserved and explicitly identified; the omitted attestation has not been audited.

## Known missing material

At minimum, the available package lacks `scripts/build.sh`, `scripts/verify-release.mjs` and the original npm-test entrypoints `test/native.test.mjs`, `test/p31.test.mjs`, `test/search.test.mjs`, `test/source-plan.test.mjs`, `test/sources.test.mjs`, `test/context.test.mjs`, `test/next-steps.test.mjs`, `test/evidence.test.mjs`, `test/max-ui.test.mjs`, `test/release-gate.test.mjs`. Their dependencies/fixtures and other tests from the historical559-test run are also unavailable. The complete missing-path list cannot be truthfully enumerated without the original tree manifest. The original Claude findings markdown is also unavailable; supplied NEW-1/3/4 descriptions and PR13 source/tests were used, not a fabricated original report.

The full Git commit/tree, source history, complete dependency/build inputs, full test set and original build/release provenance are required before full acceptance. Real production configuration, secrets, owner memory and DB dumps are neither required nor requested.

## Owner-side reproducible recovery

Run in the **actual original Core repository**, not this derivative:

```sh
CORE_SHA=eafd75c9243c12657255564cabdf3642b0ac8dbe
git cat-file -t "$CORE_SHA"
git show --no-patch --format=fuller "$CORE_SHA"
git ls-tree -r "$CORE_SHA" > /safe/private/core-eafd75c-tree.txt
git archive --format=tar "$CORE_SHA" > /safe/private/core-eafd75c-source.tar
git bundle create /safe/private/core-history.bundle --all
sha256sum /safe/private/core-eafd75c-source.tar /safe/private/core-history.bundle /safe/private/core-eafd75c-tree.txt
```

Use existing owner-approved private source transfer; screen the bundle/history and archive for secrets/personal data before transfer. Keep original sensitive release attestation outside the Claude ZIP, identify exclusions by hash, and do not label a privacy derivative byte-identical to that file. No provider credential, production export or deployment is needed.

After exact Git recovery, create a new detached isolated worktree at the verified SHA. Compare the79 available base files, check/apply PR13's **scoped** delta once, then P07's delta once. Copy the two carried dependencies only if independently confirmed against the recovered tree; resolve any mismatch as a blocker, not guessed code. Run the original full test/build scripts and focused regressions, preserving all original tests. Record resulting Git/source and log hashes. Do not stack the historical cumulative delta based at2df6394.
