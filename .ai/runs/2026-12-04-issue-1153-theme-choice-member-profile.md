# Run: theme choice in the member profile (#1153)

- **Goal / trigger:** cezar run `vereino-issue` for #1153 (owner-authored feature, labels `enhancement`, `priority-low`, `risk-low`): a member picks System, Light or Dark in `/club/profile`.
- **Issue / branch:** #1153, `feat/issue-1153-theme-choice-member-profile`.
- **Spec gate:** direct. No new contract, route, field or migration; the issue's acceptance criteria are the spec. Storing the choice on the account stays out of scope (Ask First, per the issue).

## Steps

1. Duplicate guard: no other queued or running run for #1153. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. Read the platform theme: `ThemeProvider` (`useTheme().setTheme`, `localStorage['om-theme']`, `matchMedia` listener for System), `ThemeToggle` and the profile-menu switch in `ProfileDropdown` use the same provider and key.
3. Added `people/components/club/ThemeSection.tsx`: a labelled `RadioGroup` (platform `Radio`) with System / Light / Dark (`common.theme.*` labels), 44 px rows, applied at once, not part of the profile form's save. Placed after the profile form in `ClubProfilePage`.
4. Catalog keys `people.club.profile.theme.title` / `.description` in `people/i18n/en.json` and `pl.json`.
5. Integration test `people/ISSUE-1153-theme-choice.spec.ts`: default System follows the emulated scheme; Light while the phone is dark and Dark (keyboard) while it is light, each applied at once and kept after a reload; System follows the phone again, also after a change; 44 px targets and no sideways scroll at 375 px; axe light/dark in pl and en; the club administrator's panel profile-menu switch and the profile choice show the same state both ways.

## Decisions

- Theme lives outside the profile `<form>`: it applies at once (the issue says "changes at once"), while the form saves account data with a lock token.
- The keyboard step arrows to "Dark" and selects it with Space: in the first run, ArrowDown moved focus to the next radio but did not select it (platform `Radio`, Radix), so the test asserts focus and then Space.

## Commands and results

- `yarn generate` — ok; `yarn typecheck` — exit 0.
- `yarn qa-texts:check` — 0 problems; eslint + prettier on changed files — clean.
- `yarn test:integration:vereino --filter ISSUE-1153` — first run failed: `expect(locator).toBeChecked() failed … Expected: checked Received: unchecked` (ArrowDown step, see Decisions); after the fix: `1 passed (1.5m)`; rerun with section screenshots attached (pl/en dark, light): `1 passed (1.5m)`.
- `yarn verify` — `[verify] all 25 step(s) passed`; `yarn guard` — no blocking findings.

## Files changed

- `packages/app/src/modules/people/components/club/ThemeSection.tsx` (new)
- `packages/app/src/modules/people/components/club/ClubProfilePage.tsx`
- `packages/app/src/modules/people/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/people/ISSUE-1153-theme-choice.spec.ts` (new)

## Open problems / next steps

- Per-account theme (follows the person across devices) needs a new field: a separate, Ask First issue if wanted.
