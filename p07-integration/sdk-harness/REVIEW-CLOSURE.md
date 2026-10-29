> Historical PR12 document retained for provenance; P07 status and pins are in README.md and source-pins.json.

# Source-verifier closure review — 2026-10-29

Same-author review of 51bfcf94eb65ab6d1071c217a4bbc41f9ef1b8c3;
this does not satisfy the independent-review gate.

Reproduction: set source-pins.json files to an empty object in an isolated copy
and run verify-source.py. It returned exit0/PASS_ARCHIVE_SOURCE_BYTES with
matched_candidate_files=0 and historical_sdk_lock=1, although no SDK lock was
compared. The Node package verifier already rejected an omitted runtime manifest.
This was incomplete evidence accepted by the standalone archive verifier, not
SDK activation or a bypass of Node's package byte checks.

The archive verifier now requires the exact reviewed set of63 runtime paths,
checks disk contents against that set and rejects runtime symlinks/non-files.
Its reviewed closure digest is SHA256 of sorted runtime paths joined by newline
without a trailing newline. This prevents deletion of both a source file and its
manifest entry from reducing the comparison scope. Expected Core, candidate
archive path/hash and embedded source-manifest hash are fixed in the verifier;
the historical SDK archive is also checked against its known hash. Changing the
Core or closure requires another explicit reviewed source change. Reported
counts come from completed comparisons and must be62 candidate files plus1
historically carried SDK lock.

Eight added regressions cover empty/partial manifest, removal of both file/pin,
extra import, symlink, alternate archive path, manifest digest substitution and
historical archive tampering. Every case runs normal Python, -O and
PYTHONOPTIMIZE=1; applicable cases also check rejection by Node verifyPackage.
Five earlier optimization/provenance regressions remain in the same test file.

This does not establish an external trust root: an independent reviewer still
must pin and review the verifier commit, source manifest and evidence hashes.
Runtime snapshots and owner/witness/audit gates remain unchanged. Earlier CLI
proof remains historical fixture evidence. No new CLI/SDK execution is claimed.
Real owner-device, external witness, OS sandbox and end-to-end SDK execution are
NOT_VERIFIED. SECURITY_HOLD remains; no Actions, production or merge is run.
