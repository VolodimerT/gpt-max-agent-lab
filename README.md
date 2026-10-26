# Private synthetic SDK laboratory — created; execution pending

Proposed repository: **VolodimerT/gpt-max-agent-lab**, private, dedicated to this synthetic experiment. This package is not a GPT MAX source repository, backup or production adapter. It contains no project memory, user sources, database, access token or model API key.

Current state: **REPOSITORY_CREATED / INITIAL_DISPATCH_UNCONFIRMED / SDK_NOT_EXECUTED**. The owner authorized this private repository and one free-only standard Linux job. The reviewed original package is commit `a9908b29d251d6ff41ebac672b0edb9b88aa084c`. One browser dispatch request produced no run ID; both UI and official repository run reads still showed zero runs. No SDK PASS is claimed.

A stricter gate now permits **workflow run number1 and attempt1 only**. This prevents a second job if a previously delayed dispatch appears. A subsequent run record may be skipped; skipped is not SDK execution. Removing or bypassing this gate requires a new owner decision. This is a safeguard for one bounded experiment, not a permanent execution service. Account free quota and the blocking zero-dollar Actions budget were verified separately in the authenticated GitHub billing UI; recheck before a delayed dispatch. No billing data, credentials or private project memory are stored in this repository.

## Exactly what the workflow will do

One owner-triggered `workflow_dispatch` on `main`, bound to the exact reviewed lab commit. The private repository, owner actor, first workflow run number, first attempt and explicit free-only confirmation are checked before scheduling its single standard `ubuntu-24.04` job. No push/PR/schedule trigger. Job timeout: **10 minutes**. `GITHUB_TOKEN`: **contents:read** only; checkout credentials are not persisted. No model API, secret, custom runner, cache, artifact upload or deployment.

The SDK is checked out from the official public repository at immutable commit `0dc4cf152bff1f50bdc0e41f28808563406545b2`. The runtime requirements were exported **offline** from that commit's uv.lock using `uv --frozen --no-dev --no-emit-project`: **43 exact package pins, 691 SHA-256 entries**, environment markers retained. `pip --require-hashes --only-binary --no-deps` installs those wheels inside a fresh venv. Source commit, clean worktree and version are checked before importing the actual SDK directly from source. The SDK explicitly supports a version fallback for source execution; no package metadata is fabricated and no build backend is downloaded.

Only the SDK's official `ScriptedModel` emits a predetermined tool call and final message. The actual `Agent`/`Runner` must execute the fixed synthetic hash tool; an independent validator checks one exact tool result, two scripted turns, task/revision/hash bindings, workflow identity and result digest. A successful run would prove **actual SDK execution with a scripted model**, not real LLM inference or autonomous planning.

During SDK execution the child environment is cleared, tracing is disabled, Python network/process audit events are denied and the parent enforces a 20-second command timeout. Dependency installation needs network access; it is a separate setup phase. Audit hooks are defense in depth, not an OS sandbox against hostile native code. The entire hosted VM is ephemeral and has no production credentials. No arbitrary command, URL, prompt, model or source can be supplied through dispatch inputs.

Evidence appears as bounded synthetic JSON and SHA-256 in job logs. Logs/step summaries avoid artifact/cache storage; they must be retrieved and preserved after the run. A digest alone is not authenticated execution proof: compare the official GitHub run ID, commit, job conclusion and log contents. No fake run IDs are shipped as successful evidence.

## Free quota is a separate prerequisite

GitHub documents included quotas for private standard runners (Free: 2,000 minutes/month; Pro: 3,000). These are account-wide allowances, not this account's remaining balance. The connected operations do not expose current account billing usage/plan controls, so billing was checked separately in the authenticated browser UI; that current snapshot is retained in private operator evidence. A boolean workflow input is an owner attestation, not a billing API check.

Before running, the owner must establish at least **10 included standard Linux minutes** remain and paid overages cannot be charged. Check the actual account's usage and effective spending control; an alert-only budget is insufficient. Other workflows share the allowance. Do not add a payment method, increase a budget or switch to a larger runner to unblock the test. If free-only execution cannot be established, leave the workflow disabled/unrun.

Official references:

- https://docs.github.com/en/billing/concepts/product-billing/github-actions
- https://docs.github.com/en/billing/concepts/budgets-and-alerts
- https://docs.github.com/en/actions/reference/security/secure-use

## One owner gate

The owner granted the following bounded authorization; it does not authorize more than one job:

> Разрешаю создать PRIVATE VolodimerT/gpt-max-agent-lab, загрузить только этот synthetic-only пакет и выполнить один manual workflow_dispatch на стандартном ubuntu-24.04, максимум 10 минут, без секретов, model API, cache, artifacts и paid overages. Подтверждаю: минимум 10 бесплатных минут осталось, платное превышение заблокировано. Доступ коннектора — только к новому lab-репозиторию, если он потребуется.

If quota/overage facts are not yet checked, do not make that confirmation or run the job. A permission to create the repository alone does not authorize a paid job. No runner exists to inspect until a repository/run is actually authorized; `ubuntu-24.04` is a proposed standard hosted label, not a provisioned server.

After authorization, import only this directory into the new repository. The existing GPT MAX Git repository and all other projects remain untouched. Once the reviewed lab commit is known, dispatch with that exact SHA and the free-only checkbox. The current exact lab commit must be supplied at dispatch. No run ID or successful SDK result has yet been observed.

## Local checks and the next gate

`python3 -I ci/check_package.py` checks triggers, permissions, immutable action/SDK pins, no paid/custom runner, no secrets/artifact/cache use and hash-locked dependencies. `python3 -m unittest discover -s ci -p 'test_*.py'` checks safety boundaries and negative result validation. These checks use no SDK install or provider. A missing SDK source produces a nonzero BLOCKED result.

Only after a real GitHub PASS should SDK-native cancellation, RunState/resume, timeout and tool restrictions be exercised. After those pass, an adapter integration proposal may be prepared with its production feature flag disabled. This workflow does not enable that flag and does not complete or verify an Agent MAX task.

Pinned Actions: checkout `d23441a48e516b6c34aea4fa41551a30e30af803`; setup-python `ece7cb06caefa5fff74198d8649806c4678c61a1`. Python `3.12.14`. Hosted image and installer are measured at run time, not claimed bit-reproducible. Dependencies are hash-pinned; this is not a full security certification of their code or licenses. No third-party SDK implementation is vendored in the package.
