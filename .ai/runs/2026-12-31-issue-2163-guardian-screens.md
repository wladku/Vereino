# Run: new app style phase 2 — guardian screens (#2163)

- **Trigger:** cezar run `caa49c51-5e26-4c0a-93bf-b23813bd4fa0` (workflow vereino-issue, `/om-auto-fix-issue 2163`), issue #2163 (E61-S02, label `cezar`), epic #2161.
- **Spec:** `.ai/specs/2026-12-30-vereino-new-app-style.md`, phase 2 (approved by the owner on #2147; D-074). Phase 1 (#2162) merged as #2182 and #2183.
- **Branch:** `feat/issue-2163-guardian-screens-new-app-style`.
- **Duplicate guard:** no other queued or running run for #2163 when the run started.

## Steps

1. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run).
2. Split the phase into the spec's three PR-sized slices with disjoint files and dispatched each as a cezar child task in its own worktree (shared brief: hard rules of REQ-VS08, the state set, test and delivery rules):
   - A `2518bada` — sign-in, password reset, invited password page (`TEST-VS05-sign-in-reset`);
   - B `c141ba07` — Today (guardian parts), calendar, session, ward (`TEST-VS05-guardian-today-calendar-session-ward`);
   - C `c6036b33` — orders, messages, payments, profile, More (`TEST-VS05-guardian-orders-messages-payments-profile`).
3. Reviewed each child's diff and merged A, C, then B with `--no-ff` (no conflicts).
4. One fix on top: the children's heading in More used `text-xs` (12 px); the spec's smallest text is 13 px (`text-tab`).
5. Ran the gate and the three TEST-VS05 specs on the combined branch.

## Decisions

- **Client switch for new-only markup** (B, approved by the root): `useStyleRefresh()` in `packages/ui/src/member/style-refresh.ts` reads `html.vr`. The `--awaiting-*` tokens are declared outside the scope too, so an unconditional `DecisionCard` would turn the switch-off look yellow. Its server snapshot is `false`; it is used only for content that renders after the client has its data, so the first paint shows no old-look flash. Lesson `new-look-markup-needs-the-client-switch`.
- **Existing controls keep their markup** (C): `OptionCard` and `FilterChip` have no old look, so swapping to them would change the switch-off screen; the existing radios, chips and rows got `refresh:` classes instead, and decorative additions are `hidden refresh:*`.
- **Today hero inside the calendar tile** (B): ISSUE-493 counts the children of the tile grid (at most three, R01.5) and about 20 specs scope session rows to `club-tile-calendar`, so the next session is the tile's first session link painted in the club colour; the greeting band is a club-colour card at the top of the content, the same pattern as the payments hero (C). Neither joins the shell header: the ward switcher row sits between.
- **Sign-in and reset decide on the server** (A): `styleRefreshCovers(parseStyleRefresh(VEREINO_STYLE_REFRESH).mode, 'member')`, the same switch as `html.vr`, so with the switch off the trees are exactly the old ones. The reset pages show the default colour and no club name: they have no trusted club (the club cookie can disagree with the `?tenant` hint).
- **Not done, because it would change behaviour (REQ-VS08):** size chips on the order form (sizes stay a select), a sent state for a new message (it opens the thread, as today), profile headings outside the cards, a success icon in the platform reset card, a back arrow on the invited page (no target). `MatchSquad` and `ReportAbsence` are coach-only and keep their markup (phase 3); tokens restyle them.
- **New testids, on new elements only:** `auth-page-back`, `club-more-people`, `club-payments-due-total`. No existing testid, route, API, menu entry or data changed.
- **Edited existing assertions:** none in integration tests. Unit tests that match class strings were updated for the new `refresh:` classes: `packages/ui/src/__tests__/calendar-list.test.mjs`, `packages/app/src/__tests__/ui/calendar-list.test.tsx`.

## Files changed (summary)

- Sign-in / reset: `app/login/page.tsx`, `app/(frontend)/reset/page.tsx`, `reset/[token]/page.tsx`, `club_core/components/SignInClubHeader.tsx` (`AuthPageHeader`), `people/components/club/InvitedPasswordPage.tsx`, login and reset rules in `globals.css`.
- Today / calendar / session / ward: `people/components/club/ClubTodayPage.tsx`, `ClubWardPage.tsx`, the guardian Today widgets, `activities/components/club/ClubCalendarPage.tsx`, `ClubSessionPage.tsx`, `WardMarker.tsx` (new), `activities/lib/declaration-decision.ts` (new, unit-tested), `@vereino/ui` `calendar-list.tsx` (`renderItemPersons`), `calendar-range-switch.tsx`, `style-refresh.ts` (new).
- Orders / messages / payments / profile / More: `payments/components/club/**`, `communication/components/club/Club{Messages,Thread,NewMessage}Page.tsx`, `people/components/club/ClubProfilePage.tsx`, `ThemeSection.tsx`, `@vereino/ui` `member-shell.tsx` (optional `people` prop), the 11 `*ClubFrame.tsx` (pass `profile.wards`), one `<nav>.wards` key in 11 modules' `en.json` / `pl.json`.
- Tests: three `TEST-VS05-*.spec.ts`; lessons `sign-in-card-hides-the-platform-brand-panel`, `new-look-markup-needs-the-client-switch`.

## Validation

- Combined branch: `yarn verify` — `[verify] all 28 step(s) passed`.
- Combined branch, fresh build: `yarn test:integration:vereino --filter TEST-VS05` — 5 passed (4.9m): sign-in, reset, invited password, guardian orders/messages/payments/profile/More, guardian Today/calendar/match/ward.
- Children, on their branches (one id per run, `--no-build` after one build), all passed: A — TEST-N09, ENG-TEST-16, ISSUE-1268, ISSUE-1384, ISSUE-1947, TEST-VS03, TEST-VS04, TEST-S04, TEST-PW02, ISSUE-2030, ISSUE-1210, TEST-2F02, ISSUE-1450; B — ISSUE-493, E06-S16, E06-S18, E06-S22, ISSUE-1907, TEST-N16, TEST-014, TEST-VS03, TEST-SQ02, ISSUE-1867, J-002, E20-S12, ISSUE-1124, E06-S19, TEST-AN01, E06-S15, TEST-I01, TEST-L09; C — E06-S22, TEST-N16, ISSUE-1268, TEST-M10, TEST-M13, TEST-C11, TEST-C12, E07-S03, E07-S04, E06-S20, ISSUE-1153, E09-S04, E06-S19, E20-S12. Each child's `yarn verify` passed.
- Problems met: B's first `yarn verify` failed at `test` on the app `calendar-list.test.tsx` class strings (fixed); A found that making the platform login card transparent revealed the `LoginBrandPanel` gradient, which axe reports as incomplete, not as a violation (lesson).

## Open problems / next steps

- Exit gate: the owner signs off each screen on staging against the mockup, in dark and with a yellow club; production stays `off`. Worth a look there: with a yellow club colour, the Today band and hero sit next to the yellow decision cards (within the spec).
- Phase 3 (coach screens) can reuse `useStyleRefresh()` for new-only markup.
