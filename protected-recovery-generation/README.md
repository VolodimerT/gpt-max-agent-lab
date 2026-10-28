# Synthetic protected recovery generation — NOT production integration

Apply ONLY recovery.delta.patch to EXACT core base5b3d182d41a46396d7c75ddfa966a2884a6769ef from draftPR5/current Labhead69c92dad. This Lab repository carries a source package, not the Core checkout. If starting earlier, use the matching latest PR4/PR5 deltas in order and check exact base/hash; do not apply alternative old+new versions together. PR5 stays unchanged.

Adds a separate retained RecoveryAnchor, a guarded recoveryPolicyAuthority profile, signed bounded backups, caller-pinned inner capability/result/receipt verification, immutable tombstones across generations, pending/active restore protocol and history-only host restore. New D1 tables/installers are synthetic-only with fixed actor/project; no production migration/route/config/schema/data/access/flag/schedules changed. Legacy bare PR5 authority is not automatically recovery-protected.

A restore increments generation and changes epoch before activation. Old capabilities/policies cannot execute; consumed identities remain spent in the anchor. Request retries preserve the same pending generation; corruption/wrong project/store/key/nonempty target is rejected. Exact controlled-history and authority rows are compared before activation. Faults before import and after completed import are tested; no old task is auto-resumed or verified. Caller must stop both hosts; quiesced=true is not remote attestation. The anchor and all private keys are EXCLUDED from the backup.

14targeted/413full local PASS,2byte-identical Worker builds,read-only independent machine backup verifier PASS. Synthetic signed backup + PUBLIC keys are supplied for repeat verification. No real memory/owner approval/model/SDK/provider/new Actions job or paid resource. Node24 built-ins and existing locked Miniflare only,no installation. Worker fingerprint excludes experimental host modules: all6changedfiles are separately SHA256/Git pinned.

Reproduce in an isolated matching Core worktree:

```sh
git apply --check /path/recovery.delta.patch
git apply /path/recovery.delta.patch
node --test test/protected-recovery.test.mjs
npm run build
node --test test/*.test.mjs
npm run build
node experimental/protected-execution/verify-recovery.mjs /package/synthetic-recovery-backup.json /package/backup-public.pem /package/core-public.pem /package/broker-public.pem
```

See docs/PROTECTED-RECOVERY-GENERATION.md INSIDE patch for APIs, trust boundaries, recovery stages and partial-failure behavior. A partial import with no final metadata stays blocked: retry into another EMPTY isolated target; never overwrite a live DB. Independent verifier PASS validates HISTORICAL integrity, not current execution authority.

NOT_VERIFIED: rolling back the retained anchor together with all other stores, malicious privileged host, external monotonic storage, physical/multi-host crash recovery, production PKI/key rotation,OS isolation,actual SDK transport or LLM. A test anchor file is not an external trusted service. Worker threads/Python audit hooks are not OS sandboxing.

No merge/production deploy/flag/real grants/private export/fourthActions/provider/payment authorized. Production remains Site31/stable1.0/r14/8heads/7sources. Next isolated work: pinned SDK transport adapter/preflight. Actual execution on a new host or fourth job needs a separate specific owner authorization.
