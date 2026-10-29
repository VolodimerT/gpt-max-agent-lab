# A2 IN PROGRESS — not a completed integration

Base A1.1 PR17 c085dea86ff38e70b813d7c4b39d2e9be981a02a verified via GitHub.
Initial host-owned transport protocol and fixed-operation typed admission added.
Six new tests pass with original80: 86 total, zero skips.
LIVE_NOT_CONNECTED. No real credentials, grants, provider or Broker use.

Implemented initial guards: repository scope, no arbitrary URL or write operation,
request/decoded size limits, HTTP/rate/redirect and incomplete pagination rejection,
secret scanning, receipt digest, source metadata, untrusted content label.
The host port is a protocol, not a verified network client. It must reject redirects
and bound raw response bytes before decoding. authorized=True is local host setup,
not independent owner approval. No model can construct transport through this API.

NOT IMPLEMENTED: full pagination, pinned file decoding, complete diff/commit retrieval,
pre/post PR HEAD checks for files; these operations explicitly deny. Runtime registry,
adaptive research DAG, result claim/evidence classifier, report/backlog generation,
new recovery/revocation integration tests, actual live proof, Core bridge, Android
Control remain pending. The new module is not yet wired into canonical Runtime.
No new Planner/Runtime/Verifier introduced. SECURITY_HOLD remains.

Inherited A1.1 source manifests/evidence describe its pinned baseline, not this A2
candidate. A2-SOURCE.json seals this checkpoint's new files; regenerate the complete
release manifest and execute SDK/full demos only after completing integration.
Initial shell attempt used a duplicated relative directory and wrote no files;
corrected before actual implementation. tests-initial.log records real final86 run.
