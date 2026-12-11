# Run: the denied-notifications text inside the Android app (#1300)

- **Goal and trigger:** cezar run `e37a1580` (workflow `vereino-issue`), queued 2026-12-08 by the `cezar` label on
  #1300 (opened by the owner as a follow-up of PR #1221): inside the Android store app (TWA) the denied push state
  must name the phone's settings of the Vereino app, not "this browser's settings".
- **Spec:** `.ai/specs/2026-12-03-vereino-google-play-android-app.md` (deny path of the notifications journey, D-055).
- **Issue / branch:** #1300, `fix/issue-1300-denied-notifications-android-text`.

## Steps

1. Duplicate guard (no other queued or running run of #1300), claim on #1300 (assignee, `in-progress`, claim comment).
2. Found the existing TWA flag: `club_core/components/twa-flag.ts` (`useTwaFlag`, adopted once at the app root by
   `WebAppClient`, kept in `sessionStorage` `vereino.twa`), and the state texts in `web_push/components/use-push-settings.ts`.
3. Built the change (below), added unit tests and a step in the existing profile integration test, updated the spec's
   deny path with a changelog entry.
4. Ran the unit tests, the integration test, typecheck and `yarn verify` (results below).

## Decisions

- **No module-to-module import.** No business module imports another one's internals (only `@/modules/foundation`).
  The flag owner (`club_core`'s `WebAppClient`, already the provider of `MemberInstallLabelContext`) now also provides
  `MemberStoreAppContext` (new, `@vereino/ui` `member/store-app.ts`, with `useInStoreApp`); `web_push` reads it. Both
  push settings surfaces (member profile and `/backend/profile/push`) use it, since both run under `AppProviders`.
- **Pure choice in `web_push/lib/client-state.ts`:** `PUSH_STATE_TEXT` moved there from the hook file and
  `pushStateText(state, inStoreApp)` picks `web_push.profile.state.deniedStoreApp` for `denied` inside the app only.
- **Spec:** the deny path promised "a link to the app's Android notification settings"; a web page cannot open them
  (issue: out of scope), so the spec now says the text names those settings and no link is shown.
- No new route, dependency, migration or `data-testid` change; the browser text is unchanged.

## Files changed

- `packages/ui/src/member/store-app.ts`, `packages/ui/src/index.ts`, `packages/ui/src/__tests__/store-app.test.mjs`
- `packages/app/src/modules/club_core/components/WebAppClient.tsx`
- `packages/app/src/modules/web_push/lib/client-state.ts`, `lib/__tests__/client-state.test.ts`
- `packages/app/src/modules/web_push/components/use-push-settings.ts`, `ProfilePushSection.tsx`, `PanelPushSettings.tsx`
- `packages/app/src/modules/web_push/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/web_push/ISSUE-1123-web-push-profile.spec.ts`
- `.ai/specs/2026-12-03-vereino-google-play-android-app.md`, its changelog entry `2026-12-08-issue-1300-denied-text-in-app.md`

## Commands and results

- `npx jest src/modules/web_push/lib/__tests__/client-state.test.ts` (packages/app): 11 passed; `client-state.ts`
  100 % statements, branches, functions and lines.
- `yarn test` (packages/ui): passed, all files 100 % (`store-app.ts` 100 %).
- `yarn test:integration:vereino --filter ISSUE-1123`: 7 passed (2.2 min), including `ISSUE-1123-web-push-06` with
  the new store-app step.
- `yarn verify`: first run failed at `lint` (`@typescript-eslint/no-confusing-void-expression` on the new
  `page.evaluate(() => sessionStorage.setItem(...))` line; braces added), then at `format:check`
  (`packages/ui/src/__tests__/store-app.test.mjs is not formatted`; `yarn format`); resumed runs green to `build`,
  then one full green run.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- GP-AC-10 (real Android phone) still checks the wording by hand; headless Chromium cannot launch a TWA, so the
  integration test sets the tab's TWA flag directly.
