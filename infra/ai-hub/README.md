# H1 — AI Hub VPS deployment candidate (LAB only)

This is a tested packaging/control adapter for the existing GPT MAX Engine, not a replacement Core or production release. Base: PR22 `186b3052a9bbf2050d907edbf46338507a69c9e7`; prior A1.1/A2/A3 remain ancestors. Changes are `infra/ai-hub/` plus a bounded pre-execution lock wait in existing `android-control-a3/lab_executor.py` and two regressions in `test_h1_entry.py`; canonical Engine/Core are unchanged. Production GPT MAX1.0.0/rev14, SEFIROT, existing workflows and other PRs are untouched.

## What actually runs

Pinned Docker Compose → localhost TLS ingress → authenticated H1 API → PostgreSQL durable queue → explicitly enabled LAB worker → existing `LabExecutor.runtime()` / canonical Planner, Runtime, SQLite journal+anchors, A2 ContractTransport and Verifier → stored report/receipts. No second planner/runtime/verifier. Redis carries optional wakeup hints; workers poll PostgreSQL. Redis failure cannot lose queued work. Redis never stores grants, goals or credentials.

Default services do **not** start a worker. All operations are fixed `SYNTHETIC_LAB`, repository scope remains `VolodimerT/gpt-max-agent-lab`, provider cost ceiling is zero. Config/request flags cannot activate a live provider, GitHub agent, Core or Broker. OpenAI/Anthropic provider contracts explicitly return `provider_not_connected_security_hold`; they are preparation interfaces, not working paid integrations. No upstream credentials are needed.

Full canonical production Core/W2 checkout and release provenance are **NOT_CONFIRMED**; see [SOURCE-DISCOVERY.md](SOURCE-DISCOVERY.md). W5 committed-tail/anchor incident remains **ROOT_CAUSE_NOT_CONFIRMED**. LAB test success does not accept those gates or make production ready.

## Local install / future authorized VPS LAB install

Linux amd64, Docker Engine28.4+ / Compose2.40+ and Python3.12+ are the reproduced platform. Images are pinned by manifest digest, Python driver wheels by SHA256. ARM64 needs its own reviewed wheel lock and QA. Budget roughly4GiB RAM,2vCPU,20GiB disk for this LAB; Docker/network/firewall/OS patching remain operator responsibilities.

```sh
cd infra/ai-hub
# Public source mounts must be readable by non-root containers; never chmod secrets.
chmod 644 Caddyfile scripts/redis-start.sh
# Fresh private directory ONLY; emits disposable LAB credentials, not owner grants.
python3 scripts/lab-config.py /absolute/private/gptmax-h1-lab
export COMPOSE_ENV_FILES=/absolute/private/gptmax-h1-lab/compose.env
# Online public package download only; offline hash-verified build afterwards.
sh scripts/prepare-wheels.sh
# In managed environments, supply their existing trusted CA bundle as argument.
docker compose build
docker compose up -d --wait --wait-timeout 45 postgres redis
docker compose run --rm init-state
docker compose run --rm migrate
docker compose up -d --wait --wait-timeout 45 api ingress
# Default-off: no worker, no protected execution, no provider calls.
```

Bind is **127.0.0.1:8443 only**. PostgreSQL/Redis/API have no host ports; backend network is internal. Ingress uses a private local LAB CA, no public ACME/paid resource. `tls internal` keys stay in the local Caddy volume and are not owner authority. Health liveness is internal HTTP8081 (unpublished); QA separately verifies the actual HTTPS certificate against this CA. Do not confuse the liveness probe with TLS acceptance.

Export the public CA certificate for a local client (not the CA key):

```sh
docker compose exec -T ingress cat /data/caddy/pki/authorities/local/root.crt > /private/local-hub-ca.crt
```

Use an operator-approved local client with that CA and LAB bearer token loaded from `/absolute/private/gptmax-h1-lab/owner-token`; do not paste tokens into chat, command arguments/history or model input. For complete HTTP demonstration without exposing credentials, run the test client below, which reads the files directly and prints only outcomes. API specification: [API-CONTRACT.md](API-CONTRACT.md).

Only after explicit **synthetic** LAB confirmation may an operator start the worker:

```sh
docker compose --profile lab up -d worker
```

H1 does not expose the old A3 synthetic session endpoint or add a new UI. Existing `/agent` and `/max` and their loopback-only C5 workflow remain unchanged; the H1 API prepares a future reviewed authentication bridge. No public Android deployment/plugin or protected UI→Core connection is claimed. An approved SSH tunnel can later carry the loopback TLS API; this mission creates no VPS/tunnel/public resource.

## Reproduce QA

```sh
# From repo root, existing suites MUST run sequentially against shared source.
cd agent-engine-a1
python3 -B -m unittest discover -s tests -v
cd ..
python3 -B -m unittest discover -s android-control-a3 -v
PYTHONPATH=infra/ai-hub:agent-engine-a1:android-control-a3 python3 -B -m unittest discover -s infra/ai-hub/tests -p 'test_*.py' -v
# Real tests mutate ONLY a dedicated newly provisioned LAB stack.
python3 -B infra/ai-hub/tests/stack_qa.py /absolute/private/gptmax-h1-lab/compose.env /private/new-qa-evidence
```

See `Makefile` for repeatable local CI entrypoints; no GitHub Actions registration or dispatch. Existing SDK validation uses the original pinned official SDK0.24.0/`0dc4cf...`, ScriptedModel only, no LLM/provider call. Detailed commands, exit codes, failures and actual counts are in [TEST-RESULTS.md](TEST-RESULTS.md).

For native PostgreSQL QA, provision a disposable loopback cluster with an empty `gptmax_qa_`-prefixed database and a `hub_app` login. Set `HUB_QA_ADMIN_DSN` and `HUB_QA_APP_DSN` for that database. The admin role needs permission to create the additional restore database. Install the hash-locked driver from `infra/ai-hub/requirements.lock` in the test environment and put the matching `pg_dump` and `pg_restore` on PATH. Run `make -C infra/ai-hub postgres-qa` from the repository root. The harness uses HTTP on loopback and requires a separate Compose run for Redis, TLS and container lifecycle checks.

## Storage, backup, restore, rollback

PostgreSQL and canonical task directories use named persistent Docker volumes, outside temporary container layers. `runtime` retains each task's SQLite DB/WAL/SHM, artifacts and logical external-anchor directories together. Those anchors are **not independently protected by a different OS principal in this LAB volume**; independent witness/custody remains a release blocker. Database receipts are append-only for the application role, not a cryptographic independent audit service or protection against a DDL administrator.

Stop writers for a consistent backup. Never copy only a SQLite main file, drop WAL/SHM, reseal an anchor or requeue an uncertain execution for PASS.

```sh
cd infra/ai-hub
export COMPOSE_ENV_FILES=/absolute/private/gptmax-h1-lab/compose.env
sh scripts/backup.sh /private/new-h1-backup
# Leaves API/workers stopped. Creates database.dump, runtime.tar, image metadata, hashes.
```

This unencrypted backup is a private local staging artifact. Encrypt with an existing operator-managed backup mechanism before off-host transfer; no keys/storage provider are provisioned. Schedule operator-reviewed daily backups and independent storage only after acceptance. Disk/quota/capacity monitoring and periodic restore drills are mandatory deployment operations, not already configured external services. Measured test backup has synthetic tasks only and is excluded from source artifacts.

Restore into a **different empty Compose project/volumes**, with its own private config and a different loopback port. Start only postgres, initialize state, then:

```sh
export COMPOSE_ENV_FILES=/private/empty-target/compose.env
docker compose up -d --wait postgres
docker compose run --rm init-state
sh scripts/restore.sh /private/new-h1-backup --empty-lab-target
```

Restore refuses running API/workers, existing DB tables, nonempty task storage, unsafe archives and checksum changes. It does not copy DB roles/passwords or authentication files. It regrants the narrow app role via checksum-verified migrations. Verify each canonical task/anchor and review queued approvals before explicit restart; workers remain off. A filesystem/DB restore is not an authorization to reuse an old grant. **Approval invalidation after restore is enforced**, see recovery contract. Never run `down -v` or restore over a live/old stack.

Rollback: stop API/workers, preserve both PostgreSQL and canonical state, retain the previous reviewed image IDs/source package. H1 schema migrations are additive, checksummed and one transaction; application rollback across schema versions requires a separately restored empty stack at the matching source version. No destructive automatic down migration is supplied. Keep the old deployment for inspection; route/tunnel changes need separate acceptance. Do not auto-resume `RUNNING`/`RECOVERY_REQUIRED`/uncertain effects.

## Operations/security boundaries

Non-root read-only app/worker/ingress, dropped capabilities, no-new-privileges, bounded processes/RAM/CPU/log rotation, thread/body/time/query/pending limits. A short root initializer has only CHOWN, no secrets/network, for *new* volumes. PostgreSQL official entrypoint retains its required initialization privileges. Secrets are read-only Compose files outside Git; file mounts in local Compose are not an encrypted secret manager. Source build context excludes auth configs, user data, histories and backups. Images/host admins can still access mounted secrets; trusted-host isolation is a release requirement.

Authentication uses hashed host LAB tokens, actor/project ACL and mission ownership. Mutations require explicit header intent and same configured Origin if supplied, no cookie auth/CORS. This is not independent owner signature. Replace private file contents in-place to revoke immediately (malformed content fails closed); an atomic rename of a bind-mounted secret requires recreating API/worker containers. Pending claims and each canonical boundary check actor membership again. Do not assume Docker Compose implements dynamic secret rotation.

JSON `/metrics` (authenticated) exposes only that actor's LAB-project state counts and a fixed zero provider-cost metric, no task content. `/healthz` is process liveness, `/readyz` checks schema/DB. Worker heartbeat health has150s ceiling vs canonical120s time limit; dependency errors emit bounded fixed events only. External monitoring/alert routing and production retention are not provisioned. Local API admission caps pending tasks at20 per principal/project; canonical budget remains30 calls/120s/64KiB context/$0. API responses/logs must not contain credentials, exception bodies or synthetic approvals presented as real authorization.

Monthly API cost in this candidate: **$0 (no provider dispatch code path)**. VPS, storage/backups, traffic, monitoring and operator time are not free; choose a provider/region and get a quote/approval separately. No VPS was purchased or deployed. Protecting storage against host/DB administrator compromise, multi-tenant production identity, independent witness/owner approval, Core/Broker integration and original W5 acceptance remain [release blockers](CORE-BROKER-HANDOFF.md).
