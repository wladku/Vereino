# Run: fix #1266 — sticky action bars sit on the bottom navigation

- **Trigger:** cezar `vereino-issue` run `bfac0443`, `om-auto-fix-issue 1266` (issue labeled `cezar`, 2026-12-06).
- **Issue:** #1266 — sticky action bars float 31 px above the member bottom navigation on a phone (`bottom-24`), or
  slide under it with a safe-area inset (`bottom-16`).
- **Branch:** `fix/issue-1266-sticky-action-bars-bottom-nav` (base `main` at `a290b758`).
- **Route:** `debugging` + `backend-ui` (member pages); direct fix, no spec (bug fix).

## Steps

1. Duplicate guard: only this run for #1266. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Measured the navigation from its classes (`BottomBar` in `packages/ui/src/member/member-shell.tsx`): 1 px border +
   `py-1` (0.5 rem) + `min-h-14` tabs (3.5 rem) + `pb-[env(safe-area-inset-bottom)]` = `calc(4rem + 1px + env(...))`,
   65 px without an inset, as the issue measured.
3. Added the token `--member-nav-height` to `packages/app/src/app/vereino-tokens.css` (Vereino's own tokens) and a
   pointer comment next to the navigation.
4. Replaced `bottom-24` (ten bars) and `bottom-16` (password, leave) with `bottom-(--member-nav-height)`. The iOS install
   hint (`WebAppClient.tsx`, a floating card, not a bar) keeps a 0.75 rem gap: `bottom-(--member-nav-height) mb-3` (ds:check refuses an arbitrary `calc()`),
   so it no longer overlaps a navigation grown by a 34 px inset (96 < 99 px before).
5. Password and leave bars also lose `sm:bottom-0`: the navigation shows at every width, so from `sm` up those two bars
   slid under it. The other bars stay `sm:static` as before.
6. Attendance focus clearance (#547): `scroll-mb` was bar height + 6.5 rem (6 rem offset + 0.5 rem); now bar height +
   `var(--member-nav-height)` + 0.5 rem.
7. New integration test `ISSUE-1266-sticky-bars-sit-on-bottom-nav.spec.ts`: at 375 × 812 the attendance bar's bottom
   equals the navigation's top (±1 px) and the navigation is 65 px; at 375 × 420 the password bar does too and its
   save button is fully above the navigation.

## Decisions

- Token in CSS rather than a class constant in `@vereino/ui`: the iOS hint lives outside `MemberShell` (in
  `AppProviders`), and the attendance `scroll-mb` needs the value inside a `calc()`.
- Safe-area inset is not simulated in the test: the app's viewport has no `viewport-fit=cover`, so
  `env(safe-area-inset-bottom)` is 0 in browsers (and on iOS Safari) today; the bars use the same `env()` term as the
  navigation, so they stay aligned if it ever becomes non-zero.

## Files changed

- `packages/app/src/app/vereino-tokens.css`, `packages/ui/src/member/member-shell.tsx` (comment)
- 12 member components (activities ×5, payments, open_events ×2, enrolment, people ×2) and `club_core/components/WebAppClient.tsx`
- `packages/app/.ai/qa/tests/activities/ISSUE-1266-sticky-bars-sit-on-bottom-nav.spec.ts` (new),
  `TEST-083-…spec.ts` (stale comment)

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1266` → 1 passed.
- `yarn test:integration:vereino --filter ISSUE-547` → 1 passed (focus clearance with the new `scroll-mb`).
- Screenshots (temporary, uncommitted spec): attendance at 375 × 812 and password at 375 × 420, PL and EN, light and
  dark; every bar sits on the navigation. Attached to the PR.
- `yarn verify` first run: failed at `ds:check`:
  `src/modules/club_core/components/WebAppClient.tsx:83:62 [arbitrary-tailwind] Use the design-system scale instead of
  arbitrary Tailwind values.` Fixed with `bottom-(--member-nav-height) mb-3`; `yarn verify --from ds:check` green, then
  one full `yarn verify`: all 26 steps passed.
- Lesson `sticky-bar-above-member-bottom-nav-uses-spacing-scale` rewritten: its rule (`bottom-24`) caused this bug.
- `yarn test:integration:vereino --filter E31-S01` (iOS install hint moved) → 4 passed.

## Open problems / next steps

- The app's viewport has no `viewport-fit=cover`; if it is ever added (e.g. for the Android TWA or an iOS standalone
  look), the bars follow the navigation automatically through the same `env()` term.
