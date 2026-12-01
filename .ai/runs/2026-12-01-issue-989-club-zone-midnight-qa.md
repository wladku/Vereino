# Run: issue #989 — TEST-C14 and ISSUE-628 across club-zone midnight

- **Trigger:** cezar `vereino-issue` run (label `cezar` on #989), skill `om-auto-fix-issue`.
- **Issue:** #989 (owner-opened, `bug`, `priority-medium`, `risk-low`).
- **Branch:** `test/issue-989-club-zone-midnight-qa` (cezar worktree).
- **Spec:** none (test-only fix, route `direct`).

## Goal

Both integration tests pass whatever the time of day a run starts, including a run that crosses midnight or a month
end in the club zone (Europe/Warsaw).

## Steps

1. Duplicate guard: no other queued or running run for #989. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Root cause, TEST-C14: the generation part asserted `before_first_month` for `periodFromNow(0)` and ran
   `generate-charges` without `--now`. "This month" was taken from the wall clock at assertion time, while the server
   compares it with the month migration B was applied in; on 30 Nov 23:34 → assertion in December the month moved on.
3. Fix, TEST-C14: new helper `migrationBMonth()` reads `executed_at` of migration B from
   `mikro_orm_migrations_payments` (the same row `automaticGenerationSince` reads) and converts it to the club-zone
   month; the job runs with `--now` on the 28th of that month at 06:00, so the assertion depends on no clock read.
4. Root cause, ISSUE-628: `runProbes` compared each club A read taken before club B was seeded with the same read
   after; answers that depend on "today" (today's rentals, cash of the day, active memberships) changed when midnight
   passed between the two reads.
5. Fix, ISSUE-628: the probe engine records the club-zone day of each read (`DatedAnswer.day`, `null` when midnight
   passed during the call) and compares a before/after pair only when both have the same known day (`sameClubDay`);
   skipped pairs are returned as `acrossMidnight`, attached to the report and annotated. The day source is injectable
   (`clubDay`, default `calendarDate`) so a test can force the boundary.
6. Lesson `integration-tests-must-not-depend-on-the-clock` extended with the fourth shape and the rule "never read the
   clock twice to relate two moments".

## Decisions

- TEST-C14 takes the month from the database rather than one clock read at test start: the server's boundary is the
  migration's date, so only that read is always right (a CI database migrated before midnight, a test started after).
- ISSUE-628 skips rather than re-reads: after club B is seeded no "before" read can be taken again, so a pair from two
  different days carries no evidence either way. Leak-marker, status and existence checks still run for those reads.

## Files changed

- `packages/app/.ai/qa/tests/payments/TEST-C14-scheduled-jobs.spec.ts`
- `packages/app/.ai/qa/tests/_fixtures/isolation/probe.ts`
- `packages/app/.ai/qa/tests/foundation/ISSUE-628-cross-club-isolation.spec.ts`
- `.ai/lessons/integration-tests-must-not-depend-on-the-clock.md`

## Commands and results

- Forced boundary, TEST-C14 (temporary, not committed: `update mikro_orm_migrations_payments set executed_at =
  '2026-11-30T22:34:00Z'`, i.e. 23:34 club time on 30 Nov while the clock read 1 Dec, the incident's state):
  `yarn test:integration:vereino --filter TEST-C14` → `1 passed (2.1m)`.
- Forced boundary, ISSUE-628 (temporary: `snapshotReads(…, () => '2000-01-01')`, so every before/after pair differs
  in day; `VEREINO_ISOLATION_MODULES=facilities,payments,people`): `1 passed (1.9m)`, `acrossMidnight 164 problems 0`.
- As committed: `yarn test:integration:vereino --filter ISSUE-628` (full inventory) → `1 passed (3.0m)`;
  `--filter TEST-C14` → `1 passed (2.1m)`.
- `yarn verify` → `all 25 step(s) passed`; `yarn guard` → no blocking findings; `yarn lessons:check` → valid.

## Open problems

- A run that crosses midnight skips the before/after count comparison for the reads in between (listed in the report
  as `acrossMidnight`); the leak, status and existence checks still run for them.

## Next steps

- Merge train validates the PR.

## Follow-up: merge of `main` (2026-12-01, PR #990 fix run)

- `main` gained its own TEST-C14 fix in #975 (`migrationBAppliedAt()`: the first-month step runs with `--now` at
  migration B's `executed_at`). The merge keeps main's TEST-C14 unchanged and drops this branch's `migrationBMonth()`;
  the PR now changes only ISSUE-628 (`probe.ts`, the spec) and the lesson, which records both shapes (TEST-C14 as the
  fourth, ISSUE-628 as the fifth). Run log of that merge: `.ai/runs/2026-12-01-pr-990-merge-main.md`.
