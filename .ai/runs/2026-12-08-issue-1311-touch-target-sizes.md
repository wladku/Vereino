# Run: 44 px touch targets on open-event consents, "Delete account", SZSP marks and the attendant's rental page (#1311)

- **Trigger:** cezar `vereino-issue` run `009b4c0b`, issue labelled `cezar` (2026-12-08), skill `om-auto-fix-issue`.
- **Spec / issue / branch:** no spec (bug fix, `direct`); #1311; branch `fix/issue-1311-touch-target-sizes` from `main` `b0a0aa30`.

## Goal

The four phone screens #1311 names give every control a hit area of at least 44 × 44 px at 375 px in pl and en, with
no visual change beyond the larger hit areas (R05.1, E20-S12 #491).

## Steps

1. Duplicate guard (no other run for #1311), claimed the issue (assignee, `in-progress`, `🤖` comment).
2. `open_events/components/public/SignupForm.tsx` `CheckField`: the consent `Label` fills the 44 px row
   (`flex-1 items-start self-stretch`), as #1268 did for the enrolment copy.
3. `people/components/club/ClubDeleteAccountPage.tsx`: the erasure `Label` fills its 44 px row (`flex-1 self-stretch`).
4. `activities/components/club/ClubSzspList.tsx`: the "planned" and "copied" labels fill their rows
   (`flex flex-1 items-center self-stretch`).
5. `facilities/components/RentalRecord.tsx`: in the `phone` variant the action buttons get `min-h-11`; the root carries
   `data-variant`, and a scoped rule in `packages/app/src/app/globals.css` makes the buttons of its form 44 px high on the
   phone (the save button is the platform `CrudForm` footer, which takes no class); the panel keeps `size="sm"`.
6. New integration test `platform/ISSUE-1311-touch-targets-consents-szsp-rentals.spec.ts`: four cases (sign-up step 2,
   delete account, SZSP list of a gold club's coach, attendant's rental page), each in pl and en at 375 × 812, measured
   with `undersizedTargets` (text inputs and headers skipped, as in ISSUE-1268); a tap on the far end of each consent's
   and mark's row toggles it; light/dark screenshots in Polish.
7. Lesson `member-touch-targets-measure-the-hit-area` extended (phone variant of a shared panel component, `CrudForm`
   footer, copied components).

## Decisions

- The `CrudForm` footer is reached by a `globals.css` rule scoped to `[data-variant="phone"]`, as #1210 did for platform
  markup: the first try, `[&_button]:min-h-11` on the form wrapper, fails `ds:check` (`arbitrary-tailwind`).
- `facilities/components/public/PublicRequestDialog.tsx` has the same short consent label (`leading-snug` only); it is
  outside the issue's four screens and has no touch-target test, so it is reported as a follow-up, not fixed here.

## Files changed

- `packages/app/src/modules/open_events/components/public/SignupForm.tsx`
- `packages/app/src/modules/people/components/club/ClubDeleteAccountPage.tsx`
- `packages/app/src/modules/activities/components/club/ClubSzspList.tsx`
- `packages/app/src/modules/facilities/components/RentalRecord.tsx`, `packages/app/src/app/globals.css`
- `packages/app/.ai/qa/tests/platform/ISSUE-1311-touch-targets-consents-szsp-rentals.spec.ts`
- `.ai/lessons/member-touch-targets-measure-the-hit-area.md`

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1311` with the fix: `4 passed (2.5m)`; again after `yarn format`:
  `4 passed (2.4m)`.
- The same test with the four component changes reverted: exit 1 (the oracle fails without the fix); fix re-applied.
- `yarn verify`: first run failed at `lint` only on the local Playwright report under
  `packages/app/.ai/qa/test-results/html` (gitignored artifacts of the test run: `react-hooks/rules-of-hooks` in
  `defaultSettingsView-*.js`); report removed, resumed with `yarn verify --from lint`: failed at `ds:check`
  (`RentalRecord.tsx:422:62 [arbitrary-tailwind] Use the design-system scale instead of arbitrary Tailwind values.`);
  replaced by the scoped CSS rule, ISSUE-1311 re-run and `yarn verify --from ds:check`: all 20 steps passed; then one full `yarn verify` run: `all 27 step(s) passed`.
- Older tests of the touched screens, one id per run: TEST-OE02, TEST-GP07, TEST-SZ02, TEST-R13 — each `1 passed`.
- `yarn guard`: "No blocking findings."

## Open problems / next steps

- Follow-up: the public facility request dialog's rules consent (see Decisions).
