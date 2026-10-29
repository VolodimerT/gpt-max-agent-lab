# A2 Trusted GitHub Tools — isolated integration

Continues PR17 c085dea86ff38e70b813d7c4b39d2e9be981a02a. Tested implementation bd2eef4ca7c4e736da8c14a549601e9a43133e57. One Planner/Runtime/Verifier; research.py contains observation transforms, not an executor or authority issuer. No PR14 engine or Core/Broker code imported.

## Run

```sh
cd agent-engine-a1
python3 -B -m a1.research_demo --output /tmp/gptmax-a2-analysis
python3 -B validate_a2.py --output /tmp/gptmax-a2-scenarios
python3 -B -m unittest discover -s tests -v
python3 -O -B -m unittest discover -s tests -v
```

Use new output directories. This harness uses offline contract fixtures only. Runtime/Tools can accept a TrustedGitHub instance supplied by a trusted host; no credential discovery or model-facing transport configuration is implemented. LIVE_NOT_CONNECTED is the delivered connection status. Existing GitHub connector lookups used to verify engineering pins are not engine-run analysis.

The optional A1.1 SDK environment remains supported, exactly pinned as documented in README. Final validate.py --sdk-root executed all102 normal/same102 optimized/16 actual ScriptedModel SDK tests and original8 demonstrations with15 expected command outcomes. validate_a2.py adds11 offline scenarios (not extra distinct tests), including actual crash87/new process, HTTP faults, secret/injection, syntax reproduction and cancel/revoke. No paid inference.

## Workflow

The same Planner begins with repository and open PR inventory. Committed observations expand the DAG to pinned PR metadata, exact-head CI, complete paginated file lists/available patches, up to two selected files per PR and repeated HEAD checks. A final freshness barrier depends on all selected source reads. The same Verifier reconstructs expansions from journal observation order and validates each plan version, typed contracts, receipts, goal/source bindings and report derivation. Cancellation/revocation and crash recovery remain Runtime responsibilities.

Limits: first two PRs sorted by number; at most two changed non-deleted files per PR, preferring test/spec paths; uncovered PRs explicitly reported. 30 tool attempts/task,120 active tool seconds,64KiB context,zero provider cost; each transport instance60 GETs, at most3 pages/operation,64KiB parsed response. Each tool performs at most5 HTTP requests, so persisted call budgets bound requests across restarts to150 even if the transport-local counter resets. Oversize content/incomplete pages fail closed, never fixture fallback. Conservative caps can block a large repository rather than produce a complete report.

Report claims carry URL, commit, retrieval timestamp, completeness, call ID, receipt hash and verification kind. API CI status is a confirmed observation, never proof of a source-code root cause. Missing CI is UNVERIFIED_RISK. Python sources receive bounded ast.parse (no execution/import); parse failures are scoped to the analysis Python3.12 interpreter, with target interpreter requirements explicitly unverified. No general semantic/static-security analysis or target-test execution is claimed. Backlog entries reference claim indices. Full source observations remain in trace; report includes receipt/source references instead of duplicating content.

## Security and source truth

Nine typed operations are registered in the existing Tool Registry (see A2-CONTRACTS.md). Only one fixed repository, GET paths assembled by host code, no arbitrary URL/redirect following, fixed rate/access errors, bounded scanning before persistence including decoded file text. Contents API blob SHA1/size and independent content SHA256 are verified; output/API receipts and outer Runtime bindings are checked by the sole Verifier. Diff/commit/file patches are always labelled partial: a present patch does not prove full patch coverage. Comparison endpoint caps/pagination ambiguity fail closed. Complete pagination means observed API-page coverage under host transport trust, not proof against a lying server.

PR/README/source text is untrusted data. It can neither register operations nor change scope/grants. Goal/policy/transport kind/source code are sealed; changing live vs contract-fixture transport on resume is denied. Fixture transport has its own contract_fixture source profile, fixture URI and LIVE_NOT_CONNECTED label, not a live-source success flag.

The transport protocol alone is not a network sandbox: a production host implementation MUST enforce fixed api.github.com GET, no redirects, TLS/peer policy, timeout and raw byte limit BEFORE JSON decoding, scoped owner-approved read-only credentials kept outside the engine/model/logs. authorized=True is local host setup, not independent owner proof. No such live host port was connected or authenticated here. Python audit hooks/synthetic anchors are not OS or owner-device attestations.

## Evidence and next connection

Current evidence: evidence/a2/release/ and evidence/a2/scenarios/. Raw failed development logs retained under evidence/a2/development-logs/. Earlier A1.1 evidence is historical. Current manifests/pins are A2-SOURCE.json and source-manifest.json; root SHA256SUMS excludes review directories to avoid recursive ZIP hashing.

Core/Broker remain default-off/SECURITY_HOLD. A2-CONTRACTS.md specifies future host mapping, no invented deployed API. W2 recovery completion is not assumed. Android Control preparation is a read-only status/report/trace projection contract, not a published app or plugin. Production Site31 1.0.0 revision14, grants, keys, workflows and old PRs remain unchanged. No deploy/merge/Actions dispatch/paid resources.
