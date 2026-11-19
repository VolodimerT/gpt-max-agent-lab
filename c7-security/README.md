# C7 Broker LAB dependency refresh

Base: PR #31 at 2083a1afeffcfd1d42da5445cca747d80eacb57d. Scope: the installed outer package under sdk-broker-smoke. The inner runtime/package.json and runtime/package-lock.json are source-pinned historical Core files, do not have a separate install in the Broker workflow, and remain byte-identical. They retain their historical risk if someone installs them separately. sdk-broker-v2 and sdk-transport-review source are unchanged.

## Changes and advisories

| Dependency path | Before | After |
|---|---|---|
| Miniflare to sharp and native image dependencies | 0.35.2 | 0.35.5 |
| Miniflare to Undici | 7.28.0 | 7.30.1 |
| drizzle-kit to legacy loader to core-utils to esbuild | 0.18.20 | 0.25.12, shared with the existing direct pin |

Miniflare 4.20260730.0, drizzle-kit 0.31.10 and the legacy loader remain installed. The three exact npm overrides use registry-distributed versions. The lock records resolved tarballs and integrity hashes, including sharp native platform artifacts. npm also resolved tslib 2.9.1 for the optional native-support dependency range. No major package update or automated forced fix was used.

The existing lock retained an invalid esbuild 0.18.20 node even after the override. An intermediate audit still found four moderate nodes and npm ls rejected the old resolution. Regenerating the stale nested subtree resolved it to the existing 0.25.12 build without removing the loader. The final install and npm ls both exited zero.

The public audit changed from exit 1 with seven affected graph nodes (three high and four moderate) to exit 0 with zero advisories in the installed graph. See ADVISORIES.md for the direct advisory IDs and affected ranges, and evidence/dependency-graph-comparison.json for effective before/after paths and integrity values. In the after graph, core-utils uses the root esbuild node via its scoped override.

For applicability, esbuild's advisory requires its development server. The Broker test uses transforms, without exposing that server. Sharp is installed by Miniflare and can decode images, though the signed Broker path exercises D1 and does not process user-supplied images. Undici remains an actual HTTP implementation in the Miniflare environment. Its advisories cover conditional HTTP interceptors and caches, TLS/agent handling, redirects, compressed responses, and WebSocket/EventSource clients. Dependency presence is confirmed. The isolated fixture run does not establish reachability through production or exercise hostile input paths. The remediation removes the affected versions from the installed graph instead of relying on those reachability assumptions.

## Verified behavior

Node 24.22.1, npm 11.9.0 and Linux amd64. The native PNG, loopback HTTP client and legacy TypeScript transform compatibility probe passed. Its initial version failed because sharp no longer exports its package.json. The final probe reads the version from sharp's public API. All 58 existing Broker and transport verifier JS cases passed. They cover fixture D1/mTLS signed receipts, source-bound proof readback, identity/replay rejection and default-off/unauthorized dispatch. The fixture uses synthetic credentials and makes no real provider call or owner grant. No protected Broker SDK run was authorized.

Engine 126, Android Control 36, Hub 12, legacy policy 62 and actual pinned offline Agents SDK 16 passed. Optimized rounds repeat existing cases. The 15-command Engine validator met all expected exit codes. No Docker stack acceptance was run for this SHA. Work's Docker results on another SHA must retain their own source attribution.

The outer package manifest and SHA256SUMS were refreshed for package.json and package-lock.json. Both SHA-256 and Git blob verification passed. Runtime source, protocol signing code, verifier, workflow candidate, historical evidence and inner Core pins are byte-identical. Any consent or evidence tied to an earlier registered commit/tree or package manifest is stale for this candidate. Keep the old receipts against their original reviewed hashes. A future authorized run requires independent review of the new commit/tree, outer manifest and actual workflow pin. SECURITY_HOLD remains active.

## Reproduce

From the isolated C7 checkout on a loopback-capable Linux host:

    npm ci --prefix sdk-broker-smoke --ignore-scripts --no-audit --no-fund
    npm ls --prefix sdk-broker-smoke --all
    npm audit --prefix sdk-broker-smoke --package-lock-only
    (cd sdk-broker-smoke && sha256sum -c SHA256SUMS)
    node sdk-broker-smoke/verify-package.mjs
    node c7-security/dependency-probe.mjs
    node --test --test-reporter=tap sdk-broker-smoke/test/preparation.test.mjs sdk-transport-review/verify-job.test.mjs
    make -C infra/ai-hub regression
    make -C infra/ai-hub unit
    python -B -m unittest discover -s ci -v
    /prepared/sdk/bin/python -B agent-engine-a1/validate.py --sdk-root /prepared/official-sdk --output /new/evidence
    (cd c7-security && sha256sum -c SHA256SUMS)

The exact SHA and results should be checked again after integrating with later PR #31 changes. No merge, GitHub workflow dispatch, production changes or provider use is part of C7.
