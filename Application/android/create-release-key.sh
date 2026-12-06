#!/usr/bin/env bash
set -euo pipefail

ANDROID_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SIGNING_DIR="$ANDROID_DIR/signing"
KEYSTORE_PATH="$SIGNING_DIR/structureworld-release.p12"

if [[ -L "$SIGNING_DIR" ]]; then
  echo 'The signing folder must not be a symbolic link.' >&2
  exit 1
fi
if [[ -e "$KEYSTORE_PATH" || -L "$KEYSTORE_PATH" ]]; then
  echo 'The release keystore already exists. Nothing was changed.' >&2
  exit 1
fi
if [[ ! -t 0 ]]; then
  echo 'Run this script in your own terminal to enter the password privately.' >&2
  exit 1
fi
if ! command -v keytool >/dev/null 2>&1; then
  echo 'Java keytool is required. Install or select a JDK first.' >&2
  exit 1
fi

umask 077
mkdir -p "$SIGNING_DIR"
chmod 700 "$SIGNING_DIR"
echo 'Create a strong password at the private prompt. Do not send it in chat.'
keytool -genkeypair -storetype PKCS12 -keystore "$KEYSTORE_PATH" \
  -alias structureworld -keyalg RSA -keysize 4096 -validity 10000 \
  -dname 'CN=StructureWorld'
chmod 600 "$KEYSTORE_PATH"
echo "Created: $KEYSTORE_PATH"
echo 'Keep an encrypted offline backup and save the password separately.'
echo 'The APK has not been signed with this key yet.'
