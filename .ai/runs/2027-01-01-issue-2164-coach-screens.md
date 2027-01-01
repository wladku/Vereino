# Run: new app style phase 3 — coach screens (#2164)

- **Trigger:** cezar run `bd1bfc87-0cb8-4ebb-9d3c-e9977b697d5d` (workflow vereino-issue, `/om-auto-fix-issue 2164`), issue #2164 (E61-S03, label `cezar`), epic #2161.
- **Spec:** `.ai/specs/2026-12-30-vereino-new-app-style.md`, phase 3 (approved by the owner on #2147; D-074). Phase 2 (#2163) merged as #2184.
- **Branch:** `feat/issue-2164-coach-screens-new-app-style`.
- **Duplicate guard:** no other queued or running run for #2164 when the run started.

## Steps

1. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run).
2. Split the four slices by module, with disjoint files. This session did Today's coach parts and attendance (activities). Two forked subagents in the same worktree did code and specs only, without builds or integration runs: places/booking (facilities) and cash/coach payments (payments, including the payments parts of coach Today).
3. Reviewed both diffs. Added the option-card look for the booking dialog's event type and teams (`slot/ClubBodies.tsx`), which the facilities subagent had left outside its scope.
4. `yarn verify`: green after two fixes. Lint flagged a test helper named `useLocale` (react-hooks rule); it was renamed. `yarn format` re-sorted the classes in five files.
5. Integration, one id per run: `TEST-VS06` (three spec files). The first run failed in all three:
   - the attendance spec counted rows before the list loaded; it now uses `toHaveCount(6)`;
   - the loading-state route handlers called `route.continue()` after the page had moved on (`route.continue: Route is already handled!`); the call now tolerates it.

   The second run: 3 passed. Then the existing specs the issue names (see Results).

## Decisions

- **Existing heights kept.** ISSUE-1464 bounds a row at 115 px and the save bar at 70 px. The new look therefore keeps the row padding and the 44 px bar buttons and raises only the marks to 46 px. No existing assertion changed.
- **Late mark:** a chosen mark gets its status colour and icon through `refresh:aria-checked:` (the Radix radio sets `aria-checked`). Present is success with a tick, absent is error with a cross, and late is neutral with `Timer`, never yellow (DD-VS05). No bulk "mark everyone present" button was added (LQ-04). The existing quick fill stays as it was.
- **Counter and hero counts** show data the page already has: the persons with a mark, and the calendar read's `summary` through `summaryLine`. They are elements hidden outside `html.vr`. New keys: `activities.club.attendance.counter` and `activities.club.today.later`.
- **Booking group stays a select.** Option cards would change the control that tests and users operate (REQ-VS08). The event type and teams were already labelled choice blocks and now get the option-card look.
- **Busy slots** on the day axis carry a kind word and a `currentColor` stripe pattern. A block too short for its text keeps the full text in its `title` (DD-VS10). The pattern and word render through `useStyleRefresh()`, so the panel's facility calendar shows them too under `all`.
- **Cash form:** the new classes apply only on the phone (`origin === 'phone'`), because the panel's `AcceptCashDialog` shares the form and the panel is phase 4. The saved payment is a white `DecisionCard` with a success band and no action (no undo, LQ-12).
- **Coach payments tile:** three figures that the widget already computes. The existing sentence stays for screen readers (`refresh:sr-only`).
- **New testids, on new elements only:** `club-today-coach-counts`, `club-today-coach-later`, `club-attendance-counter`, `cash-payer-options`, `cash-payer-card`, `cash-saved`, `cash-saved-outcome`, `club-tile-coach-payments-figures`. No existing testid, route, API, menu entry or data changed.

## Files changed

- activities: `ClubAttendancePage.tsx`, `AttendanceGroupsPage.tsx`, `AttendanceRate.tsx`, `AttendanceStatsTodayPart.tsx`, `CoverRequestsToday.tsx`, `GuardianContacts.tsx`, `widgets/injection/club-today/widget.client.tsx`, i18n en/pl.
- facilities: `club-places/ClubPlacesPage.tsx`, `ClubPlacePage.tsx`, `day-axis/DayAxis.tsx`, `DayEntries.tsx`, `RangeDays.tsx`, `slot/ClubBodies.tsx`.
- payments: `cash/CashAcceptForm.tsx`, `cash/CashTodayList.tsx`, `club/ClubCashPage.tsx`, `club/coach/CoachPaymentsPage.tsx`, `club/coach/CashHandoverSection.tsx`, `widgets/injection/club-coach-payments`, `club-today-cash-handovers`, i18n en/pl.
- Tests: `activities/TEST-VS06-coach-today-attendance.spec.ts`, `facilities/TEST-VS06-coach-places-booking.spec.ts`, `payments/TEST-VS06-coach-cash-payments.spec.ts`.
- Spec changelog `2027-01-01-issue-2164-phase-3.md`; this log.

## Results

- `yarn verify`: pass (every step, build included).
- `yarn test:integration:vereino --filter TEST-VS06`: 3 passed (4.2 min).
- Existing specs, one id per run, all green: `E03-S04` 1 passed, `ISSUE-1464` 1 passed, `TEST-083` 2 passed and 2 skipped (its two existing `test.fixme`s, #547/#548), `TEST-C13` 1 passed, `TEST-045` 1 passed, `TEST-R02` 1 passed, `TEST-R03` 1 passed, `ISSUE-493` 1 passed, `ISSUE-483` 1 passed, `TEST-089` 1 passed, `ISSUE-547` 1 passed.

## Open problems / next steps

- Exit gate: the owner signs off on staging. The owner then decides when to set `VEREINO_STYLE_REFRESH=member` in production (Q-VS04). That is an owner action, not part of the PR.
- Hour rows of the day axis stay 40 px high (the axis scale in `lib/day-axis`). They are not controls.
