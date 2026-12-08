# Google Play store listing of the app "Vereino"

What the owner enters into Play Console for the Android app "Vereino" (package `org.vereino.app`), kept here so every
declaration is reviewed in a pull request and has a history (Google Play spec
[`2026-12-03-vereino-google-play-android-app.md`](../../../.ai/specs/2026-12-03-vereino-google-play-android-app.md),
DD-GP10, REQ-GP12; phase 4, #1194). The build and release flow is in
[`docs/ops/android-release.md`](../../ops/android-release.md).

| File | Holds | Play Console |
|---|---|---|
| [`listing.pl.md`](listing.pl.md) | title, short and full description in Polish (default language) | *Store presence → Main store listing* |
| [`listing.en.md`](listing.en.md) | the English translation | *Main store listing → Manage translations* |
| [`data-safety.md`](data-safety.md) | Data safety answers, account deletion URL | *App content → Data safety* |
| [`content-rating.md`](content-rating.md) | target audience 18+, content rating questionnaire, the other App content declarations | *App content* |
| `icon-512.png` | the app icon, 512×512 (a copy of `android/icons/icon-512.png`, the `/app-icon/512` export of the instance host) | *Main store listing → App icon* |
| `feature-graphic.svg`, `feature-graphic.png` | the feature graphic, 1024×500 (source and export) | *Main store listing → Feature graphic* |
| [`screenshots.md`](screenshots.md), `screenshots/` | the list of phone screenshots, 1080×1920, from the demo club only | *Main store listing → Phone screenshots* |
| [`device-test.md`](device-test.md) | the manual test on a real Android phone (TEST-GP11) | — |

## Rules

- **Checked by `yarn verify`** (step `store-listing:check`, [`scripts/check-store-listing.mjs`](../../../scripts/check-store-listing.mjs),
  TEST-GP09): the files above exist; title at most 30, short description at most 80, full description at most 4000
  characters per language; the icon is 512×512, the feature graphic 1024×500 and every PNG in `screenshots/`
  1080×1920; `content-rating.md` declares 18+.
- **The account holder's name never enters this repository** (D-055 §5). Play Console shows it on the listing by itself.
  In these files and in the i18n catalogs it is written only as the placeholder `{publisher}`; the web pages fill it
  from `VEREINO_STORE_PUBLISHER_NAME` on the host. The check refuses a phrase that names who provides the app (in English or
  Polish) unless the placeholder follows it, and, when `VEREINO_STORE_PUBLISHER_NAME` is set in the shell that runs it
  (run it so on the owner's machine before a listing change), any file that contains the configured name.
- **Lawyer batch.** The Data safety answers, the target audience, the privacy policy and the deletion wording wait for
  the lawyer (Q-GP11, Q-GP12) before the production release. The closed test may use the drafts.
- **Same text as Play Console.** Change Play Console only from a merged pull request that changes these files, so this
  folder always says what the store shows (GP-AC-13).

## The feature graphic

Edit `feature-graphic.svg`, then export it at 1024×500, for example with the Playwright Chromium the integration tests
already install:

```bash
node -e '
const { chromium } = require("./packages/app/node_modules/playwright");
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1024, height: 500 } });
  await p.goto("file://" + process.cwd() + "/docs/store/google-play/feature-graphic.svg");
  await p.screenshot({ path: "docs/store/google-play/feature-graphic.png" }); await b.close(); })();'
```

## Owner steps (outside this repository)

1. **Publisher account** and the app in Play Console (`android-release.md`, *One-time setup*).
2. **Demo club** on production with its review account ([`docs/ops/demo-club.md`](../../ops/demo-club.md)); enter the
   review account under *App content → App access*.
3. **Screenshots** from the demo club ([`screenshots.md`](screenshots.md)), committed in `screenshots/`.
4. **Listing and declarations** from the files above.
5. **Device test** ([`device-test.md`](device-test.md)) with the build that has notifications on.
6. **Closed test.** A personal developer account needs a closed test with at least 12 testers opted in for 14 days in a
   row before production access; an organisation account does not. Invite the pilot clubs' coordinators and the
   maintainers (Play Console → *Testing → Closed testing*, a Google Group or e-mail list kept outside this repository).
7. **Production release** after the lawyer's answers (Q-GP11, Q-GP12) and phase 2 ("Usuń konto", #1192) are live.
