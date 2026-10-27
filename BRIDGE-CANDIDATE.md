# Synthetic SDK bridge — isolated candidate, not executed

Created after real SDK lifecycle PASS run40457743047/job122034918027. No GPT MAX production change, engine assignment, real task, source import, memory write, secret or model provider call. Two authorized Actions jobs are used; this candidate does not authorize a third.

`bridge/broker.py` is a synthetic-only host-side broker with default-disabled operation, strict packet validation, synthetic HMAC grant, current-task binding, SQLite atomic idempotency and execution-identity uniqueness, a single-use pre-execution checkpoint, a bounded hash-chain journal, terminal cancellation/timeout and result integrity checks. `bridge/sdk_runner.py` wires its one permitted inert-data SHA tool into real Agent/Runner+ScriptedModel. `ci/run_bridge.py` verifies the actual run2 prerequisite and clean pinned SDK source before importing it. Missing SDK fails closed; no mock fallback.

Local tests use explicitly fabricated candidate format fixtures. They prove broker/validator behavior, not SDK execution. Broker checkpoint was resumed in a new Python process in a local test. This is **not** a cross-process SDK RunState restart. Signed checkpoint replay is rejected against the unchanged authoritative SQLite ledger; rolling back or modifying that ledger is outside the trust model. HMAC fixture keys are public unit data or freshly generated in the synthetic CI harness and are never real owner credentials.

The broker API is a trusted in-process host API, not an authenticated HTTP API. Passing project_id is not user authentication. It must never be exposed directly. The executor receives no production key, access or write primitive. Python audit hooks do not provide adversarial OS isolation. The fixed SDK code shares the synthetic harness process; isolation against malicious native code is unproven. Data, registry and approvals are all synthetic. Only the one fixed pure hash operation is allowed; no retry, shell, file tool, Git mutation, network, MCP discovery or subagent. Missing/false Lab enable parameter denies submit before a run is allocated; no production feature flag has been added.

The new `bridge-offline.yml` is manual-only and dormant in the branch. It requires exact reviewed main commit, private repo/owner actor, both default-false flags, standard ubuntu-24.04 <=10min and run_number1/attempt1 for this NEW workflow (third job across the Lab overall). Old sdk-offline workflow remains unchanged with run2-only guard. No push/PR/schedule triggers, artifacts, cache, provider API or custom secrets. Source/dependencies remain pinned exactly as the two prior runs. A separate owner authorization is required before merging this Lab candidate and dispatching its one free-only job. Never dispatch the branch: main guard deliberately rejects it and could consume its run_number.

Commands from repository root:

```
python3 -I ci/check_bridge.py
python3 -I ci/test_bridge.py -v
python3 -I ci/test_bridge_verifier.py -v
python3 -m unittest discover -s ci -p 'test_*.py' -v
```

Real future CI: `.venv/bin/python -I ci/run_bridge.py`, then `ci/verify_bridge.py results/bridge.json`, under the reviewed workflow's env-i and timeout. This has not run. A valid format fixture or local test must not be reported as real bridge PASS. Bind any future JSON to official run/job/head/attempt, source hashes and raw log SHA before accepting it as SDK evidence. Even successful bridge execution cannot make Agent MAX done/verified: accepted source import and personal complete/verify remain separate.
