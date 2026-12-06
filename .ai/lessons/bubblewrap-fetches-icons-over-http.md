---
title: "Bubblewrap fetches the icon over HTTP at every project generation; serve it from the repository on 127.0.0.1"
modules: ["platform"]
areas: ["integration"]
topics: ["android", "bubblewrap", "twa", "ci"]
---

# Bubblewrap fetches the icon over HTTP at every project generation; serve it from the repository on 127.0.0.1

**Context**: Phase 3 of the Google Play spec (#1193) builds the Android app with `@bubblewrap/cli` 1.28.1. The
production instance `app.vereino.org` was not live yet, and the build machine had no JDK.

**Problem**: `bubblewrap update` (and `init`) regenerates the whole Gradle project and downloads `iconUrl` and
`maskableIconUrl` with an HTTP fetch (it accepts only `http(s)` URLs with an `image/*` content type, never a file
path). A manifest pointing at the production host makes every build depend on that host being up. A `webManifestUrl`
adds a second fetch. Every Bubblewrap command also reads `~/.bubblewrap/config.json` (or `--config`) and asks
interactively for a JDK and an Android SDK when the paths are missing, which hangs in CI.

**Rule**: Keep the icon in `android/icons/`, serve it with `python3 -m http.server --bind 127.0.0.1` on a free port and
pass that URL to the build manifest (`scripts/android-origins.mjs write --icon-url`); leave `webManifestUrl` unset. Pass
`--config` with `jdkPath` and `androidSdkPath` filled in. Run `update --skipVersionUpgrade` so the version comes from
the build manifest, and do not use `bubblewrap build` in CI (it prompts for passwords and builds with its own signing):
run `./gradlew bundleRelease` and sign with `jarsigner -storepass:env … -keypass:env …`. A local check needs only a
JDK 17 tarball and the SDK command-line tools in a private directory (`platforms;android-36`, `build-tools;35.0.0`);
a staging build then takes about 90 s.

**Applies to**: `scripts/android-build.sh`, `scripts/android-origins.mjs`, `.github/workflows/android.yml`,
`docs/ops/android-release.md`.
