# Reproduce and independently review P07

Use Node24 (this run24.19.0), Python3 (3.12.14), Git2.52.0, OpenSSL3.5.7 and lockfile dependencies (esbuild0.25.12, Miniflare4.20260730.0). Tests need temporary files, subprocesses and loopback sockets for synthetic D1/mTLS/std-library Python only. No SDK/provider credentials, real owner grant or production network access are needed. Do not invoke release/deploy scripts or Actions.

From the review ZIP root (containing `p07-integration/` and original `p06-security-fixes/`):

```sh
cd p07-integration
sha256sum -c SHA256SUMS
cd core
npm ci --cache /tmp/gptmax-p07-npm-cache --ignore-scripts --no-audit --no-fund
node --test --test-concurrency=2 test/*.test.mjs
cd ../sdk-harness
npm ci --cache /tmp/gptmax-p07-npm-cache --ignore-scripts --no-audit --no-fund
node verify-package.mjs
python3 verify-source.py
python3 -O verify-source.py
PYTHONOPTIMIZE=1 python3 verify-source.py
node --test --test-concurrency=2 test/*.test.mjs
node smoke.mjs --contract-fixture /tmp/gptmax-p07-review-proof
node verify-proof.mjs /tmp/gptmax-p07-review-proof/p0-sdk-broker-fixture.json /tmp/gptmax-p07-review-proof/fixture-public-roots.json
cd ..
node tools/build-local.mjs
node tools/inventory.mjs
```

Run checksum verification **before** creating local dependencies/logs. `SHA256SUMS` covers the committed payload excluding itself; ZIP SHA256 and exact payload Git commit are recorded outside the ZIP to avoid self-reference. Compare the payload commit and verifier/pins to a separately trusted PR commit. Local test logs may contain absolute lab paths and fresh synthetic ids; byte-identical log reproduction is not expected. Sources and repeated local bundle bytes are pinned separately. P07 fixes esbuild absWorkingDir explicitly: the earlier same-directory build log is historical, while p07-build-portable and p07-build-from-core record the final portable helper.

`record.py NAME CWD COMMAND ...` captures exact argument arrays, exit codes, durations and log SHA256 under `evidence/`. Old intermediate failures remain labelled. The first default-sandbox run was stopped before producing test output; the successful PR13 run uses the same loopback-enabled permission needed by Miniflare. The original npm attempt failed because the default cache was unwritable; a `/tmp` cache succeeded. Neither failure is counted as PASS. No test was disabled to work around the environment.

## Negative reproductions

To reproduce confirmed defects, use a fresh temporary copy of `p06-security-fixes/core/`, install its locked dependencies and copy only the three `p07-*.test.mjs` files from P07 into its `test/`. Run those files: classifier tests and UPDATE OR REPLACE identity tests fail on unchanged PR13 bytes. Remove the temporary copy afterward. Run the same files against P07: all18 pass. Before/after logs are retained. Do not execute a historical SDK smoke command; all requested negative tests use local synthetic fixtures.

The source verifier independently reconstructs baseline79 → PR13 scoped patch → P07 scoped patch in a temporary directory and compares all90 files. Original `p06-security-fixes/tools/verify-source.py --baseline ../p07-integration/baseline` can also validate upstream PR13 in ordinary and optimized Python. `core.delta.patch` here is **PR13→P07 only**; it must not be applied directly to2df or stacked with older cumulative patches. The dormant workflow JSON remains test data and must never be registered/dispatched.

## Claude review focus

1. Pin Git/archive/source hashes and verify the partial-source boundary; inspect omitted-attestation and carried-artifact declarations.
2. Review INSERT and UPDATE OR REPLACE protections across PK/UNIQUE identities, especially approvals, host Store and owner transitions. Confirm allowed state changes and recovery imports remain valid.
3. Check NEW-3 safe large-history round-trip, secret detection and limit/invalid distinctions; check NEW-4 defaults, detached owner proofs and fixture promotion denial.
4. Review exact trigger-diagnostic classification and durable-write/unknown-readback tests. No error substring may authorize automatic retry.
5. Re-run395 available Core and70 harness checks, source substitution/optimized-Python checks, signed receipt proof and local repeat-build check. Compare all21 original PR13 test/fixture bytes; no old test is removed/skipped.
6. Keep full-Core acceptance and any real SDK/A1 activation blocked until the missing source and operational gates in CORE-RECOVERY.md and REMAINING-RISKS.md are independently closed.

## Exact remaining integration steps

Recover the original Core at the stated Git SHA; validate scope/ancestry/dependencies; apply only the two scoped deltas in order; execute the original full regression/build plus focused tests; independently review the resulting exact commit and source manifest; repin the harness to that accepted full Core commit without editing PR12; implement the documented trusted A1 adapter in its separate authorized workstream; prove owner-device/witness/audit/ingress/OS isolation before separately considering activation. This mission authorizes none of those production or real-execution steps.
