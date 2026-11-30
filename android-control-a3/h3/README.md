# Android H1 LAB control

Build with Gradle 8.9, JDK 17, Android platform 35 and build tools 35 using `gradle assembleDebug`. An alternative SDK CLI build is in qa/build-debug.sh (Kotlin 2.0.21). It generates a disposable debug signing key per build.

Use an isolated emulator. Install only the LAB Caddy root as a user CA in Android Settings. Keep ingress bound to host loopback. Run `adb reverse tcp:8443 tcp:$HUB_PORT`, install the APK, then enter port 8443 and the synthetic owner's token directly on the emulator. The client only contacts https://localhost and the configured access-controlled Hub project (default lab). Use a private emulator without other user CAs. No worker is started by the app: enable the existing LAB worker in the isolated Compose project.

Mission Control lists IDs saved by this installation with their last observed states. Select one to GET current state. Review the returned plan, approve for 60 seconds, then press Run. Refresh for progress, recovery state or canonical result. Reopen the same mission after a disconnect. Pending creation can be recovered manually with the original idempotency key. Each port, project and bearer profile has its own encrypted mission index. Re-entering a previously configured profile restores its index.

qa/Live.kt exercises the same Kotlin transport on the JVM. Supply the private LAB CA via a JVM truststore and pass the localhost port and synthetic token file path as arguments. This probe requires a running LAB worker.

## Physical Android acceptance for H3.2

Use a dedicated Android 8+ LAB profile and the APK in `acceptance/`. On the computer, run `sha256sum -c SHA256SUMS` inside that directory. Transfer the verified APK, allow installation for the chosen file manager, and open it. The disposable LAB signer changes between builds. If another signer already owns lab.h3 on the device, use a separate LAB device or a fresh emulator. Android enforces the package signer across user profiles. Uninstalling the old APK erases its local vault.

1. On the private Linux host follow `infra/ai-hub/README.md` to start the synthetic LAB services, including the worker. Keep Caddy bound to loopback. Obtain its public CA certificate from `docker compose exec -T ingress cat /data/caddy/pki/authorities/local/root.crt`. Verify its fingerprint with the LAB owner and install it as a CA only in the isolated phone profile.
2. With an already authorised SSH client on the phone, pin the independently verified host key. Forward phone `127.0.0.1:8443` to host `127.0.0.1:HUB_PORT`. OpenSSH users can run `sh private-tunnel.sh user@LAB_HOST 22 HUB_PORT known_hosts lab_identity` using the script in `qa/` and their own paths. Keep the tunnel running. A graphical SSH client with host-key pinning and local forwarding works the same way. No ADB or public Hub listener is required.
3. In Mission Control enter port 8443, project lab and the disposable project's synthetic owner token. Plan “Review GitHub repository PR and CI”. Inspect operations, review and confirm the bound plan, then run. Record the ID and revision. Refresh until the verifier returns a result. Search Memory for “repository” and match the ID and evidence status.
4. Disconnect the tunnel immediately after each action in separate trials. Force-stop the app in Android Settings and reopen without clearing storage. Reconnect the tunnel. Resume the pending creation or use **Retry exact request**. Compare the mission ID and revisions with Hub receipts. A new process must recover its selected task. A discarded local retry retires only the local request. Check current server status before choosing another operation.
5. Cancel another planned mission. Repeat after disconnect and verify a single cancellation transition. Check expired approval, wrong owner token, and untrusted CA are denied. Check that no private values appear in screenshots or logs. Return only build hash, test status, mission ID, revision and hashes to Work.

## Private MCP review

The Hub project `lab` has its own ACL. Work's owner-private GPT MAX connector requires a separately selected 32-hex project ID and a fixed revision. In a Work host that supplies its installed connector methods, call `projectReview(tools,{link_id,project_id,revision})` from `work/project-review.mjs`. It reads the existing Project Memory context, Critic and Agent Registry. Outputs are untrusted evidence for owner review. The helper accepts no grant, action or destination. Importing results into private memory still uses the existing owner's confirmation flow. The native app uses Hub Project Memory. Automatic cross-store sync and protected execution remain unavailable.

## Reproduce the network recovery probe

Use Kotlin 2.0.21, JDK 17+ and org.json:json:20240303 on the JVM. From this folder:

```sh
kotlinc src/main/java/lab/h3/{Hub,MissionRequest}.kt qa/Recovery.kt -classpath "$JSON_JAR" -include-runtime -d recovery.jar
python3 qa/recovery_test.py recovery.jar "$JSON_JAR"
kotlinc src/main/java/lab/h3/{Hub,MissionRequest}.kt qa/Live.kt -classpath "$JSON_JAR" -include-runtime -d live.jar
java -Djavax.net.ssl.trustStore="$LAB_TRUSTSTORE" -Djavax.net.ssl.trustStorePassword=changeit -cp "live.jar:$JSON_JAR" lab.h3.LiveKt 8443 "$LAB_OWNER_TOKEN_FILE"
node --test work/project-review.test.mjs
```

The first test closes a real HTTPS connection before returning an acknowledgement and restarts the client JVM. The second needs a running private LAB worker and a truststore containing its verified public CA.

To exercise the local transaction boundary against the Android SharedPreferences.Editor interface on the JVM, compile `qa/Atomic.kt` with `src/main/java/lab/h3/Vault.kt` and platform 35's android.jar. Run `lab.h3.AtomicKt` with the resulting JAR and android.jar. This injects encryption and commit failures. The physical-device checklist additionally exercises AndroidKeyStore and process termination on the installed build.
