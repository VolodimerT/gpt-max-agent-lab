#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
: "${BT:?Android build-tools 35 directory}" "${PLATFORM:?Android 35 android.jar}" "${KOTLIN_HOME:?Kotlin 2.0.21 directory}"
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
"$KOTLIN_HOME/bin/kotlinc" src/main/java/lab/h3/*.kt -classpath "$PLATFORM" -d "$out/app.jar"
"$BT/d8" --min-api 26 --lib "$PLATFORM" --output "$out" "$out/app.jar" "$KOTLIN_HOME/lib/kotlin-stdlib.jar"
"$BT/aapt2" compile --dir src/main/res -o "$out/res.zip"
sed 's/<manifest /<manifest package="lab.h3" /' src/main/AndroidManifest.xml > "$out/AndroidManifest.xml"
"$BT/aapt2" link -I "$PLATFORM" --manifest "$out/AndroidManifest.xml" --min-sdk-version 26 --target-sdk-version 35 --version-code 1 --version-name 1.0 -o "$out/app.apk" "$out/res.zip"
(cd "$out" && zip -q app.apk classes.dex)
"$BT/zipalign" -f 4 "$out/app.apk" "$out/aligned.apk"
keytool -genkeypair -keystore "$out/debug.p12" -storepass android -keypass android -alias debug -dname CN=LocalDebug -keyalg RSA -validity 365 >/dev/null
"$BT/apksigner" sign --ks "$out/debug.p12" --ks-pass pass:android --out "${APK:?output APK path}" "$out/aligned.apk"
"$BT/apksigner" verify --verbose "$APK"
