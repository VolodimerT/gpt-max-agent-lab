# H2.5 independent review — 2026-11-04

**CONDITIONAL for a closed synthetic LAB; production remains BLOCKED.**

Reviewed H1 PR23 HEAD `83d15b2889b0094091d8f8b61f9a0f0b7a4d76c7`, based on C5 `186b3052a9bbf2050d907edbf46338507a69c9e7`. GitHub compare confirms seven commits, zero commits behind base; changes outside infra are only `lab_executor.py` and `test_h1_entry.py`. Selected 80-file source reconstruction was checked against exact Git blob hashes before edits. This is not a complete Git checkout or a recovered production Core.

## Fixed in this follow-up

1. **Restore used an unverified source dump.** The script validated a read-only staging copy but streamed the original `database.dump` to PostgreSQL. A deterministic shell regression changes the source after validation and captures pg_restore stdin: original FAIL, corrected PASS. pg_restore now consumes the staged dump. Test Docker is a process double; this is not a real database restore drill.
2. **Admission capacity raced across different idempotency keys.** The existing advisory lock only serialized the same key. Two distinct creates could both observe 19 pending jobs and reserve two more. Count and RESERVED insertion now share a principal/project transaction lock. A deterministic READ COMMITTED scheduling model reproduced 21 pending on the original code and 20 after the fix. Real PostgreSQL concurrent verification remains required.

## Independently executed

| Suite | Distinct tests | Outcome |
|---|---:|---|
| Existing Engine | 122 | PASS |
| Existing Control + H1 entry | 36 | PASS, complete synchronous log |
| Original H1 unit + two new regressions | 11 | PASS; same eleven also PASS under -O |
| Total | **169** | Unique cases, not sum of reruns |

The first async Control attempt left an incomplete log; it is not accepted as a full run. Complete run: 36 tests /10.534s /OK. Original author failure logs were read (Control cancellation failure, initial TLS/API stack errors, non-root restore permission failure, shell wrapper PASS followed by syntax error). They do not become independent PASS evidence.

**NOT REPRODUCED:** Docker build/Compose validation, 22 real stack tests, actual backup/restore, pinned SDK16, legacy62, CVE/load/physical Android/real VPS tests. This executor has no Docker client/daemon; direct Git clone could not authenticate. No security policy or TLS bypass was used. YAML parsing and shell syntax checking are not substitutes for Docker validation. The amended source requires a new complete stack run; the author's 267-pass claim does not accept these edits.

## Core and W5 gates

Production Site31 was located through Sites: saved version31, source `7a6ba76696ac004afb61d6319f7b6e4c84f68e4e`, deployed successfully, owner-only access, zero schedules. It uses D1 binding DB with19 user tables. Its saved release archive has11 files; no complete original Core Git tree/release tests were recovered. H1's new PostgreSQL `hub` schema is not a migration of D1 or the original Core. Do not wire the two together without reviewed identity/persistence/approval contracts.

Original W5 evidence ZIP recovered: SHA256 `700f9d7776fdc41ee71324d770ba193c9d009ccf9d39d62f5a5d11378db7ea99`,526 entries,525 manifest entries verified. On disposable copies, both preserved WAL headers and all113/119 frames pass rolling checksum/salt checks. Logical databases still have18 events, anchors26/23; integrity_check=ok. This rules out checksum-corrupt captured WAL as the immediate explanation for those snapshots; it does not explain why the captured durable state lacks the anchored suffix. Original archive/anchors were not repaired. **ROOT_CAUSE_NOT_CONFIRMED; SECURITY_HOLD retained.**

## Required next acceptance on an authorized isolated Docker host

Use this follow-up's exact published SHA, not the unchanged H1 manifest as a current source seal. Original `source-manifest.json`/TEST-RESULTS remain historical H1 evidence, not hashes/results for H2.5. Recompute release/source/image pins for the amended candidate after actual stack acceptance.

1. Verify exact source and reviewed dependency hashes; install Docker from its official Ubuntu repository, preserving TLS verification.
2. New project, new private configuration and empty volumes; internal backend, only127.0.0.1 port binding, worker profile OFF.
3. Reproduce full unit/regression/build/22 stack tests and actual empty-target backup/restore. Add a real PostgreSQL boundary test with19 pending jobs and concurrent distinct keys; assert exactly one admission,20 total. Verify duplicate key behaviour remains unchanged.
4. Externally probe IPv4/IPv6: no public8443/18443/5432/6379/8080/metrics/Docker socket. Check host firewall AND Docker forwarding; VPN/SSH admin only.
5. Validate local CA trust without insecure flags, bad token/origin denials, revocation, no public A3 session endpoint, source drift, duplicate claims, crash/lease fences and stale approval invalidation.
6. Authorize only fixed synthetic tasks. No live adapter, Broker, paid APIs, external write or production route changes.
7. Configure encrypted offsite backup and restore drill before persistent use. Existing backup is local and unencrypted; co-located anchors are not an independent rollback witness. Keep old Sites/Render/Supabase/n8n unchanged.

No VPS purchase, production change, model call, Actions dispatch, secret transfer or protected execution was performed.
