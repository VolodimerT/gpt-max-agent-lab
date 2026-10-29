# P0.7 fixture-only SDK Broker compatibility

Imported from exact PR12 a51d4d0136b9dd147fbde2b36f1ddb7256cf3d8e into this separate namespace. The complete available corrected partial source is packaged in runtime/. This is NOT the original complete Core Git tree and NOT a deployable release. Full regression is FULL_REGRESSION_BLOCKED.

The core_candidate pin is deliberately a p07-partial-closure-sha256 identifier, not the unverified eafd Core Git SHA. verify-source.py reproduces archive → exact PR13 scoped delta → exact P07 delta and compares every runtime byte. Both Node and Python verifiers require the complete reviewed runtime path/content set. Original provenance archives and carried dependency/privacy limits remain explicit.

Programmatic and CLI SDK activation remain unconditionally denied. Only local contract_fixture execution with synthetic independent owner/witness/audit keys is allowed. No real owner/device, witness deployment, SDK, provider, Actions or OS sandbox attestation is claimed. The offline GitHub correlator retains synthetic test cases; none of its generated metadata is real Actions evidence or authorization. No workflow is registered for this namespace.

From this directory, with the pinned Node dependencies installed at package root:

```sh
node verify-package.mjs
python3 verify-source.py
python3 -O verify-source.py
PYTHONOPTIMIZE=1 python3 verify-source.py
node --test --test-concurrency=2 test/*.test.mjs
node smoke.mjs --contract-fixture /tmp/gptmax-p07-local-proof
node verify-proof.mjs /tmp/gptmax-p07-local-proof/p0-sdk-broker-fixture.json /tmp/gptmax-p07-local-proof/fixture-public-roots.json
```

See ../SDK-COMPATIBILITY.md and ../REPRODUCE.md for integration mapping and exact evidence. CORE-COMPATIBILITY.md and REVIEW-*.md retain historical PR12 review context only.
