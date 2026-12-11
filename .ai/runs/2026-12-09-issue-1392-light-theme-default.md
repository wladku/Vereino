# Run: light theme by default everywhere (#1392)

- **Trigger**: cezar `vereino-issue` run `810bbcdf-84c3-423a-9dca-e0d005cd5b33` (label `cezar` on #1392, opened by the owner).
- **Issue**: #1392. **Branch**: `feat/issue-1392-light-theme-default-everywhere`. **Spec**: none (owner decision recorded on the issue; small change, `direct` route).

## Goal

With no stored theme choice every page renders light, whatever the device's colour scheme, with no dark frame before
hydration; a stored Dark or System still wins; the profile's Appearance copy no longer says the default follows the phone.

## Steps and decisions

1. Duplicate guard: no other queued/running run for #1392. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. The platform `ThemeProvider` (`@open-mercato/ui` 0.10.1) starts at "system" when storage is empty, takes no default
   prop and does not export its context, so a Vereino wrapper cannot replace it without breaking the panel's
   `ThemeToggle` / `ProfileDropdown`. Chosen: the issue's "stored-default seed" — `lightDefaultThemeInitScript` in
   `@vereino/core` replaces `THEME_INIT_SCRIPT` in the root layout, stores `light` before paint when nothing (or an
   unknown value) is stored, and sets the `dark` class from the stored choice. The provider then reads `light`, so the
   Appearance section shows Light. The storage key comes from the platform (`THEME_STORAGE_KEY`). No upstream change
   needed.
3. Offline page of the web app (`club_core/lib/web-app.ts`): dropped its `prefers-color-scheme: dark` rule.
4. Copy: `people.club.profile.theme.description` (en, pl — the module's only catalogs) now says Light is the default.
5. Integration suite: over a hundred tests emulate a dark device to scan or screenshot dark. Instead of editing each,
   `playwright.config.ts` stores `om-theme=system` for the app's origin in every context (`use.storageState`;
   Playwright applies it to `browser.newContext()` too), so their behaviour is unchanged. New `ISSUE-1392` opts out
   with empty storage and checks the default on `/p/<slug>`, `/login`, `/club`, `/club/profile` and `/backend` on a
   dark device, no dark frame (MutationObserver from an init script), and a stored Dark/System winning. `ISSUE-1153`
   comments updated (its behaviour is unchanged under the suite seed).
6. Lesson `dark-scheme-tests-need-a-stored-system-theme`.

## Known limit

If the browser blocks localStorage, the seed cannot be stored and the platform provider falls back to "system" after
hydration (the pre-paint script still renders light). Fixing that needs a default prop upstream.

## Files changed

- `packages/core/src/theme-default.ts`, `packages/core/src/__tests__/theme-default.test.mjs`, `packages/core/src/index.ts`
- `packages/app/src/app/layout.tsx`
- `packages/app/src/modules/club_core/lib/web-app.ts`, `.../lib/__tests__/web-app.test.ts`
- `packages/app/src/modules/people/components/club/ThemeSection.tsx`, `people/i18n/en.json`, `people/i18n/pl.json`
- `packages/app/.ai/qa/tests/playwright.config.ts`, `people/ISSUE-1392-light-theme-default.spec.ts`, `people/ISSUE-1153-theme-choice.spec.ts`
- `.ai/lessons/dark-scheme-tests-need-a-stored-system-theme.md`

## Commands and results

- `yarn workspace @vereino/core test` — pass, 100 % lines/branches/functions (theme-default.ts 100 %).
- `npx jest src/modules/club_core/lib/__tests__/web-app.test.ts` — 22 passed.
- `yarn test:integration:vereino --filter ISSUE-1392` — 1 passed (1.6 m).
- `--filter ISSUE-1153 --no-build` — 1 passed; `--filter E02-S05 --no-build` — 3 passed; `--filter ISSUE-481 --no-build`
  (waits for the `dark` class under an emulated dark device) — 1 passed. These confirm the suite seed keeps the
  existing dark-scheme tests working.
- `yarn verify`: first run failed at `lint` (3 × `no-confusing-void-expression` in the new spec, fixed), then at
  `format:check` (the new core test, fixed with `yarn format`); final full run: all 27 steps passed.
- `yarn guard`: no blocking findings.

## Next steps

- PR review and merge train. Optional upstream ask: a `defaultTheme` prop on `ThemeProvider` would remove the seed.
