#!/usr/bin/env bash
set -euo pipefail

# Debug builds use the existing authorized debug key. Release builds stay unsigned.
BUILD_VARIANT="${1:-debug}"
case "$BUILD_VARIANT" in
  debug|release) ;;
  --help|-h)
    echo 'Usage: ./build.sh [debug|release]'
    echo 'debug: installable test APK using the existing debug keystore.'
    echo 'release: unsigned release candidate; no signing key is accessed.'
    exit 0 ;;
  *) echo 'Choose debug or release.' >&2; exit 2 ;;
esac

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ANDROID_DIR="$ROOT_DIR/Application/android"
ENGINE_DIR="$ROOT_DIR/Application/engine"
SDK_DIR="$ROOT_DIR/Application/android-sdk"
if [[ -f "$ROOT_DIR/Application/build-tools/jdk-17-path.txt" ]]; then
  PROJECT_JDK="$(cat "$ROOT_DIR/Application/build-tools/jdk-17-path.txt")"
  if [[ -x "$PROJECT_JDK/bin/javac" ]]; then export JAVA_HOME="$PROJECT_JDK"; fi
fi
BUILD_TOOLS="$SDK_DIR/build-tools/34.0.0"
BUILD_TMP="$(mktemp -d "/tmp/structureworld-${BUILD_VARIANT}.XXXXXX")"
trap 'rm -rf "$BUILD_TMP"' EXIT
OUTPUT_APK="$ANDROID_DIR/StructureWorld-${BUILD_VARIANT}.apk"
if [[ "$BUILD_VARIANT" == release ]]; then
  OUTPUT_APK="$ANDROID_DIR/StructureWorld-release-unsigned.apk"
fi

echo "Building StructureWorld ($BUILD_VARIANT)..."
(cd "$ENGINE_DIR" && npm run build)

# Replace only generated web assets; native source and signing files are separate.
python3 - "$ENGINE_DIR/dist" "$ANDROID_DIR/assets/www" <<'PY'
from pathlib import Path
from shutil import copy2
import sys
source, target = map(Path, sys.argv[1:])
files = {p.relative_to(source):p for p in source.rglob('*') if p.is_file()}
assert Path('index.html') in files, 'Web build is missing index.html'
for p in target.rglob('*'):
    if p.is_file() and p.relative_to(target) not in files:p.unlink()
for name, p in files.items():
    dest=target/name;dest.parent.mkdir(parents=True,exist_ok=True);copy2(p,dest)
PY

GRADLE_TASK=assembleDebug
if [[ "$BUILD_VARIANT" == release ]]; then GRADLE_TASK=assembleRelease; fi
ANDROID_HOME="$SDK_DIR" ANDROID_USER_HOME="$ROOT_DIR/Application/build-cache/android-user" \
  GRADLE_USER_HOME="$ROOT_DIR/Application/build-cache/gradle" \
  "$ANDROID_DIR/gradlew" --project-dir "$ANDROID_DIR" "$GRADLE_TASK"
PACKAGED_APK="$(python3 - "$ANDROID_DIR" "$BUILD_VARIANT" <<'PY'
from pathlib import Path
import json,sys
folder=Path(sys.argv[1])/'build/outputs/apk'/sys.argv[2]
metadata=json.loads((folder/'output-metadata.json').read_text())
assert len(metadata['elements'])==1,'Expected one universal APK'
apk=(folder/metadata['elements'][0]['outputFile']).resolve()
assert apk.is_relative_to(folder.resolve()) and apk.is_file(),'Missing Gradle APK'
print(apk)
PY
)"
"$BUILD_TOOLS/zipalign" -f -p 4 "$PACKAGED_APK" "$BUILD_TMP/aligned.apk"

if [[ "$BUILD_VARIANT" == debug ]]; then
  if [[ ! -f "$ANDROID_DIR/debug.keystore" ]]; then
    echo 'The existing debug keystore is missing. No key was created.' >&2
    exit 1
  fi
  "$BUILD_TOOLS/apksigner" sign --ks "$ANDROID_DIR/debug.keystore" \
    --ks-pass pass:android --ks-key-alias androiddebugkey --key-pass pass:android \
    --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true \
    --out "$OUTPUT_APK" "$BUILD_TMP/aligned.apk"
  "$BUILD_TOOLS/apksigner" verify "$OUTPUT_APK"
else
  cp "$BUILD_TMP/aligned.apk" "$OUTPUT_APK"
  echo 'Unsigned release candidate: sign with your permanent release key before installation or submission.'
fi
"$BUILD_TOOLS/zipalign" -c -p 4 "$OUTPUT_APK"
echo "APK: $OUTPUT_APK"
