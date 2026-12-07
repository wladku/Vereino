#!/usr/bin/env bash
# Builds the Android App Bundle of one flavour (Google Play spec DD-GP05, DD-GP12, REQ-GP10, TEST-GP10; #1193).
#
#   scripts/android-build.sh <production|staging> <work-dir> [<version-code>]
#
# Needs JAVA_HOME (JDK 17), ANDROID_HOME (Android SDK), Node, npx and python3. Run from the repository root; used by
# .github/workflows/android.yml and by an operator who wants to build by hand (docs/ops/android-release.md).
#
# 1. `scripts/android-origins.mjs write` writes the flavour's twa-manifest.json into the work directory (without a
#    version code: the next code after android/released-versions.json, a build check only). With
#    ANDROID_TRUSTED_ORIGINS_FILE set (a file of club origins, one per line, written by the release workflow from the
#    environment's ANDROID_TRUSTED_ORIGINS secret) it validates them and trusts them too; without it the app trusts only
#    the instance origin. The club list is never a repository file (DD-GP04, M-17, #1241).
# 2. Bubblewrap (pinned, run with npx; never a yarn dependency, Q-GP02) generates the Gradle project from it. The icon
#    comes from android/icons/ through a local HTTP server bound to 127.0.0.1, so the build needs no live Vereino host.
# 3. Gradle builds the release bundle.
# 4. With ANDROID_UPLOAD_KEYSTORE_B64, ANDROID_UPLOAD_KEYSTORE_PASSWORD, ANDROID_UPLOAD_KEY_ALIAS and
#    ANDROID_UPLOAD_KEY_PASSWORD set (the secrets of the `google-play` or `google-play-staging` environment), jarsigner
#    signs it with the upload key; the passwords reach jarsigner through the environment, never the command line, and
#    the decoded key file is deleted on exit. Without them the bundle stays unsigned.
#
# Prints `aab=<path>`, `signed=true|false` and the script's key=value lines; appends them to $GITHUB_OUTPUT when set.
set -euo pipefail

BUBBLEWRAP_VERSION=1.28.1

flavour=${1:?usage: scripts/android-build.sh <production|staging> <work-dir> [<version-code>]}
work=${2:?usage: scripts/android-build.sh <production|staging> <work-dir> [<version-code>]}
version_code=${3:-}
: "${JAVA_HOME:?JAVA_HOME must point to a JDK 17}"
: "${ANDROID_HOME:?ANDROID_HOME must point to the Android SDK}"

repo=$(pwd)
mkdir -p "$work"
work=$(cd "$work" && pwd)
outputs="$work/outputs.txt"
: >"$outputs"

server_pid=''
keystore="$work/upload.keystore"
cleanup() {
  if [ -n "$server_pid" ]; then kill "$server_pid" 2>/dev/null || true; fi
  rm -f "$keystore"
}
trap cleanup EXIT

port=$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')
python3 -m http.server "$port" --bind 127.0.0.1 --directory "$repo/android/icons" >/dev/null 2>&1 &
server_pid=$!

args=(write --flavour "$flavour" --out "$work" --icon-url "http://127.0.0.1:$port/icon-512.png")
if [ -n "$version_code" ]; then args+=(--version-code "$version_code"); fi
if [ -n "${ANDROID_TRUSTED_ORIGINS_FILE:-}" ]; then args+=(--origins-file "$ANDROID_TRUSTED_ORIGINS_FILE"); fi
node "$repo/scripts/android-origins.mjs" "${args[@]}" | tee -a "$outputs"
# shellcheck disable=SC1090
source <(grep -E '^(package_id|version_code|version_name)=' "$outputs")

for _ in $(seq 1 50); do
  if curl -sf -o /dev/null "http://127.0.0.1:$port/icon-512.png"; then break; fi
  sleep 0.2
done

printf '{"jdkPath":"%s","androidSdkPath":"%s"}\n' "$JAVA_HOME" "$ANDROID_HOME" >"$work/bubblewrap-config.json"
(cd "$work" && npx --yes "@bubblewrap/cli@$BUBBLEWRAP_VERSION" update --skipVersionUpgrade \
  --config="$work/bubblewrap-config.json" --manifest="$work/twa-manifest.json" --directory="$work")

(cd "$work" && ./gradlew --no-daemon --console=plain bundleRelease)
built="$work/app/build/outputs/bundle/release/app-release.aab"

if [ -n "${ANDROID_UPLOAD_KEYSTORE_B64:-}" ] && [ -n "${ANDROID_UPLOAD_KEYSTORE_PASSWORD:-}" ] &&
  [ -n "${ANDROID_UPLOAD_KEY_ALIAS:-}" ] && [ -n "${ANDROID_UPLOAD_KEY_PASSWORD:-}" ]; then
  printf '%s' "$ANDROID_UPLOAD_KEYSTORE_B64" | base64 -d >"$keystore"
  aab="$work/vereino-$flavour-$version_code.aab"
  "$JAVA_HOME/bin/jarsigner" -keystore "$keystore" \
    -storepass:env ANDROID_UPLOAD_KEYSTORE_PASSWORD -keypass:env ANDROID_UPLOAD_KEY_PASSWORD \
    -sigalg SHA256withRSA -digestalg SHA-256 -signedjar "$aab" "$built" "$ANDROID_UPLOAD_KEY_ALIAS" >/dev/null
  "$JAVA_HOME/bin/jarsigner" -verify "$aab" >/dev/null
  signed=true
else
  aab="$work/vereino-$flavour-$version_code-unsigned.aab"
  cp "$built" "$aab"
  signed=false
fi

printf 'aab=%s\nsigned=%s\n' "$aab" "$signed" | tee -a "$outputs"
if [ -n "${GITHUB_OUTPUT:-}" ]; then cat "$outputs" >>"$GITHUB_OUTPUT"; fi
echo "Built $package_id $version_name ($version_code), signed: $signed"
