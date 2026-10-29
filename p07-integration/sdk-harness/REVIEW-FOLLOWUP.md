> Historical PR12 document retained for provenance; P07 status and pins are in README.md and source-pins.json.

# Same-author review follow-up — 2026-10-29

Reviewed PR12 at b08359d23f94e1878fc7b625c6af6b26c1a69635.
This is a same-author follow-up, not independent approval or permission to run SDK.
GitHub had no submitted PR12 reviews when checked. SECURITY_HOLD remains.

Confirmed defect: verify-source.py used Python assert for source/archive integrity
checks. With a synthetic comment appended to runtime/worker/sources.mjs, the
normal interpreter rejected the bytes, but python -O returned exit0 and
PASS_ARCHIVE_SOURCE_BYTES. PYTHONOPTIMIZE also removes assert statements.
This affected the standalone archive verifier; verify-package.mjs still rejected
changed pinned bytes and the SDK CLI/programmatic execution hold was unchanged.

Replaced assertions with explicit checks that raise on failure in every Python
optimization mode. Runtime entries must also carry their exact runtime-relative
core_path, so removing that field cannot silently exclude a runtime file from
the archive comparison. Tests exercise original bytes, runtime tampering,
archive-digest mismatch, stale candidate and missing runtime provenance under
normal Python, -O and PYTHONOPTIMIZE=1. Source snapshots, protected-execution
contracts, owner/witness/audit gates and execution authorization do not change.

The manifest and provenance remain inputs pinned by the reviewer. These checks
do not provide independent custody or defeat a privileged attacker replacing
the verifier, manifest and source together. Candidate archive provenance, the
historically carried SDK lock and omitted owner attestation retain their stated
limitations. No independent Core checkout or full Core regression is claimed.

The initial test attempt in the restricted execution sandbox failed with
spawnSync python3 EPERM, before testing verifier behavior. It is not a passing
regression run. Final validation uses the local host execution permissions
already needed by Miniflare/mTLS fixtures; evidence/ records its result.

Next gate: an independent reviewer must check the latest PR12 commit, its
source-pins.json digest and SHA256SUMS, this defect/fix and candidate provenance.
Real owner-device, external witness, OS sandbox and end-to-end SDK execution
remain NOT_VERIFIED. No SDK, LLM/provider, Actions, production or merge is run.
