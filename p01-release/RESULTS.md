# P0.1 evidence and release decision

PR #31 started at 9e178e369a3641231a3ef89fd991d5a1e1f228b5. Its base PR #30 was 3960044c85805a9fff423a8611bc63bf6d05505e. The code and validation gate were tested at 1496f5ef6ca063d0da8bf8608a3a8ef9fd70aeea. The delivery commit adds results and evidence.

## Admission and Broker

Before the fix, four independent HTTP requests were denied when one actor had 20 expired RESERVED rows and no worker. After the fix, the PostgreSQL suite passed 14 cases, including this four-thread test, three concurrent caller processes replaying a single key, an unexpired reservation staying RESERVED, and explicit transaction rollback of both the quarantine and audit. The aged jobs retained all 20 distinct IDs, each with one matching audit event and no claimed effects. An old key returned its quarantined mission, with no canonical journal created for the interrupted attempt.

Without npm dependencies, the exact Broker suite fails with ERR_MODULE_NOT_FOUND for miniflare. The historical log did not preserve the underlying exception, so this confirms a reproducible dependency failure on the same entry point. On exact Node 24.22.1 with the checked-in npm lock, both JS suites passed 58 tests, including package source pin verification and synthetic D1/mTLS receipts. The Python pinned SDK is tested separately. Protected execution is gated.

npm audit reported seven affected package nodes in the historical Broker test graph, four moderate and three high. The high groups are miniflare, sharp and undici. The lockfile and its source manifest remain pinned. npm suggested major changes to the pin path. The graph needs a reviewed update and the same fixture regression before the dependency lane can pass. No historical attestation was rewritten.

## Docker and W5

The prior attempts recorded ENOSPC at Docker VFS container-layer creation, including worker launch and one-off API helper runs. PostgreSQL and Redis exited 128 during the exhausted runs. Those events establish an infrastructure failure. The HTTP 503 body is also a generic exception mapping, so the exact exception behind each historical request is not recoverable from the saved client logs. The HTTP 400 plan_interrupted body means the planner raised and the job was quarantined. Its original per-request error was not recorded. The separately reproduced pending_job_limit failure is explained by admission and covered by the PostgreSQL regression.

The exact-SHA gate measures space before it starts the full Docker lane. The current daemon uses VFS on the 7.9 GiB filesystem and had less than 1 GiB available. The gate requires 3 GiB available on that filesystem. Docker 22/22 and container backup/restore are BLOCKED for this updated candidate. Prior PR #30 Docker and prior #31 sequential restore evidence remain historical. Docker source image digests remain pinned in Compose and both Dockerfiles. No updated candidate image ID is claimed for the blocked Docker build.

The exact Core object is absent in local Git and GitHub returned HTTP 422, No commit found, for eafd75c9243c12657255564cabdf3642b0ac8dbe in the LAB repository. The original W5 WAL/export package was absent from the mounted evidence directories. Five clean cycles and three controlled fault cases ran again. The incident root cause remains unresolved. SECURITY_HOLD stays active.

## Exact-SHA results

| Lane | Result |
|---|---|
| Engine | PASS 126. The optimized repeat also passed 126. |
| Android Control | PASS 36 Python cases. |
| Hub | PASS 12. The optimized repeat also passed 12. |
| Legacy policy | PASS 62. |
| Official pinned Agents SDK synthetic | PASS 16. All 15 validator commands returned their expected statuses. |
| PostgreSQL | PASS 14 on a separate disposable PostgreSQL 17 run at the code SHA, including native backup/restore. The combined gate deferred PostgreSQL after npm installation reduced disk space. |
| Broker JS | PASS 58 with supplied lock, synthetic only. |
| Python advisories | PASS, no advisories reported against 39 SDK and 3 Hub pins. |
| Broker npm advisories | FAIL 7 affected dependencies, npm audit exit 1. |
| Docker stack and container restore | BLOCKED before build, 622215168 free bytes versus the 3 GiB gate. |
| Evidence integrity | PASS for the prior PR #31 evidence. The new evidence is indexed in SHA256SUMS. |

**Staging: BLOCKED** for independent final acceptance pending a full 22-case Docker run plus restore on the updated SHA and disposition of the Broker dependency advisories. **Production: BLOCKED** on those prerequisites, the unavailable original Core, unresolved W5 and independent authority acceptance. The local gate exited 1. No GitHub Actions run was dispatched.
