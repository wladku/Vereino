# Run: #1907 — Today's session cards name the group and the section once

- **Trigger:** cezar `vereino-issue` run `21ac3879-ea09-4e30-9eb3-98e72b163ddb` (issue labelled `cezar`), skill `om-auto-fix-issue`.
- **Issue:** #1907 (found in the phone review round 3, #1903).
- **Branch:** `fix/issue-1907-session-cards-repeat-group`.
- **Spec gate:** `direct` (UI bug fix; no migration, route, contract or dependency).

## Steps

1. Duplicate guard: no other queued/running run for #1907. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Root cause: `activities/widgets/injection/club-today/widget.client.tsx`
   - the coach's "My sessions" row joined `activityName` and `groupName` with " · " instead of the #1465 `sessionTitle` helper;
   - the member card's grey line joined `groupName` and `sectionName`, repeating the group already named by the title and the
     section that `SessionCardFacts` shows with its dot.
3. Fix: coach row uses `sessionTitle(activityName, groupName)`; the member card's grey line uses the new
   `sessionGroupLine(activityName, groupName)` in `activities/lib/session-title.ts` (the group only when the title does not
   name it, same whole-word rule), and no longer carries the section.
4. Tests: unit tests for `sessionGroupLine` (100 % coverage kept); new integration test
   `ISSUE-1907-today-cards-name-group-once` (guardian card and coach row at 375 px, an activity named after its group and
   one that is not); `E06-S16-today-declarations` asserted the old "Żaki · Akademia piłkarska" line and now asserts the
   group in the link and the section in the facts only.

## Decisions

- Kept the grey group line for activities that do not name their group (the member title shows the activity name alone),
  rather than moving the group into the title: the smallest change matching the issue's expected result.
- Grepped `packages/app/.ai/qa/tests` for `club-today-coach-session` / `club-today-card` / `club-today-session` text
  assertions; only E06-S16 asserted the joined line.

## Files changed

- `packages/app/src/modules/activities/lib/session-title.ts`, `lib/__tests__/session-title.test.ts`
- `packages/app/src/modules/activities/widgets/injection/club-today/widget.client.tsx`
- `packages/app/.ai/qa/tests/activities/ISSUE-1907-today-cards-name-group-once.spec.ts` (new)
- `packages/app/.ai/qa/tests/activities/E06-S16-today-declarations.spec.ts`

## Commands and results

- `yarn workspace @vereino/app jest src/modules/activities/lib/__tests__/session-title.test.ts` — 9 passed.
- `yarn test:integration:vereino --filter ISSUE-1907` — first two runs failed on the fixture setup (one-off event needs a
  place: 422 `venue_or_place_required`; a one-off event cannot be a training: 422 `event_type_not_allowed`); fixed the
  test to a sparring at the pitch; then 1 passed (2.3m).
- `yarn test:integration:vereino --filter E06-S16` — 1 passed (2.6m).
- `yarn verify` — the first run passed every step up to lint and failed at `format:check` (two changed files not
  formatted); after `yarn format`, `yarn verify --from format:check` passed all remaining steps (`[verify] all 21 step(s)
  passed`).
- `yarn guard` — no blocking findings.

## Open problems / next steps

- None in scope. The PR carries `needs-qa` (advisory, `risk-low`): a phone look at Today as coach and guardian in both
  locales.
