# Run log — #1193 Android package and release flow (E40-S04, phase 3)

- **Goal and trigger:** cezar run `eb7cab36-dadf-4be9-8176-d0bca73bf2c5` (workflow `vereino-issue`), started by the
  `cezar` label on #1193 on 2026-12-06. Build phase 3 of
  [`2026-12-03-vereino-google-play-android-app.md`](../specs/2026-12-03-vereino-google-play-android-app.md): the
  Bubblewrap project, the trusted origin lists and their script, the `android.yml` workflow, the release runbook.
- **Approval:** the owner's comment "Owner decision (2026-12-06)" on #1193: build now; Q-GP06 by hand, Q-GP07 GitHub
  environment, Q-GP09 Custom Tabs; the workflow must build without the signing key; never commit or generate a release
  key. Bubblewrap and `org.vereino.app` were approved on #1119 (Q-GP02, Q-GP05).
- **Branch:** `feat/issue-1193-android-package-release-flow`.

## Steps

1. Duplicate guard: only this run for #1193. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read Bubblewrap 1.28.1 (installed with npm in a private scratch directory, not in a workspace): `update` regenerates
   the whole project, fetches the icon over HTTP, needs a config with JDK and SDK paths, and `build` prompts for
   passwords.
3. `scripts/android-origins.mjs` (`check`, `write`) with `packages/app/scripts/__tests__/android-origins.test.mjs`
   (TEST-GP08); `yarn android:check` added to `package.json` and as a `yarn verify` step after `ci-runners:check`.
4. `android/`: `twa-manifest.json` (production base), `trusted-origins.json`, `trusted-origins.staging.json`,
   `released-versions.json`, `icons/icon-512.png` (downloaded from `https://app.staging.vereino.org/app-icon/512`, the
   same club-neutral icon the code renders on every instance).
5. `scripts/android-build.sh` (manifest → Bubblewrap → Gradle → optional jarsigner) and
   `.github/workflows/android.yml` (PR: production and staging unsigned, TEST-GP10; dispatch on `main`: one flavour in
   `google-play` / `google-play-staging`).
6. `docs/ops/android-release.md`, the upload key row in `docs/compliance/key-inventory.md`, Q-GP06/07/09 resolved and
   DD-GP12 refined in the spec, changelog file, lesson `bubblewrap-fetches-icons-over-http`.

## Decisions

- **Gradle project generated at build time, not committed** (refines DD-GP12): the spec's own release journey (J-GP06)
  is "paste the origins into `trusted-origins.json`, CI builds"; with a committed project every origin change would also
  need a local Bubblewrap run, and the committed copy could drift from the manifest. The pinned Bubblewrap and the
  committed inputs make the build equally reproducible.
- **Icon from the repository on 127.0.0.1**: Bubblewrap only fetches `http(s)` icons and `app.vereino.org` is not live;
  serving `android/icons/` locally makes the build independent of any Vereino host.
- **No `bubblewrap build`**: it prompts and puts passwords on a command line; `./gradlew bundleRelease` plus
  `jarsigner -storepass:env` keeps the secrets in the environment.
- **Flavours in the script, not two manifests**: the staging build differs only in package id, host, names and origin
  list (TEST-GP11), so `FLAVOURS` in the script applies them to the one base manifest.
- **Signed builds only from `main`** (`release` job condition) and behind the environment's required reviewer.
- **No release key generated or committed.** The signing path was tested locally with a throwaway 2-day key created in
  the run's private temp directory and deleted at once.

## Commands and results

- `node --test --experimental-test-coverage … android-origins.test.mjs`: 18 tests pass, `android-origins.mjs` 100 %
  lines, branches, functions.
- `yarn android:check`: `production 1 origin(s), staging 1 origin(s); base manifest and released versions valid`.
- Local build with Temurin JDK 17.0.21 and Android SDK (`platforms;android-36`, `build-tools;35.0.0`) in a private temp
  directory: `scripts/android-build.sh staging <dir>` → `BUILD SUCCESSFUL in 1m 25s`, `vereino-staging-1-unsigned.aab`;
  `scripts/android-build.sh production <dir> 7` with the throwaway key → `vereino-production-7.aab`, `jarsigner -verify`
  OK, package `org.vereino.app` in the bundle manifest, no password in the log, the decoded key file removed.
- `yarn verify`: first run failed at `format:check` (`packages/app/scripts/__tests__/android-origins.test.mjs is not formatted`); after `yarn format`, `yarn verify --from format:check` → `all 20 step(s) passed` (the first run had passed generate…secrets:check).

## Open problems / owner checklist (exit gate)

- [ ] Publisher account, app `org.vereino.app` in Play Console with Play App Signing.
- [ ] Upload keys made by the owner; environments `google-play` and `google-play-staging` with the owner as required
      reviewer, deployment branch `main`, and the four `ANDROID_UPLOAD_*` secrets each.
- [ ] `VEREINO_ANDROID_PACKAGE` / `VEREINO_ANDROID_CERT_SHA256` on production and staging.
- [ ] Origins refreshed with `club_core list-origins`; `Android` workflow dispatched; bundle on internal testing.
- [ ] Device check of `docs/ops/android-release.md` (GP-AC-01, GP-AC-03 device part) with screenshots.

## Next steps

Phase 4 (E40-S05): `enableNotifications: true`, demo club, listing, closed test.
