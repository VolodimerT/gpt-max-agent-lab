# GPT MAX 2.0 LAB release acceptance

The candidate starts from PR #30 at `3960044c85805a9fff423a8611bc63bf6d05505e`. PR #23 is its base and #22 is an ancestor. #24–26 and #29 are included by ancestry. The two files changed by #27 match the PR #30 blobs. #28 was tested separately at `9b5a06ade4498466370624778de03b70e814baf3`. GitHub returned no combined-status checks for PR #30. Local runs and their receipts are the basis for acceptance.

## Fixed defects

- Canonical Runtime checks source freshness after recording tool intent and before dispatch. Cancellation or revocation before dispatch no longer leaves a falsely indeterminate write. Cancellation after dispatch preserves the uncertain-effect fence. Three failing cases and one negative control now pass.
- PostgreSQL Hub uses the database clock for approval issuance and expiry after acquiring the mission row. Three failing real PostgreSQL cases covered an API clock skew, a worker clock skew, and approval TTL consumed during lock contention.
- An interrupted planner left a RESERVED row occupying capacity indefinitely. The worker now quarantines up to twenty reservations older than two minutes per sweep with SKIP LOCKED. The audit row and quarantine commit together. The idempotency key remains bound to the original mission. The same replay won’t create a second journal, and the existing state guard fences a late planner.

## Staging scope

The scope is the existing synthetic LAB with loopback HTTPS, explicit LAB approval, fixture tools, and protected dispatch disabled. Use the exact reviewed commit and run `sh scripts/prepare-wheels.sh` followed by `sh scripts/ci-lab.sh /new/private/config /new/evidence` in `infra/ai-hub` on a Docker daemon with enough storage. The stack suite disposes of its stopped worker between tests. The restore drill disposes of source containers after backup, retaining named volumes. The tests require a newly provisioned synthetic project.

## W5 and Core

The Lab object store lacks the original Core object `eafd75c9243c12657255564cabdf3642b0ac8dbe`. PR #16 describes the available derivative. The complete original test tree and release provenance are still missing. SECURITY_HOLD remains active.

PR #30 reports that the 18 recovered SQLite events matched the prefixes of the 26- and 23-event archived traces under the saved anchors. The five ZIPs tracked by this checkout lack the original WALs and those archival export directories. Run `python -B a41-remediation/anchor_probes.py --output /new/evidence` for controlled rollback, commit-window and stale-reader checks. When the original W5 archive is available, hash it, examine DB/WAL copies together, compare event sequences and hashes to the full exports, and run the archived verifier against unchanged anchors. The original root cause is unresolved.

## Android, MCP and n8n

The existing loopback browser host serves /agent and /max. Chromium checks explicit approval, default-off, synthetic execution, refresh, cancel, offline/reconnect, request replay, CSRF/ACL and text-only output. Separately, the Compose HTTPS Hub can complete a mission using PostgreSQL and the canonical worker and return verified Project Memory.

APK configuration requires an existing Android client or wrapper, the Android SDK and a trusted test ingress. For an Android debug build use a debug-only loopback address via an operator-established ADB reverse mapping. Keep release cleartext disabled and allowlist the exact HTTPS origin. Keep account credentials outside the APK. On-device acceptance checks both routes, rotation, font scaling, foreground restoration, expired approval, duplicate Run, cancellation, wrong account, certificate rejection and offline status. Capture the build SHA, device/API level and outcome hashes. Physical Android and signed APK remain pending.

The proposed MCP allowlist starts with mission status by bound project and mission ID. Add Project Memory search only as its own read scope. Resolve actor on the server, enforce project ACL and revocation, validate bounded inputs, and append metadata-only receipts. Registry registration and protected dispatch remain pending.

The proposed n8n workflow starts with a manual trigger, takes a mission ID, reads the matching status on a fixed allowlisted host/project, and emits a local summary. Keep it disabled until reviewed, deny redirects, restrict nodes to reads, and keep credentials in the orchestrator secret store. There is no live workflow acceptance or activation.

## Results matrix

| Check | Result | Local evidence under `delivery/` |
|---|---|---|
| Canonical engine, including GitHub-tool contracts | PASS 126, also 126 under optimization | `engine.log`, `engine-optimized.log` |
| Real pinned SDK with ScriptedModel | PASS 16 | `sdk.log`, `engine-validation.json` |
| Android Control Python | PASS 36 | `python-regression.log` |
| Hub units and legacy Python policy | PASS 12 + 62 | `hub-unit.log`, `legacy.log` |
| Real PostgreSQL 17.11 | PASS 12 | `postgres.log`, `postgres-receipt.json` |
| Real managed Chromium mobile viewport | PASS 4 scripts, physical device pending | browser logs and PNGs |
| W5 controlled cases | PASS 5 clean cycles, 3 fault cases, original W5 root cause BLOCKED | `anchor-probes.json` |
| Public advisory DB | PASS 39 SDK and 3 Hub pins, zero reported advisories | `audit-sdk.json`, `audit-hub.json` |
| Separate #28 Langfuse | PASS 8 unit and 1 actual offline SDK in-memory export, cloud pending | `langfuse-unit.log`, `langfuse-sdk.log` |
| Standalone approved GitHub GET transport | PASS two actual requests and verified receipts | `github-read.json` |
| Legacy Broker JS checks | Transport verifier PASS, smoke suite failed during runner execution and remains unaccepted | `broker.log` |
| Compose and full 22 tests on exact base #30 | PASS, including full restore | `docker-baseline.json`, `docker-baseline-stack.log`, `docker-baseline-restore.json` |
| Final container build and Mission Control API | PASS pinned build and actual HTTPS mission, 16 calls, VERIFIED result and memory | `docker-build.log`, `docker-e2e.json` |
| Final 22 stack tests | BLOCKED by ENOSPC on 8 GiB VFS host, observed suite exit 1 | `docker-final-retry.log`, `docker-final-third.log`, `docker-enospc.log` |
| Final sequential Docker restore | PASS corruption rejection and clean restore. Two canonical snapshots verified. One intact Hub result verified. The deliberately forged projection remained rejected after interrupted cleanup. | `backup.log`, `corrupt.log`, `restore.log`, `final-check.log` |

264 passed candidate Python cases across Engine, SDK, Control, Hub, legacy and native PostgreSQL. Optimized reruns and baseline Docker cases are separate evidence. The separate Langfuse branch adds nine verified cases. Earlier failed runs and the mismatched injected projection were retained.

**Staging: CONDITIONAL** for isolated synthetic acceptance. The final 22-case container suite must pass on a host with enough VFS storage before promotion. **Production: BLOCKED** on original Core, W5 root cause and protected authority acceptance. No production state or security hold was changed. APK signing, MCP registration and active n8n are outside the demonstrated staging scope.
