# Stage two: prepared, not executed

The actual prerequisite passed: GitHub run40419365384/job121909664610, commit a4dba88a135df6ce0c6b4d8e87d3b3eda20e1072, official SDK0.24.0 source0dc4cf152bff1f50bdc0e41f28808563406545b2. The exact synthetic result is evidence/first-sdk-smoke.json; file SHA2561ad118a0d563b9178ddfe6a055fbd4e44e4094811e3d47808dbcfcb67c5356ac.

This branch prepares six SDK cases: immediate streaming cancellation and repeated cancel; timeout cleanup around Runner; approval plus serialized RunState roundtrip and resume; rejected approval with zero effects; rejection of a different synthetic project inside a scoped function tool; rejection of an unregistered permission-expansion tool. A seventh case checks the adapter checkpoint envelope's scope and integrity. It is explicitly not SDK authentication.

No lifecycle SDK PASS is claimed. Local compilation and stdlib policy/verifier tests do not run this SDK path. A missing SDK checkout returns BLOCKED, never a mock success. The first result verifies a real SDK loop with ScriptedModel, not real model inference, autonomous planning, or a GPT MAX task transition.

The supplied workflow remains manual-only, owner/private/main/exact-commit bound, standard ubuntu-24.04,10-minute maximum, contents:read, no persisted checkout token, API key, model API, cache, artifact upload or production access. It additionally requires a separate lifecycle_stage_confirmed flag (default false), workflow run number2 and attempt1. It must not be dispatched from this branch: the main-ref guard fails closed. The previous main workflow permits run1 only.

The owner authorized exactly one job, already consumed by the successful prerequisite. This branch is a review candidate. Do not merge it into the Lab main or start a second job without a new explicit owner decision. Never change GPT MAX production. On authorization, first check there is exactly one previous run, sufficient included minutes and a blocking zero-dollar Actions budget. If a run2 record has appeared, do not bypass the frozen run-number gate; reconcile state before proceeding.

The scope of resume is an in-memory serialization/deserialization roundtrip. Cross-process restart, durable executor storage, replay protection, cryptographic approval identity, adversarial native-code isolation and live provider behavior remain outside this test. Audit hooks are defense in depth for trusted synthetic Python, not an OS sandbox.

Only after a real second-job result and matching GitHub logs pass can the disabled-feature-flag adapter proposal be finalized. This branch does not deploy or enable an adapter, create an Agent MAX task, save memory, expand access or activate schedules.

Pinned primary API examples consulted: tests/test_cancel_streaming.py, tests/test_resume_tool_use_behavior.py and tests/test_run_state.py in the official SDK at the exact source commit above. The upstream source is not vendored.
