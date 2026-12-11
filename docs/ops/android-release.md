# Android app: build and release

Issue #1193 (E40-S04, phase 3), spec [`2026-12-03-vereino-google-play-android-app.md`](../../.ai/specs/2026-12-03-vereino-google-play-android-app.md),
decision D-055. The Android app "Vereino" (package `org.vereino.app`) is a Trusted Web Activity (TWA): a small Android
package, generated with Bubblewrap, that opens the web app full screen in Chrome. Every screen is the web app's; a web
release needs no app release. An app release is needed only when the trusted origin list, the icon, the name, the
package configuration or Bubblewrap's target API level change.

| | |
|---|---|
| Package | `org.vereino.app` (permanent once published, Q-GP05); staging build `org.vereino.app.staging` |
| Start URL | `https://app.vereino.org/find-club` (staging `https://app.staging.vereino.org/find-club`) |
| Fallback | Custom Tabs when the phone has no TWA browser (DD-GP11, Q-GP09) |
| Notifications | on (`enableNotifications: true`, phase 4, #1194): Chrome delegates D-053's web push of a trusted origin to the app, which shows Android 13+'s permission prompt and the notifications under the Vereino icon (DD-GP08); `android:check` refuses a manifest with it off |
| Build tool | `@bubblewrap/cli` 1.28.1, run with `npx` only, never a yarn dependency (Q-GP02); JDK 17, Android SDK |
| Workflow | [`.github/workflows/android.yml`](../../.github/workflows/android.yml): unsigned build check on pull requests, signed build on `workflow_dispatch` |
| Upload | by hand in Play Console; no Play API key or service account in CI (DD-GP05, Q-GP06) |
| Upload key | GitHub environment `google-play` (staging: `google-play-staging`), copy in the owners' password managers, row in [`key-inventory.md`](../compliance/key-inventory.md) (Q-GP07) |
| App signing key | Play App Signing; never leaves Google |

## Files

| File | Holds |
|---|---|
| `android/twa-manifest.json` | the Bubblewrap manifest of the production app: package, host, start URL, colours, icon, fallback, notifications. The version and the trusted origins are not kept here |
| `android/released-versions.json` | every version code uploaded to Play, per flavour (`versionCode`, `versionName`, `date`); a new build must use a higher code |
| `android/icons/icon-512.png` | the club-neutral Vereino icon (`/app-icon/512` of the instance host), the source of the launcher, splash and adaptive icons |
| `scripts/android-origins.mjs` | validates the base manifest and the released versions and refuses any committed `android/trusted-origins*` file (`yarn android:check`, a step of `yarn verify`); validates a club origin file (`check-origins`) and writes one flavour's build manifest |
| `scripts/android-build.sh` | the build: manifest → Bubblewrap project → Gradle bundle → optional signing |

The Gradle project is not committed: `scripts/android-build.sh` generates it from these inputs with the pinned
Bubblewrap at every build, so the build never drifts from the manifest (a deviation from DD-GP12's "generated project committed", recorded in the spec changelog of #1193). The icon is
served to Bubblewrap from `android/icons/` on `127.0.0.1`, so a build needs no live Vereino host.

### The club origins are a private release input

The app trusts the instance origin (`https://app.vereino.org`, staging `https://app.staging.vereino.org`) and every club
origin listed at the release (DD-GP01). The club list is never committed to this public repository (DD-GP04, security
finding M-17, #1241): it is the secret `ANDROID_TRUSTED_ORIGINS` of the release environment (`google-play`, staging
`google-play-staging`), holding the output of `yarn mercato club_core list-origins` as it is, one club origin per line,
below a first line `# YYYY-MM-DD`: the day the list was taken (#1296). GitHub does not tell the release job when a
secret was last set, so the date line is how the run knows the list's age.
`yarn android:check` fails on any file `android/trusted-origins*`, and `.gitignore` keeps such a file out of a commit.
The release job writes the secret to a file only the runner user can read and passes it to the build; the pull-request
build has no secret and trusts only the instance origin.

The list still ends up inside the signed bundle (Android reads it from the package), so anyone who installs the app
from Play can extract it. That residual risk is accepted (DD-GP04): the repository and its history never hold it, and a
club newer than the release is not in it.

A club list is valid when it has at most 499 exact club origins (500 with the instance origin; `https://host`, lower
case, no path, port, query or wildcard), without duplicates, each a one-label club origin under the instance's parent
domain (`https://<club>.vereino.org`, never `app` and never the instance origin itself). Its first line may be the date
comment `# YYYY-MM-DD` (a calendar day, not in the future); no other line may be a comment. `check-origins` refuses a
list without it; the release build still accepts one (a secret set before #1296) and its summary warns.

## One-time setup (owner)

1. **Publisher account and app.** In Play Console create the app "Vereino" with package `org.vereino.app` and turn on
   Play App Signing. The publisher's name is never written into this repository (D-055 §5).
2. **Upload key.** On the owner's own machine (never in CI, never in this repository):
   ```bash
   keytool -genkeypair -v -keystore vereino-upload.jks -alias upload -keyalg RSA -keysize 4096 -validity 10000
   base64 -w0 vereino-upload.jks > vereino-upload.jks.b64
   keytool -list -v -keystore vereino-upload.jks -alias upload | grep SHA256
   ```
   Store the key file, both passwords and the alias in the owners' password managers, then delete the local copies
   after step 3.
3. **GitHub environments.** *Settings → Environments*: create `google-play` and `google-play-staging`, each with the
   owner as required reviewer and *Deployment branches* limited to `main`. Add the secrets
   `ANDROID_UPLOAD_KEYSTORE_B64` (the `.b64` content), `ANDROID_UPLOAD_KEYSTORE_PASSWORD`, `ANDROID_UPLOAD_KEY_ALIAS`
   and `ANDROID_UPLOAD_KEY_PASSWORD`, and `ANDROID_TRUSTED_ORIGINS` (the club origins, release step 1). The staging
   environment gets its own key (a separate keystore made the same way) and its own club origins.
4. **Asset links.** Set on the host (`/etc/vereino/app.env`, [`vps.md`](vps.md)) and redeploy:
   - production: `VEREINO_ANDROID_PACKAGE=org.vereino.app`,
     `VEREINO_ANDROID_CERT_SHA256=<Play app signing SHA-256>` (Play Console → *App integrity* → *App signing key
     certificate*). Never add the upload key's fingerprint: every install from Play carries the app signing signature,
     and a listed upload certificate would let anyone holding the upload key sideload a verified app for every club
     origin (DD-GP03, #1239);
   - staging: `VEREINO_ANDROID_PACKAGE=org.vereino.app.staging`, `VEREINO_ANDROID_CERT_SHA256=<staging key SHA-256>`.
     A build signed with an upload or staging key is tested on the staging package and staging hosts only.

   Check: `curl -s https://app.vereino.org/.well-known/assetlinks.json` and the same on one club host return the
   statement with the package and exactly one fingerprint, the app signing one.

## When to release

A web release never needs an app release. Build a new app release when the icon, name, package configuration or the
target API level change, and for the origin list (Q-GP10, owner decision on #1194, 2026-12-06): when **at least 5 % of
live clubs** are missing from the last release's club origins (`ANDROID_TRUSTED_ORIGINS`), or **monthly**, whichever
comes first. A club newer than the last release still works in the app, with Chrome's slim address bar and its
notifications shown as Chrome's (DD-GP01). To see the share, compare the number of lines of
`yarn mercato club_core list-origins` on production with the `club_origins` count in the summary of the last release
run (the secret cannot be read back, and the list is never committed; #1241).

The first release with notifications on (phase 4, #1194) also needs the device test with the allow and deny paths
([`docs/store/google-play/device-test.md`](../store/google-play/device-test.md), TEST-GP11 J-GP05) before it is
promoted beyond internal testing. The store listing, the Data safety answers, the demo club and the closed test are in
[`docs/store/google-play/`](../store/google-play/README.md) and [`demo-club.md`](demo-club.md).

## Release

1. **Refresh the origins (owner, never in a pull request).** On the production host run
   `{ echo "# $(date -u +%F)"; yarn mercato club_core list-origins; } > "$HOME/club-origins.txt"` (shell only; the first
   line is today's date, the list's date, then the origins of live clubs, never a tenant id), copy the file to the
   owner's machine outside any checkout, check it with
   `node scripts/android-origins.mjs check-origins --flavour production --origins-file <file>` (prints only the count
   and the date, or the wrong entries; it refuses a file without the date line), then set it:
   `gh secret set ANDROID_TRUSTED_ORIGINS --env google-play < <file>`. Delete both copies. For staging do the same on
   staging with `--flavour staging` and `--env google-play-staging`. Nothing is committed. Skip this step only when no
   club joined or left since the last refresh and the list's date is less than one month old: the release summary
   warns on an older or undated list (Q-GP10, #1296).
2. **Build.** *Actions → Android → Run workflow* on `main`, flavour `production` (or `staging`),
   `versionCode` = one more than the last code in Play Console (and in `android/released-versions.json`; the build
   refuses a code that is not higher). Approve the `google-play` environment. The version name is the web app's release
   version (`.release-please-manifest.json`).
3. **Download** the artifact `android-production-<code>` the same day: it is kept **1 day** only, because the bundle
   carries the club origins and any signed-in GitHub user can download the artifacts of this public repository (owner
   decision on PR #1254). If it expired, run the build again with the same `versionCode`. The run summary says whether
   it is signed, how many club origins it trusts and the club list's date; an unsigned bundle means the environment has no upload key secrets, and Play refuses
   it; 0 club origins means `ANDROID_TRUSTED_ORIGINS` is not set (every club then opens with the address bar). A warning
   that the list is older than one month or has no date means step 1 was skipped: refresh the list and build again
   before uploading.
4. **Upload** it in Play Console to *Testing → Internal testing*, add the testers, roll out. Promote to closed testing and
   production in Play Console after the checks below (production waits for Q-GP11 and Q-GP12, the lawyer).
5. **Record** the code in a follow-up pull request: append `{ "versionCode": <code>, "versionName": "<name>", "date":
   "<YYYY-MM-DD>" }` to the flavour's array in `android/released-versions.json`.

The staging build is not uploaded to Play: install the signed staging bundle on a test phone with `bundletool`
(`build-apks --mode=universal --ks …`, then `install-apks`).

## Building by hand

```bash
export JAVA_HOME=/path/to/jdk-17 ANDROID_HOME=/path/to/android-sdk
scripts/android-build.sh staging "$(mktemp -d)"          # unsigned, next version code
scripts/android-build.sh production "$(mktemp -d)" 7     # version code 7; signed when the ANDROID_UPLOAD_* variables are set
```

Set `ANDROID_TRUSTED_ORIGINS_FILE=<file of club origins>` (outside the checkout) to trust the clubs too; without it the
bundle trusts only the instance origin.

The script needs Node, `npx`, `python3` and network access to npm, Maven Central and Google's Maven repository.

## Device check (exit gate of phase 3, TEST-GP11 J-GP01 and J-GP02 part)

The full protocol, including the notification checks of phase 4 (J-GP05), is
[`docs/store/google-play/device-test.md`](../store/google-play/device-test.md).

On a real Android phone with Chrome, with screenshots for the pull request or the issue:

- [ ] GP-AC-01: the internal testing build opens `app.vereino.org/find-club` full screen (no address bar); nothing but
      the splash is native.
- [ ] GP-AC-03: a club in the release's `ANDROID_TRUSTED_ORIGINS` opens from the finder without an address bar; a club not in the list
      opens with Chrome's slim address bar and still works (sign-in, Today).
- [ ] "Inny klub?" on a club's sign-in page returns to the finder; the install entry of the web app is hidden.
- [ ] Without Chrome (or with Chrome disabled) the app opens in a Custom Tab.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| The address bar shows on a listed origin | the origin's `/.well-known/assetlinks.json` is 404 or names other fingerprints: check `VEREINO_ANDROID_*` on that host and that the installed build's signing certificate (Play app signing for a Play install, the upload or staging key for a sideload) is listed |
| The build fails at `android-origins write` | the club origins (`ANDROID_TRUSTED_ORIGINS`) or the version code are invalid; the message names the entry or line number only, never the origin (entry 1 is the instance origin, so with the date line, line *n* of the secret is entry *n*; without it, entry *n + 1*); a `line n:` message is about the date comment |
| `yarn verify` fails at `android:check` with "club origins must not be committed" | someone added an `android/trusted-origins*` file; remove it from the pull request (and from its history before merging) and set the list as the environment secret instead |
| The run summary warns "stale club origins" or "undated club origins" | the `# YYYY-MM-DD` first line of `ANDROID_TRUSTED_ORIGINS` is more than one calendar month old, or missing: do release step 1 and build again (Q-GP10, #1296) |
| Play refuses the upload: version code used | choose a higher code; Play never accepts a code twice |
| Play refuses the upload: not signed / wrong key | the environment has no or another upload key; compare its SHA-256 with Play Console → *App integrity* → upload key |

## Upkeep

- Each year: raise the pinned Bubblewrap (`scripts/android-build.sh`) when Google Play requires a newer target API level,
  build, test on a phone and release.
- Release when at least 5 % of live clubs are missing from the list, or monthly, whichever comes first (Q-GP10, owner decision on #1194; *When to release* above).
