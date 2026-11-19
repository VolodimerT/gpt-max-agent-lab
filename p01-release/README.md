# P0.1 independent LAB acceptance

Run on a dedicated Linux Docker host. Install the hash-locked Hub and Agents SDK requirements in separate virtual environments. The sealed SDK requires Python 3.12.14 and official source at 0dc4cf152bff1f50bdc0e41f28808563406545b2. Use Node 24.22.1. Install pip-audit 2.9.0 in a separate tooling venv. On VFS, provide at least 3 GiB free on the Docker filesystem and preferably more for simultaneous backup and restore. Pass the actual local filesystem path on the Docker host.

From an exact clean checkout run:

    python -B p01-release/validate.py FULL_REVIEWED_SHA --private /new/private --evidence /new/evidence --sdk-root /prepared/official-sdk --sdk-python /prepared/sdk/bin/python --hub-python /prepared/hub/bin/python --pip-audit /prepared/tools/bin/pip-audit --docker-filesystem /actual/docker/filesystem

Pass --ca-bundle when the host requires a custom trusted CA. The gate verifies Git SHA and tracked status before and after the run, records each command and exit code, hashes its log, and exits nonzero when a lane fails or is blocked. Docker uses the existing disposable Compose test and restore scripts. Review the nested 22-case output, restore receipts, and image IDs. Broker uses locked npm dependencies and synthetic D1/mTLS tests. SDK uses the existing offline ScriptedModel validator. The gate makes no provider calls and registers or dispatches no GitHub workflow.

The planning timeout stays at two minutes. Unexpired reservations remain pending. A planner finishing after quarantine reaches the existing state fence and cannot promote the reservation. The audit and state change share one SQL statement. New-key admission runs the scoped sweep within the capacity transaction. An existing idempotency key keeps its original mission ID. Worker sweep and admission sweep share one policy. This change does not retry queued or claimed execution.
