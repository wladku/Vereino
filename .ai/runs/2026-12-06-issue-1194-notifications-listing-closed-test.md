# Run log — #1194 Notifications in the app, listing and closed test (E40-S05, phase 4)

- **Goal and trigger:** cezar run `d469daf9-1964-4e70-b383-8431dde71949` (workflow `vereino-issue`), started by the
  `cezar` label on #1194 on 2026-12-06. Build phase 4 of
  [`2026-12-03-vereino-google-play-android-app.md`](../specs/2026-12-03-vereino-google-play-android-app.md):
  notification delegation on, the demo club runbook, the store listing files and their check.
- **Approval:** the owner's comment "Owner decision (2026-12-06)" on #1194: build phase 4 now; Q-GP08 runbook (write
  it only, no agent touches production), Q-GP10 ≥ 5 % or monthly; the publisher account, the real phone, the closed
  test and the production release stay owner steps; the listing uses the drafted texts until the lawyer (Q-GP11,
  Q-GP12).
- **Branch:** `feat/issue-1194-notifications-in-app`.

## Steps

1. Duplicate guard: only this run for #1194 (the other running run is a docs quick task). Claimed the issue
   (assignee, `in-progress`, 🤖 comment).
2. `android/twa-manifest.json`: `enableNotifications: true` (DD-GP08). `scripts/android-origins.mjs`
   `validateBaseManifest` now refuses a manifest with notifications off; its test updated.
3. `docs/store/google-play/`: `README.md`, `listing.pl.md`, `listing.en.md` (title 28/26, short 79/76, full
   1529/1448 characters), `data-safety.md`, `content-rating.md` (18+), `screenshots.md`, `device-test.md` (TEST-GP11
   protocol with the J-GP05 allow, deny and untrusted-origin paths), `feature-graphic.svg` and its 1024×500 PNG
   (rendered with the Playwright Chromium of `packages/app`), `icon-512.png` (copy of `android/icons/icon-512.png`).
4. `scripts/check-store-listing.mjs` (TEST-GP09) with `packages/app/scripts/__tests__/check-store-listing.test.mjs`
   (100 % lines, branches, functions); `yarn store-listing:check` in `package.json` and as a `yarn verify` step after
   `android:check`.
5. `docs/ops/demo-club.md` (REQ-GP08, DD-GP09, GP-AC-09 review sign-in check); `docs/ops/android-release.md`:
   notifications row, *When to release* (Q-GP10), link to the device protocol.
6. Spec: Q-GP08 and Q-GP10 resolved, the demo slug, changelog file `2026-12-06-issue-1194-phase-4.md`.

## Decisions

- **Demo slug `demo-vereino`, not `demo`.** `demo` is in `RESERVED_CLUB_SLUGS` (`club_core/lib/club-onboarding.ts`),
  so `create-club` refuses it. The owner asked for a runbook only, and lifting a reservation would let any club claim
  the label; the runbook uses `demo-vereino` and the spec records the change (REQ-GP08, DD-GP09, Q-GP08 row,
  changelog). The owner can still choose another non-reserved slug before creating the club.
- **Demo club not counted in the pilot register.** Otherwise the production pilot rules (reminders, lapse rule when
  turned on) would restrict the review club; the runbook unticks *Counted* and writes the demo note (DD-GP09: "marked
  demo in the pilot register's notes").
- **Publisher check.** TEST-GP09 asks that `{publisher}` be the only publisher reference. The check refuses a phrase
  that introduces the provider ("provided by", "published by", "udostępniane przez", a "Publisher:"/"Wydawca:"
  label) unless the placeholder follows, in the listing files and every module catalog; a plain noun ("Wydawca
  Vereino jest administratorem…", the existing Polish privacy text) is allowed since it names nobody. With
  `VEREINO_STORE_PUBLISHER_NAME` set in the shell it also refuses any file containing that name.
- **Screenshots stay an owner step.** They must come from the demo club on production (BR-GP5), which does not exist
  yet; the check validates any PNG later added to `screenshots/` (1080×1920).
- **No web code change for J-GP05.** D-053's prompt and denied state work unchanged inside the TWA (Chrome delegates
  `Notification.requestPermission()`); the spec's phase 4 deliverables list no web change. The journey's "link to the
  app's Android notification settings" cannot be opened from a web page; the device protocol checks the denied state
  and the Android settings path instead (follow-up suggestion in the PR).
- **Phase 2 (#1192) is not merged yet (PR #1203).** Phase 4 depends on phase 3 only; the listing and Data safety
  describe "Usuń konto" as it will ship, and the README lists phase 2 as a precondition of the production release.

## Files changed

`android/twa-manifest.json`, `scripts/android-origins.mjs`, `packages/app/scripts/__tests__/android-origins.test.mjs`,
`scripts/check-store-listing.mjs`, `packages/app/scripts/__tests__/check-store-listing.test.mjs`, `package.json`,
`scripts/verify.mjs`, `docs/store/google-play/**`, `docs/ops/demo-club.md`, `docs/ops/android-release.md`,
`.ai/specs/2026-12-03-vereino-google-play-android-app.md`,
`.ai/specs/changelog/2026-12-03-vereino-google-play-android-app/2026-12-06-issue-1194-phase-4.md`, lesson
`.ai/lessons/spec-named-club-slug-check-reserved-labels.md`, this log.

## Commands and results

- `node scripts/check-store-listing.mjs` → `store-listing:check: docs/store/google-play valid (pl, en)`.
- `node scripts/android-origins.mjs check` → valid (production 1, staging 1 origin).
- Both script test files with coverage thresholds 100 % → 32 tests pass, 100 % lines/branches/functions.
- `yarn verify` → see the PR body (result recorded there).
- No integration test: the phase adds no route, command, page or spec file under `packages/app/.ai/qa/tests`.

## Open problems and next steps (owner)

- Publisher account; the demo club on production by `docs/ops/demo-club.md`; screenshots; the release build with
  notifications on; the device test on a real Android 13+ phone (GP-AC-09, GP-AC-10); the closed test (12 testers,
  14 days for a personal account); the production release after Q-GP11, Q-GP12 and phase 2.
