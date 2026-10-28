# Protected Execution Broker P1.1 — isolated synthetic patch

Apply ONLY protected-broker.delta.patch to the exact core base fa66fa47b0fb01d7266e371d9425e92e39c0e9ae from draftPR4. This Lab repository is a package carrier, not the Core checkout. If starting from stable7a6, first choose PR4 cumulative patch and verify its hash; do not apply both PR4 alternatives. This delta is additional to PR4, not a replacement of its history.

Includes15new source/doc/test files; no existing production Worker route, dependency, production schema, flag, access, schedule or data changed. New fence tables exist only in local synthetic D1 fixtures. Node24.22.1 built-ins only for host; existing locked Miniflare for synthetic PR4 compatibility fixture. No package installation or Actions job.

Real local mTLS with reciprocal CA/hostname/certificate pin validation; distinct Ed25519 capability/result/receipt signatures; SQLite WAL/FULL atomic issue/claim/start transitions, one use, leases, revalidation, cancellation/timeouts, queue resume, lost-response recovery and no re-execution after ambiguous crash. Default off. Scope one fixed synthetic hash,0toolnetwork/0provider/0cost/no private export. Capabilities are tied to PR4 approved policy receipts, ORIGINAL handoff10 and current project revision/epoch/task/engine/material pins. This uses Node fixed-tool, NOT the requested SDK engine; result explicitly says requested_engine_executed=false.

39targeted/399full local PASS; two identical Worker builds; separate offline signature/output/journal verifier PASS. The packet contains only synthetic proof and PUBLIC keys, never CA/client/server or signing private keys. A real abrupt Broker child-process exit after durable start was tested. Worker threads are NOT an OS sandbox. Control-plane loopback TLS traffic exists;0network means the fixed tool, not the transport.

Reproduce in a separate core worktree after apply-check and matching delta:

```sh
git apply --check /path/protected-broker.delta.patch
git apply /path/protected-broker.delta.patch
node --test test/protected-broker.test.mjs
npm run build
node --test test/*.test.mjs
npm run build
node experimental/protected-execution/verify.mjs /package/synthetic-cycle.json /package/core-public.pem /package/broker-public.pem
```

Use existing package-lock dependencies. See docs/PROTECTED-EXECUTION-BROKER-P1.1.md INSIDE delta for trust boundaries, all files and limits. verification.json and source-files.sha256.json pin exact tested source. Existing Worker build fingerprint does not include experimental host directory: separate source hashes and Git identity are required.

The follow-up adds a local authority-D1 atomic start/result fence. One INSERT SELECT checks revision/epoch/policy and task heads while consuming a unique identity; eight concurrent consumers yield one winner. Changes after the final policy read, lost consume response and missing/denied fence refuse execution. Authority is spent BEFORE host CAS; partial failure burns permission. Installation is explicit synthetic-only; no production D1 schema is changed. D1 and host SQLite are not one distributed transaction. NOT production-ready: external-host fence/config propagation and operational provisioning are unverified. External-host PKI/key storage/anti-rollback/OS isolation and SDK wiring remain NOT_VERIFIED. Simultaneous rollback of both ledgers under unchanged keys is not prevented. Exactly-once external side effects are not established. No Agent task complete/verify is performed.

No merge, production deploy/flag/real grants/export/model calls or fourth Actions job is authorized. Local authority-fence work is complete; continue isolated recovery-generation/backup compatibility and SDK transport review; real host/PKI/deploy/resources/jobs need separate owner authorization. Production remains stableSite31/r14/8heads/7sources, Labmain993b8505 and3historicaljobs.

Current tested core commit 5b3d182d41a46396d7c75ddfa966a2884a6769ef; parent4074281. The PR5 initial package remains in Git history972b8b40. This delta still targets fa66 and replaces the initial P1.1 delta: apply ONE current delta, not both old and new.
