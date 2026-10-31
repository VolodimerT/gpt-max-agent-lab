# Langfuse configuration binding fix — 2026-11-01

SECURITY_HOLD. Isolated candidate based on exact PR19 HEAD fc76b67da6dd8364009fa44fa0e86f0f4bbad46f. No runtime activation, production change, merge, cloud request, SDK/provider call or permission expansion.

## Confirmed issue

create_observer(env=...) checked the supplied mapping for EU region and credentials, then called the client factory with only should_export_span. The real Langfuse constructor therefore read its own process environment, potentially selecting different credentials or an unapproved host. Existing six tests did not inspect constructor arguments. An additional negative-control test fails against PR19 with missing public_key; the constructor error test also fails because arbitrary constructor details escape.

## Correction

Pass the validated public_key, secret_key and fixed EU base_url explicitly to the client factory. Disabled mode still imports nothing and creates no client. Import/constructor exceptions now expose only observer_initialization_failed, with suppressed traceback chaining. Existing event whitelists, payload validation and runtime handling are unchanged. No alternate Planner/Runtime/Verifier was added.

## Actual verification

- Python 3.12.14, standard library only.
- Two new negative-control tests against original PR19: expected 1 failure + 1 error.
- Targeted fixed observer suite: 8/8 PASS, zero skips.
- Full available A1.1/A2 plus observer unit suite: 110/110 PASS, zero skips.
- Same 110 tests under python -O: 110/110 PASS; repeated execution is not another 110 distinct tests.
- 37 reconstructed source/test/config files match pinned Git blob identities; only the two intentionally edited Python files differ. A transient extra final LF introduced during local materialization was removed after explicit blob comparison before final complete regression. Preliminary local runs remain historical; final exact-source logs are authoritative.
- Raw normal/optimized/negative-control logs and file verification inventory are in evidence/total-upgrade-20261101/.

## Limits and remaining gates

Langfuse and Agents SDK packages are not installed here; no real SDK export or cloud delivery is proven. SDK version/dependency pinning, default OTel context inheritance, metadata leakage and singleton client reuse still require isolated process tests before activation. A name-based should_export_span whitelist alone is not a complete payload sanitizer. Explicit constructor binding fixes the demonstrated mismatch; it does not attest an existing SDK singleton's configuration. Previously exposed secret must be revoked by the owner before any network test; replacement secrets belong only in approved secret storage.

This unit suite is not the missing full Core regression. Original Core eafd75c9243c12657255564cabdf3642b0ac8dbe Git object still returns NOT_FOUND in this repository. Prior W2 identified 30 missing build-scope paths and an intentionally failing release-attestation privacy stub. No source gaps were invented or reclassified as recovered. The P0.7 derivative remains partial, and A2 live port remains unconnected to canonical Runtime.

Langfuse primary API references checked 01.11.2026:
- https://python.reference.langfuse.com/langfuse
- https://github.com/langfuse/langfuse-python/blob/main/langfuse/_client/client.py
- https://github.com/langfuse/langfuse-python/blob/main/langfuse/_client/resource_manager.py

Existing Lab Actions inventory still has four historical runs; no current run on PR19 or this fix was dispatched. The 110-test results above are local execution evidence.
