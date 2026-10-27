# Source integrity follow-up — core 432451cf53b2921c69d983e8da60226fc62014dc

26/26 targeted and439/439 full local PASS;two identical builds. Fixes clean-status hidden source substitution and stale Python bytecode reads. See verification.json security_fix and docs inside cumulative patch. Actual SDK NOT_RUN. Inert Git fixtures are never imported as SDK. Historical signed wire evidence below belongs to prior core52435944 and is not rebound to this commit; the updated runtime is separately contract-smoke tested.

Apply ONLY the cumulative805→432451cf53b2921c69d983e8da60226fc62014dc delta with current SHA, not the prior delta on top. Lab main/PR5/PR6/production unchanged; no merge/job registration/dispatch. Owner gate remains a separate exact decision for Lab-only merge/registration and ONE fourth free-only job after fresh quota/blocked-overage verification. No real model/provider/grant/private export.

---

# SDK transport adapter — contract path tested, actual SDK path NOT_RUN

Exact Core base805725b89e2ccee7a3553210f86776cfa1b93412 from PR6. Apply ONLY sdk-transport.delta.patch after base/hash/apply-check. This Lab repository carries a source package; PR6/PR5/main and production are not changed by this candidate.

New host→Python transport: default-off, interpreter/runner/source/lock pins, fixed synthetic request with fresh nonce and task/run/lease/handoff IDs, sanitized environment/empty cwd, bounded stdin/stdout/stderr, canonical strict output, cancel/timeout/kill and no retry. Fixed fixture mode truthfully says SDK_executed=false. Separate pinned SDK0.24.0/ScriptedModel source runner is prepared and owner-gated; SDK/runtime absence never falls back to fixture. Actual SDK mode is NOT accepted by current Broker fixture profile. Real SDK Broker provenance activation remains future reviewed work.

20targeted/433full local PASS;real mTLS Core→retained-anchor Broker→real stdlib Python fixture→signed result/receipt;two identical Worker builds;separate signature/journal verifier and unsigned transport-binding verifier PASS. No new SDK/LLM/provider/job/install/paid resource or real owner grant. Existing requirements lock43pins/691hashes is copied byte-for-byte. Historical three SDK jobs are not rerun or rebound.

runtime/ contains exact self-contained copies of the tested modules/child and lock for a FUTURE isolated job without private Core data. workflow.candidate.json is a dormant template OUTSIDE .github/workflows. It has NOT been registered/dispatched. It requires private exact repo/actor/main/reviewed SHA,first run/attempt,default-false explicit owner/free flags,ten-minute limit,READ permissions,exact three successful prior runs,40-SHA actions,Python3.12.14/Node24.22.1,hash-locked wheels,no cache/artifact export. Owner must freshly verify included minutes>=10 and blocked paid overages. No current billing/quota is claimed.

Reproduce locally in an isolated matching Core checkout with existing package-lock dependencies:

```sh
git apply --check /path/sdk-transport.delta.patch
git apply /path/sdk-transport.delta.patch
node --test test/sdk-transport.test.mjs
node experimental/protected-execution/sdk-transport-smoke.mjs --contract-fixture
npm run build
node --test test/*.test.mjs
npm run build
```

The packaged runtime also supports `node runtime/sdk-transport-smoke.mjs --contract-fixture` and `node runtime/verify-sdk-transport.mjs contract-smoke.json`. Independent verifier validates format/bindings,NOT physical SDK execution or authorization. Full protocol/limits/owner gate:docs/SDK-TRANSPORT-ADAPTER-CANDIDATE.md inside delta. Worker fingerprint excludes experimental modules;Git/file hashes cover all12changedfiles.

To obtain a real NEW SDK smoke, separate owner authorization is required for Lab-only reviewed merge/registration and ONE fourth free-only job (or a separately authorized existing isolated runtime). Registration must occur on default branch before dispatch; use the exact FUTURE reviewed registered commit as lab_commit. There is no active run link now. Do not reuse old workflows/approval sessions or rerun previous jobs. Production Site31/r14/8/7 remains unchanged. No production deploy/flag/grants/private export,provider key/payment/resources or schedules authorized.

NOT_VERIFIED:actual SDK path through this adapter,SDK Broker activation,OS sandbox,external-host trust and all-store+anchor rollback. Python audit/process separation are not OS isolation. Fixture success is not SDK success or an autonomous multiagent system.
