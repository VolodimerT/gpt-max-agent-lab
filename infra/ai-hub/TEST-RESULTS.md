# H1 actual engineering acceptance — 2026-11-03

**LAB_DEPLOYMENT_KIT_PASS. PRODUCTION_MIGRATION_BLOCKED.** No production deploy/migration, merge, Actions registration/dispatch, paid API, real owner grant, protected Broker activation or external tool write occurred. All tasks/backups in H1 QA are synthetic. Full production Core/W2 and W5 acceptance remain unresolved.

Source base PR22: `186b3052a9bbf2050d907edbf46338507a69c9e7`. Runtime/control/infra implementation checkpoint: `5eb097a5ea15f7129a2983056eb23180fceb4342`, followed by the metrics isolation fix (`5f2f8fc`, full SHA in source manifest). Packaging/report commits add no Engine/Core code. Existing `agent-engine-a1/`, `.github/workflows/`, Core and Broker source have no diff against base. Only existing A3 `lab_executor.py` gets the bounded pre-execution wait and two added tests. No original test is deleted, skipped or disabled.

## Unique tests and actual results

| Suite | Unique tests | Result / evidence |
|---|---:|---|
| Canonical Engine/A2 | 122 | PASS; final `ci-delivery/regression.log`; same122 `-O` in `engine-validation/tests-optimized.log` |
| Existing pinned official Agents SDK | 16 | PASS, actual ScriptedModel; `engine-validation/tests-sdk.log`; SDK0.24.0 / `0dc4cf152bff1f50bdc0e41f28808563406545b2` |
| Android Control/C5 + H1 entry fix | 36 | PASS, original34+2; `ci-delivery/regression.log`, same36 optimized in `control-tests-h1-optimized.log` |
| Legacy policy/bridge/lifecycle verifier | 62 | PASS; `legacy-policy-tests.log`; fixtures are format/policy checks, not protected SDK execution |
| H1 policy/archive safety | 9 | PASS normal and `-O`; `ci-delivery/unit.log` |
| Real H1 Docker/TLS/API/SQL/worker faults | 22 | PASS; `ci-delivery/stack.log`, commands/exit codes in `ci-delivery/stack/commands.json` |

**267 distinct unittest cases**: existing234 +33 added (2 Control,9 H1 unit,22 stack). Repeated runs/optimized variants are not extra unique tests. Original172 Engine/Control/SDK cases are retained, along with62 older policy cases. This count is not independent security proof and does not include missing production Core's historical559 tests.

Separate real restore drill: **PASS**, not counted as more unittest cases. Backup of quiesced PostgreSQL + entire canonical task/anchor tree was restored into new empty named volumes in another Compose project. Two restored completed reports were reverified with the canonical Verifier and matched stored result hashes. QUEUED became `BLOCKED` with nonce/approval removed; a claimed identity stayed `RECOVERY_REQUIRED:true`; no job could be claimed automatically. A second restore into nonempty target exited2 as required. See `ci-delivery/restore/restore-receipt.json`; only hashes/receipts are packaged, never the dump/TAR.

Final local CI wrapper exited **0**, all7 recorded phases exited0: unit, regression, Compose config, offline build, health-checked startup, stack acceptance, restore drill. Actual argument lists, timestamps and log hashes: `ci-delivery/commands.json`. Expected failure subprocesses (e.g. crash87, app-role DELETE denial1, restore refusal2) are recorded with their actual exit code, not hidden or treated as overall success without assertions.

Existing15-command pinned Engine validator passed, including8 canonical demos, export verifiers and SDK tests. See `engine-validation/commands.json` and `engine-validation-driver.log`. Generated demo DB/anchor directories are deliberately excluded from review/Git; the source CLI regenerates them. Physical Android, public VPS ingress, paid/live provider execution, protected Core/Broker and original559-test full Core regression are **NOT_RUN/BLOCKED**, not PASS.

## Confirmed fixes and negative evidence

| Issue | Reproduction / fix | Regression |
|---|---|---|
| A3 startup read-lock contention | Base child exited1 with `executor_busy` before any Runtime event (`control-lock-baseline.log`). Existing helper now waits <=5s only before entry; after first event no retry. Canonical Runtime/lock verifier unchanged. | `test_status_reader_cannot_kill_new_lab_writer`, `test_no_retry_after_runtime_boundary` |
| Cancel between claim and first step | Durable claim followed by owner cancel previously risked treating anchored CANCELLED as execution failure. Accept canonical cancellation without calling Run;0 calls. | stack18 |
| Cancel of uncertain/recovery job | Revoke confirmation and record cancel request while preserving honest RECOVERY_REQUIRED/QUARANTINED; never claim an uncertain action was undone. | stack19 |
| Source/adapter drift | Bind Engine and H1 code pins; deny new approval/Run, retain authorized Cancel. | stack6,20 |
| Restored stale authority | Explicit restore clears nonce/expiry, blocks queued jobs, fences running/spent identities. No trusted-anchor rewrite. | actual restore drill |
| False VERIFIED from DB projection | GET completed result is compared against a fresh canonical snapshot/Verifier; forged DB-only result gets409 `evidence_integrity`. | stack21 |
| Cross-project metrics | Counters restricted to authenticated actor+lab project; another project's job cannot change them. | stack22 |

Stack1–17 also cover trusted local TLS, ACL/ownership, CSRF intent/origin, default-off profiles, four concurrent duplicate plan requests, Run replay, stale revisions, approval expiry at API and worker, synthetic credential denial *before* DB insert, Redis outage without lost work, DB outage returning503, actual process exit87 after claim without auto-replay, revoked actor, API restart/refresh, disconnected provider/cost cap and least-privilege immutable audit/intent checks. `lab-execution-trace.json` contains minimized actual fixture operation receipts/provenance/audit and usage, not model/user data.

## Preserved failed attempts / limits

Initial Control34 runs failed in cancellation/startup and explicit recovery. Those logs are retained. The deterministic reader-lock probe confirms a pre-execution failure class; raw child traces from the original intermittent failures were unavailable, so their exact individual causes are not asserted. This fix is **not** a claim to solving W5 lost committed-tail/anchor mismatch.

Initial package download failed TLS trust (exit1, tool output); retry used the managed CA with verification enabled. Build CLI initially rejected `--network` (exit1, `build-initial.log`); network isolation moved into Compose. Early startup failures exposed unquoted tmpfs options, non-root bind-file permissions/stale mount inodes, Caddy's unnecessary low-port file capability and an unsupported BusyBox TLS-health option. Logs remain in `start-*`, `build-*`, `initial-*` and intermediate directories. Final probes separately validate HTTPS with the actual local CA, and internal HTTP health uses no proxy. No `--insecure`/TLS-verification bypass was introduced.

First restore failed because UID10001 could not read host0700/0600 backup files. Fixed with a temporary read-only staging mount under a private0700 host parent, without weakening original backup permissions or granting runtime DAC/root privileges. Its failure is in `initial-restore/restore.sh.log`; final actual empty-target restore passes.

One intermediate shell CI wrapper exited2 because it was edited while running; its earlier PASS print was **not** accepted as final CI. `local-ci-release.log` and `ci-intermediate/` preserve that attempt. The subsequent frozen wrapper and the final delivery wrapper both finished with actual exit0. Final evidence directory is authoritative; earlier repetitions are not extra coverage.

Image IDs/base manifest digests/platform/size: `images.json`. Actual platform: Linux amd64, Docker28.4.0, Compose2.40.3, Python3.12.14; PostgreSQL17.11, Redis7.4.12, Caddy2.11.7. Dependency/hash/source pinning is demonstrated; byte-identical OCI rebuild across dates/hosts, a CVE scan, load/SLA acceptance and arbitrary VPS/ARM compatibility are not claimed.

## Source-package acceptance

The first curated ZIP passed CRC/hash screening and its container build/Engine/Control checks, but a separate legacy62 run found omitted root `SHA256SUMS` dependencies. The packager now includes and validates the entire original27-file legacy checksum closure (including unchanged historical root docs/manifest) and supplies H1-START-HERE to distinguish them from current H1 authority. No runtime or test was weakened. The corrected package repeats the legacy suite after extraction; Runtime build inputs remain byte-identical to the accepted candidate. The initial failure is retained outside the archive alongside package acceptance logs. An environment restart interrupted the first additional ZIP stack run; it is not counted as a PASS.

## Reproduce

```sh
cd infra/ai-hub
sh scripts/prepare-wheels.sh /path/to/managed-trusted-ca.crt # omit argument on ordinary trusted hosts
sh scripts/ci-lab.sh /new/private/config /new/evidence
# Original SDK, separately prepared/pinned, no paid provider:
cd ../../agent-engine-a1
PYTHONDONTWRITEBYTECODE=1 /path/to/sdk-venv/bin/python -B validate.py --sdk-root /path/to/pinned-sdk-source --output /new/sdk-evidence
```

`ci-lab.sh` allocates fresh project names and loopback ports, preserves volumes/backups for inspection and leaves dispatch stopped after backup. It does not clean/delete old resources or run Actions. Installation, restore/rollback, security assumptions and operator costs are in README; protected handoff and exact release blockers are in CORE-BROKER-HANDOFF.
