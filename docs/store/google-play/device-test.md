# Device test protocol (TEST-GP11)

Manual test of the Android app on a real phone, Google Play spec TEST-GP11, REQ-GP01, REQ-GP03, REQ-GP09, GP-AC-10,
#1194. An emulator does not count: notification delegation and the Android 13+ permission prompt are checked on a real
Android 13 or newer phone with Chrome as the default browser. Attach the screenshots to the pull request or the issue
of the release; they must show only the demo club or KS Victoria on staging (fictional data).

## Builds

| Pass | Build | Where | Clubs |
|---|---|---|---|
| A | staging `org.vereino.app.staging`, signed with the staging key, sideloaded with `bundletool` ([`android-release.md`](../../ops/android-release.md)) | staging, with `VEREINO_WEB_PUSH=on` | KS Victoria (in `trusted-origins.staging.json`) and one staging club **not** in the list |
| B | production internal testing build from Play | production | the demo club (`demo-vereino`); push only once production turns `VEREINO_WEB_PUSH` on (Q-WP08) |

Before a pass: the host's `/.well-known/assetlinks.json` names the build's package and signing certificate; the phone
has no earlier Vereino build installed (uninstall it, so the permission starts as "not asked").

## J-GP01 and J-GP02 — opening and signing in (phase 3 part)

- [ ] The app opens `/find-club` full screen (no address bar); nothing but the splash is native (GP-AC-01).
- [ ] A listed club opens from the finder without an address bar; a club not in the list opens with Chrome's slim
      address bar and still works: sign-in, Today (GP-AC-03).
- [ ] "Inny klub?" on a club's sign-in page returns to the finder; the install entry and the iPhone hint are hidden
      (GP-AC-12).
- [ ] The next launch opens the last club directly.

## J-GP05 — notifications (phase 4, GP-AC-10)

Signed in to a listed club as a guardian:

1. [ ] Today shows D-053's card; tap **"Włącz"**. Android shows *"Zezwolić aplikacji Vereino na wysyłanie
       powiadomień?"* (the app's own prompt, not Chrome's). Screenshot.
2. [ ] Allow. The profile (Profil → Powiadomienia) shows push on for this device.
3. [ ] **"Wyślij próbne"** in the profile: the test notification ("Vereino — Powiadomienia działają") appears under
       the **Vereino app icon** in the notification shade, not under Chrome. Screenshot of the shade.
4. [ ] As the club's coach (a second device or the panel), move one of the guardian's sessions. The notification
       arrives under the Vereino icon; a tap opens that session **inside the app**, full screen. Screenshot.
5. [ ] Android settings → Apps → Vereino → Notifications lists the app's notification channel and can turn it off.
6. [ ] **Deny path.** Uninstall, reinstall, sign in, tap "Włącz" and choose *Don't allow*. The profile shows D-053's
       denied state ("Powiadomienia są zablokowane …"); no notification arrives for the next session change.
       Screenshot. Allowing it again in Android settings → Apps → Vereino → Notifications and reopening the profile
       lets the person turn push on.
7. [ ] **Untrusted origin.** Signed in to the club **not** in the list, turn push on and send the test notification:
       Chrome's own prompt is shown and the notification appears under **Chrome**, not the Vereino app (expected until
       the next release, DD-GP01).

## J-GP03 — "Usuń konto" in the app (after phase 2, #1192)

- [ ] Profil → "Usuń konto" works inside the app: after the deletion the app shows the signed-out page and the
      notification of step 3 no longer arrives (the subscription is gone).

## Result

Write the result into the pull request or the release issue: date, phone model and Android version, Chrome version,
build (package and version code), each checkbox above, and the screenshots.
