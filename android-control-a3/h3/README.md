# Android H1 LAB control

Build with Gradle 8.9, JDK 17, Android platform 35 and build tools 35 using `gradle assembleDebug`. An alternative SDK CLI build is in qa/build-debug.sh (Kotlin 2.0.21). It generates a disposable debug signing key per build.

Use an isolated emulator. Install only the LAB Caddy root as a user CA in Android Settings. Keep ingress bound to host loopback. Run `adb reverse tcp:8443 tcp:$HUB_PORT`, install the APK, then enter port 8443 and the synthetic owner's token directly on the emulator. The client only contacts https://localhost and project lab. Use a private emulator without other user CAs. No worker is started by the app: enable the existing LAB worker in the isolated Compose project.

Mission Control lists IDs saved by this installation with their last observed states. Select one to GET current state. Review the returned plan, approve for 60 seconds, then press Run. Refresh for progress, recovery state or canonical result. Reopen the same mission after a disconnect. Pending creation can be recovered manually with the original idempotency key. A new connection profile starts a separate local list.

qa/Live.kt exercises the same Kotlin transport on the JVM. Supply the private LAB CA via a JVM truststore and pass the localhost port and synthetic token file path as arguments. This probe requires a running LAB worker.
