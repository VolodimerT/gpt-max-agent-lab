# SDK Broker v2 — isolated default-off candidate

CURRENT SECURITY HOLD (2026-10-28): the P0 candidate requires independent owner confirmation and a separately retained continuity witness before pinned SDK issuance. Historical PR10 source pins and registered workflow remain immutable but are SUPERSEDED FOR SECURITY ACTIVATION. Do not dispatch the old workflow as proof of these fixes. Prepare a newly reviewed runtime/harness and exact owner gate only after independent P0 review; no workflow change or Actions job is authorized here. See `P0-SECURITY-REMEDIATION.md`.

Base Core `96f89d992dcb0f65f69758a08d7e94030b06030f`. The prior actual SDK transport run40558397092/job122380526821 at Lab ee380f3a remains immutable historical calibration. It is not replayed or rebound to this changed host source. This candidate is NOT activated/deployed and has no new SDK/Actions/provider execution.

## Concrete change

Separate v2 capability/result/Core receipt and Ed25519 signature domains bind the mode and trusted interpreter/runner/lock/SDK source pins at issuance. Legacy v1 semantics and domains are preserved; neither direction accepts the other profile. The policy must still be current, personally confirmed in the existing synthetic approval protocol, grant-bound, one-use and retained-anchor checked. The v2 capability additionally pins the execution profile selected by the reviewed trusted host configuration; a historical standalone smoke is never authorization.

Core and Broker require their own `sdkV2Enabled=true` AND an exact validated `sdkProfile`; omission remains off. The transport requires `asBrokerV2Tool({enabled:true})` and its existing transport/SDK execution flags independently. `asBrokerFixtureTool()` still refuses pinned_sdk_scripted. No startup/server or Worker path enables v2. Profile selection is host configuration, never a task argument. Actual v2 SDK mode is prepared but NOT_RUN.

Two honest profiles are retained:

- `contract_fixture`: real stdlib Python child, no SDK import/model calls; v2 result/receipt explicitly requested_engine_executed=false.
- `pinned_sdk_scripted`: pinned SDK0.24.0, two ScriptedModel calls, one fixed hash, provider/network/cost0. Separate actual SDK execution gate is still required. NOT_RUN through v2 Broker in this stage.

The result embeds a bounded8KiB request/response/unsigned transport-receipt transcript, checks context/material/budget/source/nonce/run/lease/expiry, and signs its digest and the full result. Core signs a new receipt binding the signed result hash, profile, transcript, lease and verified journal head only after current policy and authority result fence pass. Child success labels cannot change the mode or authority. Signing keys, mTLS keys and approval receipts stay host-only; no production memory/task text is exported to Python. No automatic Agent MAX task complete/verify.

## State and recovery

The existing atomic start fence and outside-backup anchor are unchanged. v2 capabilities include the profile inside the capability hash spent by those ledgers. An old/unspent v1 capability cannot upgrade; a changed v2 profile cannot downgrade/rebind. Broker restart, lost complete response and status reconciliation never restart an ambiguous tool. Replay after both local host stores are lost is denied by the retained anchor in a real local D1 test. Cross-process SDK RunState recovery remains unsupported.

Historical backup readers and independent verifier now recognize v2 domains and transcripts without treating restored history as fresh authority. Existing v1 backups remain readable. Older readers without v2 support reject v2 histories; no backward compatibility with an old reader is claimed. No production backup/restore/schema change occurred.

## Validation scope

Targeted tests run the real stdlib Python fixture and actual local Core/Broker, SQLite journals, mTLS, existing Miniflare/D1 personal-confirmation fixture, atomic authority fence and retained anchor. In-flight fault cases use explicit inert Node tools with zero Python/SDK execution; they are not fake SDK packages. Tests cover default-off and cross-profile rejection, signatures and binding tamper, replay/restart, prelaunch cancel, late cancel/timeout/stale policy, in-flight abort/timeout/stale authority, crash boundary, lost-result-ack recovery, signed backup/history verification and loss of both host stores with retained anchor.

The independent `verify-sdk-broker.mjs` imports no Core/Broker/contract validators, and uses the existing separate transport-format verifier. Its actual generated proof is `contract_fixture`, SDK_execution_reported=false, SDK_execution_attested=false, LLM=false, production=false. Signed protocol fixture proof must never be described as a real SDK Broker execution. Test-generated signing keys are ephemeral/public-only evidence; no production key or owner grant is used.

Reproduce in an isolated exact Core checkout with existing lock dependencies:

```sh
npm run build
node --test test/sdk-broker-v2.test.mjs
node --test test/*.test.mjs
node experimental/protected-execution/verify-sdk-broker.mjs SYNTHETIC_V2_WIRE_JSON CORE_PUBLIC_PEM BROKER_PUBLIC_PEM
```

The build fingerprint excludes experimental host modules; their Git/source SHA pins are separate. Generated Worker build-info is not part of the source-only delta and is regenerated by the standard build. Production Site31/stable1.0/r14 is unchanged.

## Next gate

First review the exact isolated candidate/source pins and local tests in the draft PR. No merge, SDK Broker activation, workflow registration or fifth Actions job is authorized by this candidate. A future actual v2 SDK Broker cycle requires separately reviewed packaged runtime/harness, explicit activation/job approval, exact future registered main SHA, fresh included minutes>=10 and blocked overages. The old fourth-run workflow is first-run-only and MUST NOT be rerun or weakened.

NOT_VERIFIED: actual SDK execution through v2 Broker/Core acceptance, malicious privileged host/immutable filesystem, OS sandbox, production PKI/rotation, all-store+anchor rollback, cross-process SDK recovery, user task execution, AI Critic, Work/Codex direct dispatch, multiagent autonomy. Synthetic local protocol PASS and historic standalone SDK PASS are separate evidence.
