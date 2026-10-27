# CURRENT BRANCH — synthetic SDK bridge prepared, not executed

Real lifecycle PASS: run40457743047/job122034918027 at Lab main b6321b281a602ec8eac881dce4dca2580ee55ae9. The six SDK cases and one contract case passed, provider calls zero. This branch adds a synthetic grant-bound bridge candidate only; third job authorization is not granted. See [BRIDGE-CANDIDATE.md](BRIDGE-CANDIDATE.md). No production GPT MAX files or memory are changed. The old sdk-offline workflow stays run2-only; the new bridge workflow is main/exact commit/default-false/manual-only and must not run before separate owner permission.

---

Historical preparation notes below:

# GPT MAX SDK lifecycle candidate — NOT EXECUTED

This branch prepares stage2 after the actual SDK smoke passed. Read [LIFECYCLE-CANDIDATE.md](LIFECYCLE-CANDIDATE.md) for exact scope and activation conditions.

The first real run40419365384/job121909664610 succeeded on Lab main commit a4dba88a135df6ce0c6b4d8e87d3b3eda20e1072 using official SDK0.24.0, synthetic ScriptedModel,0provider calls. Exact result: evidence/first-sdk-smoke.json. This is SDK execution, not LLM inference or production Agent MAX execution.

Six new SDK lifecycle scenarios plus a pure checkpoint-contract case are prepared. They have NOT run against the SDK. Local stdlib tests check policy, schema, tampering and fail-closed missing SDK behavior only. No API key or paid provider is needed.

A second runner job is NOT authorized by the first-job approval. This branch must not be merged into Lab main or dispatched until separate owner approval. The draft workflow is restricted to run2/attempt1, private owner/main/exact commit, explicit free-only and lifecycle flags, standard ubuntu-24.04,10minute maximum, read-only contents, no cache/artifact upload, no production credentials or actions. Recheck current run count, included quota and blocked paid overages first.

A future authorized run uses python -I ci/check_package.py, a fresh hash-locked venv from requirements.lock, then env-cleared .venv/bin/python -I ci/run_lifecycle.py and independent ci/verify_lifecycle.py. GitHub run,job,head SHA,conclusion and exact logs must still be verified externally. A formatted fixture, skipped job or prepared branch is never a lifecycle PASS.

Production GPT MAX is outside this repository and remains unchanged. No adapter deploy, memory/source save, real task, scheduler, secret, subscription or model API call is introduced. The full original autonomous assistant is not delivered by this synthetic test.

The original pre-run package remains in Git history. Do not overwrite this branch or current Lab main with the old prepared ZIP.
