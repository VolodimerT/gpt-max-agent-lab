# A2 host port and future Core / Android contract

## Implemented Python interface

Host instantiates TrustedGitHub(transport, authorized=True, transport_kind='host_read_only') only after its separate owner/network configuration is approved. Tests use transport_kind='contract_fixture'. Neither mode is a signed Core grant. Runtime(project,run_dir,anchors,github=adapter) uses the existing planner, journal and verifier. No new HTTP or MCP endpoint is introduced.

Every call requires repository exactly VolodimerT/gpt-max-agent-lab; extra fields/type coercions are denied. SHA means lowercase full40-hex Git commit, never a movable ref.

| Operation | Additional typed fields | Fixed GitHub GET path |
|---|---|---|
| github.repository.read | none | repository metadata |
| github.branches.list | none | branches |
| github.pull_requests.list | none | pulls?state=open |
| github.pull_request.read | number:int,sha:str | pulls/{number}, returned head must match |
| github.pull_request.files | number:int,sha:str | pulls/{number}/files with pre/post head and changed_files count |
| github.diff.read | base:str,sha:str | compare/{base}...{sha}; capped/ambiguous result rejected |
| github.commits.read | sha:str | commits/{sha}, paginated files and returned sha checked |
| github.actions.status | sha:str | actions/runs?head_sha={sha}; exact result head/count checked |
| github.source.read | sha:str,path:str | contents/{encoded_path}?ref={sha}; regular UTF8 file only; blob/size verified |

Transport get(path,query) returns Response(status,headers,body); it never receives arbitrary hostnames/methods or model credentials. A real implementation must reject redirects and bound raw bytes before decoding. Adapter's parsed-body checks are an additional layer, not a substitute. No automatic retries after403/429 or uncertain failures. Host must not turn connector unavailability into fixture results.

API receipt fields: operation,data,transport_kind,source_profile,uri,revision,sha256,observed_at,completeness,verification,trust,receipt. receipt is SHA256 canonical input/output binding, not a signature. Tool Registry wraps it with source/profile/revision, source completeness and the existing external-intent-bound provenance/binding. Full report claims reference actual call IDs. Request path plus pinned input identifies query SHA; source URLs alone do not establish freshness. Final HEAD checks are point-in-time observations, not an atomic repository-wide snapshot.

## Future trusted Core/Broker mapping — disabled

Use existing CORE-INTEGRATION.md/P0.7 contracts only. W2 source recovery is not assumed complete; require its accepted full source identity, full regression and independent review before connection. Resolve actor/project/revision/handoff/policy/source pins; preserve original Core hashes separately from A2 canonical hashes. Validate independent owner challenge/nonce/TTL/revocation, witness and audit roots outside agent custody.

Current sha256_synthetic_text capability cannot authorize these GitHub operations. New reviewed scope/allowlist and trusted host adapter are prerequisites; no widening or unsigned downgrade. Existing Core.issue/approvalReview are host methods, not public endpoints invented here. Preserve Broker submit/status peer, capability/run/lease bindings and signed receipt validation. Existing receipts carry task_transition:false. A2 RESULT_VERIFIED does not set owner done/verified; source/task import remains owner-confirmed prepare/commit plus separate verification review. Unknown outcomes allow status/readback only, no new execution identity to repeat effects.

## Android Control preparation — interface proposal, not deployed routes

A future authenticated host may expose bounded read-only projections of existing status/checkpoint/report/trace: task_id, revision,state,reason,budgets,source freshness,coverage,claim classification and receipt references. Return LIVE_NOT_CONNECTED/UNVERIFIED/INDETERMINATE explicitly. Require owner/project scope; no credentials, arbitrary paths or raw private memory. Escape source text as data; never render raw source HTML or execute links/instructions.

Cancellation and grant changes require a separately reviewed write boundary, fresh owner authority, revision checks and audit; not the read projection. No Android plugin installation, external dashboard, automatic approval or production connection is implemented by this contract.
