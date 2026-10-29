# Next Codex / independent changed-area review

Continue this branch, do not recreate the project or merge PR14 wholesale. Base PR15 c4040a9a254c46f8f782ed33182a05ee0040de85; tested implementation 0a26adb01dfe6646d400aa069d8a3db42f1dd821. Later commits add documentation/evidence/package only. Inspect A11-PROVENANCE.json and review/artifact.json.

Sole components: a1/planner.py Planner, a1/runtime.py Runtime, a1/verifier.py verify. sdk.py is only a synthetic pinned dispatcher; provenance.py shares contracts. Core P0.7 remains separate and SECURITY_HOLD.

1. Check SHA256SUMS, external ZIP digest/commit and unchanged original two test files.
2. Run README commands. Optional SDK requires exact source/lock/Python3.12.14 Linux, no API key. Sequential validate: 80 normal/same80 optimized/16SDK/8 scenarios/15 expected commands.
3. QA01: contracts.py admission/encodings/bounds, storage/tools/artifacts/model/CLI boundaries and fixed errors. Synthetic secrets only; unknown patterns remain a limitation.
4. QA02: provenance.py and tools metadata validation; inspect demo7 offline MIXED. Falsey real port/profile substitution must not enable fixtures.
5. QA03: checkpoint-only cannot accept result; incomplete tasks/false model success must fail final verification.
6. QA04: external intent creation, save-before-anchor checks, random nonce, goal/plan/source/receipt hashes. Try DB/local rehash and mutable-anchor replacement while retaining intent.json. Privileged all-root replacement/rollback remains out of scope.
7. QA05: selectively copied PR14 lock/source/offline guard and SDK API use. Confirm no second planner/runtime/verifier and no Broker bypass.

Original independent QA markdown unavailable; owner-supplied QA01–05 used. Failed logs retained under evidence/a11/development-logs; current proof under release/. Review source rather than test totals.

Next integration: CORE-INTEGRATION.md P0.7 section. Obtain full accepted Core and independent review, exact harness source, real owner/witness/audit controls; default all adapters off. No invented wire API, widened synthetic capability, automatic approval/task completion/regrant or unknown-effect replay. Source/SDK changes invalidate pending source-bound tasks; never silently migrate their authority. No live GitHub/LLM/Core/ChatGPT connection is demonstrated here.
