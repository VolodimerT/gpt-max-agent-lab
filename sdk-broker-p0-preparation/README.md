# P0 SDK Broker preparation — fixture only, NOT registered

Current repack: see [CORE-COMPATIBILITY.md](CORE-COMPATIBILITY.md) for the b2→eafd75c
delta, archive provenance limits, local evidence and next review gate.

Successor to the historical PR10 harness, in a separate package namespace. Core eafd75c9243c12657255564cabdf3642b0ac8dbe is the compatibility target. Earlier full Core regressions remain historical; this package has its own new preparation suite. No production changes, workflow files/registration, merge or Actions execution.

The old harness did not supply current independent owner/witness gates or audit proof. This package reuses the exact current synthetic D1/mTLS/stdlib Python fixture, captures owner public decision/one-use start/witness proof, binds the signed v2 Core receipt to a signed audit checkpoint and checks the current local D1 prefix. One child, one authority/anchor/owner/witness spend, submission replay with no second child, unchanged synthetic task and no approval in child input are required observations. They are author-run host observations, not independent OS attestation.

Five public test roots are generated ephemerally on the fixture host. They are exported separately from the proof, explicitly labelled synthetic_host_generated_test_roots, NOT an actual owner device or independently deployed witness/signer. No private key is serialized. Passing verify-proof requires the separately supplied public-roots file; a digest of that file must be supplied in independent operator review for job correlation. Mere separation into two files does NOT establish independent custody. Current/latest revocation/checkpoint state and physical owner confirmation remain unverified.

Public verification covers receipt-marker/external-pin bindings; it does not export/recompute historical audit row bodies or prove current permission. A signer service, durable external trust custody, PKI/rotation, OS sandbox and protection from privileged host/global rollback are absent. No real owner grant, private project data or live model/provider/user task is used.

SDK mode is unconditionally rejected by both CLI and programmatic entry. Historical --owner-confirmed-fifth-synthetic-job text is not accepted as permission. Default transport/Broker gates are off. preparation-plan.json is a non-executable review plan, NOT a workflow candidate. There is no SDK activation switch in this package; activation needs a newly reviewed source change and separate exact owner/job authorization. No execution consent is inferred from continuation messages.

Local use with existing locked dependencies:

```sh
node verify-package.mjs
python verify-source.py
node --test --test-concurrency=2 test/*.test.mjs
node smoke.mjs --contract-fixture /absolute/isolated/output
node verify-proof.mjs /absolute/isolated/output/p0-sdk-broker-fixture.json /absolute/isolated/output/fixture-public-roots.json
```

No npm install/SDK download is automatic. Package root npm test runs only the preparation suite. Runtime package.json is exact Core metadata, not an instruction to run its old release scripts. The actual owner identity/chat release attestation is replaced by a clearly labelled fail-closed privacy derivative; privacy-derivatives.json records the original hash. All other imported runtime bytes are pinned to Core. The stub prevents release acceptance: this is not deployable, a complete Core archive or an audit of omitted owner-attestation data. Worker build metadata is unchanged committed data and is not a fingerprint of this package; source-pins.json pins host/runtime/package bytes separately.

verify-job.mjs prepares offline correlation of operator-fetched run/job/log/commit/tree/manifest/workflow metadata, separately held review pins and public roots. It validates source blobs, exactly four historical runs plus one prospective first/attempt1 job, one standard Linux job<=10min and exactly one public proof marker. Its test GitHub objects and workflow text are explicitly fixtures, never actual run evidence; no fabricated run/job/log readback is saved as a deliverable. The final SDK verifier and emitter reject the real local fixture proof. No positive real-SDK/job-emitter result is claimed.

Future gate: independent exact-source review; separately reviewed SDK activation/harness and real bounded workflow; exact owner authorization for registration/one fifth job; fresh>=10included minutes/blocked paid overages, exact registered main/source/workflow hashes and no previous new-workflow run. Source/proof correlation does not verify billing or owner job permission. Old sdk-broker-smoke and registered sdk-broker-v2 workflow remain untouched on SECURITY_HOLD. Main is not modified.
