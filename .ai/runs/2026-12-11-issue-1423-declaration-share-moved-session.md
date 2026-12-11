# Run: issue #1423 — declaration share counts a moved session on its slot date

- **Trigger:** cezar `vereino-issue` run (issue labelled `cezar`), 2026-12-11; skill `om-auto-fix-issue`.
- **Issue:** #1423 (bug, priority-low, risk-low); route `direct` (bug fix), `debugging` + `module-data`.
- **Branch:** `fix/issue-1423-declaration-share-moved-session`.

## Steps

1. Duplicate guard: no earlier queued/running run for #1423. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Root cause (confirmed by the issue and lesson `moved-session-keeps-occurrence-date`): `readDeclarationShare` in
   `activities/services/declaration-share.ts` selected `done` sessions by `occurrence_date`, the series slot date that a
   move leaves unchanged.
3. Fix: filter on `start_at` in `[zonedInstant(from, '00:00', tz), zonedInstant(to + 1 day, '00:00', tz))`, as
   `services/pzpn-export.ts` does. The roster stays keyed on the slot date (`rosterOn(groupId, occurrenceDate)`), as the
   lesson prescribes for roster checks.
4. TEST-AN07: dropped the slot-date workaround; the share period is now today − 1 … today + 1, which excludes the
   moved session's slot date (today + 5), so the test pins the fix (it fails on the old filter).
5. E27-S01 pinned the old filter: its "period edges" block moved two sessions by rewriting `occurrence_date` to the
   first day of the default period and the day before. With the fix it failed verbatim:
   `expect(rowOf(edges.body, family.pool)).toMatchObject(...)` — expected `sessions: 1, confirm 1/1 100`, received
   `sessions: 2, confirm 1/2 50` (both sessions still started today). Rewrote the block to move `start_at`/`end_at`
   (and the seeded `declared_at`, by the same shift) to 00:30 Warsaw on day −27 (23:30 UTC on day −28) and 23:30 on
   day −28, leaving the slot date at today: it now pins both the club-zone edge and the slot-date independence.
6. Lesson `moved-session-keeps-occurrence-date` updated with the third occurrence and the declaration share.

## Decisions

- No unit test: the change is in a service (covered by integration tests, S13.1); no `lib/**` function changed.
- `coach-units.ts` (`loadSessions`) and `pilot-indicators.ts` still filter by `occurrence_date` with the same effect;
  out of scope for #1423, filed as follow-up #1453 instead of widening this fix.

## Files changed

- `packages/app/src/modules/activities/services/declaration-share.ts`
- `packages/app/.ai/qa/tests/activities/TEST-AN07-excused-in-reports.spec.ts`
- `packages/app/.ai/qa/tests/activities/E27-S01-declaration-share-report.spec.ts`
- `.ai/lessons/moved-session-keeps-occurrence-date.md`
- `.ai/runs/2026-12-11-issue-1423-declaration-share-moved-session.md`

## Commands and results

- `yarn test:integration:vereino --filter TEST-AN07` — 1 passed (1.6m).
- `yarn test:integration:vereino --filter E27-S02` — 1 passed (1.8m).
- `yarn test:integration:vereino --filter E27-S01` — first run failed on the old edge block (see step 5); second run
  failed on my helper: `error: operator does not exist: timestamp with time zone + timestamp with time zone` (missing
  parentheses around the shift); third run 1 passed (1.7m).
- `yarn verify` — all 27 steps passed.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- #1453: the same slot-date filter in coach units and the pilot indicators.
