# Default-off core executor preview — source-only candidate

This package is a patch for the existing GPT MAX core base commit `7a6ba76696ac004afb61d6319f7b6e4c84f68e4e`. Local candidate commit: `446f42b766a09f3d8f32390ee76e1de45a938399`. No production merge, deployment, environment change, model call or Actions job is performed.

Four changed files: worker/execution-policy.mjs, worker/index.js, test/execution-preview.test.mjs, docs/EXECUTOR-PREVIEW-CANDIDATE.md. Generated build metadata is excluded; run the existing build after applying in an isolated checkout. The source fingerprint and bundle digest in verification.json are local candidate outputs, never production release identity.

The exact server flag GPT_MAX_EXTERNAL_EXECUTOR_ENABLED is unset in production. Missing/false/unknown values hide the preview before DB/body/input access. Even true enables only an authenticated, project-scoped read-only preview; it always denies dispatch, grant issuance, material export and task transitions. No native MCP tool is added and the20-tool catalog stays unchanged. There is no transport, live model, grant signer or SDK import in Worker.

Preview preserves original handoff revision/hash across unrelated project changes and rejects task edits, terminal/unstarted/blocked tasks, stale revisions, incomplete registry and foreign scope. It returns hashes and fixed candidate engine metadata, never instructions or source text. The requested engine is separate from the unchanged registry assignee. A valid preview is not a signed execution grant or a lease. Only existing audit rows may be written when the experimental route is enabled.

Validation:19/19 targeted tests,339/339 full local regression including those19, two byte-identical local builds, forward apply-check on base and reverse-check on candidate. Local D1/identity/task fixtures are synthetic; none is owner approval, Android attestation, a production task cycle or SDK execution. Prior real SDK bridge PASS remains run40460257583 at Lab main993b8505.

Apply only in an isolated existing core checkout:

```
git apply --check /path/to/core.patch
git apply /path/to/core.patch
node --test test/execution-preview.test.mjs
npm run build
node --test test/*.test.mjs
```

Production integration still needs owner-confirmed execution grants, explicit material export scope, protected broker/OS boundary, authenticated transport, replay/lease/cancel reconciliation and an agreed compute/model budget. The existing personal source import, complete and separate verify are preserved. This candidate is not authorization to publish or enable anything.
