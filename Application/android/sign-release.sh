#!/usr/bin/env bash
set -euo pipefail

# Run locally: apksigner prompts for the password without putting it in this script.
if [[ ! -t 0 ]]; then
  echo 'Run this script in your own terminal to enter the key password privately.' >&2
  exit 1
fi

ANDROID_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TOOLS="$ANDROID_DIR/../android-sdk/build-tools/34.0.0"
KEYSTORE_PATH="$ANDROID_DIR/signing/structureworld-release.p12"
UNSIGNED_APK="$ANDROID_DIR/StructureWorld-release-unsigned.apk"
OUTPUT_APK="$ANDROID_DIR/StructureWorld-release.apk"

if [[ -L "$ANDROID_DIR/signing" || -L "$KEYSTORE_PATH" ]]; then
  echo 'The signing folder and keystore must not be symbolic links.' >&2
  exit 1
fi
if [[ ! -f "$KEYSTORE_PATH" ]]; then
  echo 'Release key missing. Run create-release-key.sh in your terminal first.' >&2
  exit 1
fi
if [[ ! -f "$UNSIGNED_APK" ]]; then
  echo 'Unsigned release APK missing. Run ./build.sh release first.' >&2
  exit 1
fi
BADGING="$("$TOOLS/aapt2" dump badging "$UNSIGNED_APK")"
if [[ "$BADGING" == *application-debuggable* ]]; then
  echo 'Refusing to release-sign an APK with app debugging enabled.' >&2
  exit 1
fi
"$TOOLS/zipalign" -c -p 4 "$UNSIGNED_APK"

SIGNING_TMP="$(mktemp -d /tmp/structureworld-release-sign.XXXXXX)"
trap 'rm -rf "$SIGNING_TMP"' EXIT
echo 'Enter your existing release-key password when prompted. Do not send it in chat.'
"$TOOLS/apksigner" sign --ks "$KEYSTORE_PATH" --ks-type PKCS12 \
  --ks-key-alias structureworld --v1-signing-enabled true \
  --v2-signing-enabled true --v3-signing-enabled true --v4-signing-enabled false \
  --out "$SIGNING_TMP/release.apk" "$UNSIGNED_APK"
"$TOOLS/apksigner" verify --verbose "$SIGNING_TMP/release.apk"
"$TOOLS/zipalign" -c -p 4 "$SIGNING_TMP/release.apk"
mv -f "$SIGNING_TMP/release.apk" "$OUTPUT_APK"
echo "Signed and verified: $OUTPUT_APK"
echo 'The installed debug app has a different signature; back up its data before switching.'
