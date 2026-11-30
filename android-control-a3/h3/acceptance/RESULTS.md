# H3.2 operational recovery acceptance

The engineering base is PR #33 at c16a70908dff20562965f5f0b45eef63ffc2f35c. PR #32 is an ancestor. PR #34 is a separate SEFIROT branch. The Android application code and APK are pinned by commit ea9685132a80512caee1f0c31cb5751feae44527. Later commits in this handoff add QA evidence. The synthetic Hub, worker, Engine, Broker and production code have no source changes from the base.

| Check | Observed outcome |
|---|---|
| Native package | APK for lab.h3, Android 8.0 or later, target 35. apksigner verifies v2 and v3. APK SHA-256 e9672b750b22469e828be056d7e20bfe03c3db196fe547734840af42b11e4a75. Disposable LAB signer. |
| Interrupted HTTPS request | The fixture closed the connection after receiving cancel. A fresh JVM restored the journal and sent the same path, body and receipt key. No automatic action replay on app launch. |
| Atomic local write | The production batch function made one Android Editor commit per logical transition. Fault injection exercised failure before commit, persistence failure, and pending-to-selected replacement. The test uses an Editor double. Physical AndroidKeyStore and flash durability require device acceptance. |
| Hub PostgreSQL | 14/14 on PostgreSQL 17, including native restore, scope, concurrent reservations, audit and replay. |
| Engine, Android Control service, Hub unit | 126/126, 36/36 and 12/12. Optimized Hub execution is a repeat. The initial concurrently loaded run observed RUNNING at the end of polling in two Control tests. Standalone rerun and clean gate passed. No timeout or assertion was relaxed. |
| Docker | 22/22 twice on actual Docker VFS, HTTPS, PostgreSQL, Redis and LAB worker. Unique scenarios 22. Container services match the pinned base. First gate stopped in the preceding Control regression. Its Docker stages were run separately. The second clean gate executed the full script. |
| Evidence and recovery | First restore rejected the corrupted copy before populating the target, verified two restored canonical results, fenced queued and spent identities and refused a nonempty target. See receipts from both projects. |
| Source security | Broker source verification passed. npm audit exit 0 on the installed-graph lockfile with zero reported advisories. No package upgrades or protected dispatch. |
| Work integrations | Read-only adapter contract tests 3/3 using injected tool responses. A live context call with the repository alias was rejected by connector schema. Work needs an authorised 32-hex project ID and exact revision to exercise the private connector. No owner record exported. |
| W5 and Core | Five clean anchor probes and three fault probes. Original W5 WAL/export bundle absent from checkout and supplied files. Incident ROOT_CAUSE_NOT_CONFIRMED. The requested Core Git object is absent locally and GitHub returned 422. SECURITY_HOLD stays active. |
| Physical Android | NOT_TESTED. The device install, force-stop, reconnect, private CA, and OS keystore tests are in the H3 README. The JVM tunnel is the same Kotlin transport code, using a disposable LAB SSH host and real Caddy HTTPS. |

## Independent Work acceptance

1. Check out the PR head, verify the git base and run `sha256sum -c SHA256SUMS` from this directory. Match the installed APK signer to signer.txt. Use the parent README for isolated device setup and network-fault exercises.
2. From infra/ai-hub run `sh scripts/prepare-wheels.sh /path/to/trusted-ca-bundle` and `sh scripts/ci-lab.sh /new/private /new/evidence`. Use a disposable Linux Docker host. The first wheel download in this environment needed the host CA bundle. TLS verification remained enabled.
3. Match the source ID, mission revision, evidence hash and verification status. Check a second run or cancel uses the recorded request key. Check a token for a different project receives an authorization denial. Treat the fixture tool outputs as synthetic.
4. Supply original W5 DB, matching WAL and external anchors from the same capture, full export and its integrity manifest, and verified Git object provenance for the original Core before considering any protected release. A Work connector review should use the owner's chosen project and fixed revision. The Android Hub plan review and canonical verifier are separate from that private Critic. End-to-end protected or paid execution is blocked.

The final Kotlin client used SSH forwarding and verified HTTPS to the second restored stack. Mission 8eeffdb79ffe4a0c905aab5610336675 completed, its scoped memory entry was VERIFIED, and an independent mission was cancelled. The client replayed all four request types, checked a forbidden project received HTTP 403 and rejected an invalid project identifier. See final-kotlin-e2e.log and qa/Live.kt. This run used the JVM transport and the synthetic host executor. Physical Android acceptance and an authorised private Critic round trip remain open.
