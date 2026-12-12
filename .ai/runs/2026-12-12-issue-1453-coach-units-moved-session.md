# Run: issue #1453 — coach units and pilot indicators count a moved session on its slot date

- **Trigger:** cezar `vereino-issue` run (issue labelled `cezar`), 2026-12-12; skill `om-auto-fix-issue`.
- **Issue:** #1453 (bug, priority-low, risk-low; filed by the #1423 run); route `direct` (bug fix), `debugging` +
  `module-data`.
- **Branch:** `fix/issue-1453-coach-units-moved-session`.

## Steps

1. Duplicate guard: no other queued/running run for #1453. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Root cause (as the issue and lesson `moved-session-keeps-occurrence-date` say): `loadSessions` and `countUnsettled`
   in `activities/services/coach-units.ts` and `readPilotIndicators` in `services/pilot-indicators.ts` selected the
   period by `occurrence_date`, the series slot date a move leaves unchanged.
3. Fix: both filter `start_at` in `[zonedInstant(from, '00:00', tz), zonedInstant(to + 1 day, '00:00', tz))` in the
   club zone (`attendanceSettings(...).timeZone` for coach units; the indicators already receive it). The coach units
   report also prints, and prices contracts on, `calendarDateInZone(start_at, tz)` instead of the slot date.
4. Tests: E06-S14 moves Marek's own training to 00:30 Warsaw on the 1st of next month (slot stays today): this month's
   row drops to planned 1 / balance 0, next month's row lists the session with that date; the move is undone before
   the rest of the test. E27-S03 asks the indicators for the days the seeded sessions ran (−4…−3: 8 of 10, 2 of 3) and
   for their slot days only (−2…0: none). On the old filter both assertions fail (the next-month report has no row;
   the ran-days period counts nothing).
5. Lesson `moved-session-keeps-occurrence-date` extended with this occurrence.

## Decisions

- No unit test: only services changed (integration-covered, S13.1); no `lib/**` function changed.
- The `date` of a session in the coach units response now is the day it ran; same shape, a bug fix of its value.
- Remaining `occurrenceDate` range reads (calendar `$or` with `startAt`, generation/rollover/schedule jobs,
  declaration links, came-of-age) are slot-keyed by design and stay.

## Files changed

- `packages/app/src/modules/activities/services/coach-units.ts`
- `packages/app/src/modules/activities/services/pilot-indicators.ts`
- `packages/app/.ai/qa/tests/activities/E06-S14-coach-contracts-units-report.spec.ts`
- `packages/app/.ai/qa/tests/activities/E27-S03-pilot-leading-indicators.spec.ts`
- `.ai/lessons/moved-session-keeps-occurrence-date.md`
- `.ai/runs/2026-12-12-issue-1453-coach-units-moved-session.md`

## Commands and results

- `yarn typecheck` — first run: `TS2698: Spread types may only be created from object types` (helper typed as
  `FilterQuery`); fixed with a concrete return type; then green. `yarn typecheck:qa` — green.
- `yarn test:integration:vereino --filter E06-S14` — 1 passed (1.8m).
- `yarn test:integration:vereino --filter E27-S03` — 1 passed (1.8m).
- `yarn lessons:check` — valid.
- `yarn guard` — no blocking findings.
- `yarn verify` — first run failed at `format:check` (`coach-units.ts is not formatted`); `yarn format`, then
  `yarn verify --from format:check` — all 21 steps passed (the steps before it passed in the first run).

## Open problems / next steps

- None known.
