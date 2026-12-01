# Run: PR #975 — integration shard 6/8 red (TEST-C14) and `merge-train-failed`

- **Trigger:** cezar `vereino-pr` run (om-auto-fix-pr), PR #975 (issue #974) labelled `merge-train-failed` after the
  required check `integration (shard 6/8)` failed on its head (Actions run 46528980083, job 142237722092).
- **Branch:** `fix/issue-974-transport-all-clear-empty-state`, worked on a detached HEAD at its `origin` tip and pushed
  with `git push origin HEAD:fix/issue-974-transport-all-clear-empty-state`. `origin/main` was already contained in the
  head (merge: "Already up to date").

## Root cause

- The only failure was `TEST-C14 generation, overdue reminders and the two sweeps run on a schedule` (both attempts):
  the first `generate-charges` run expected `{ due: false, period: '2026-12', reason: 'before_first_month' }` and got
  `{ due: true, period: '2026-12' }`.
- The shard started at 22:44 UTC on 2026-11-30 and applied the migrations at about 22:46 UTC (23:46 club time,
  November); the step ran at 23:13 UTC (00:13 club time, 1 December). Migration B's month was November, so December was
  already the first automatic month. The test assumed "migration B's month = the wall clock's month", which is false
  for a run that crosses midnight at a month's end. Not caused by the lifts change of #974; the job's behaviour is
  correct (DD-C08).

## Changes

- `packages/app/.ai/qa/tests/payments/TEST-C14-scheduled-jobs.spec.ts`: the `before_first_month` step runs the job with
  `--now` = migration B's own `executed_at` (read from `mikro_orm_migrations_payments` with the same query as
  `automaticGenerationSince`) and checks no generation exists for the period the job reports. The later steps keep
  `periodFromNow(1..3)`, which are always after migration B's month.
- Lesson `integration-tests-must-not-depend-on-the-clock`: fourth shape (a boundary recorded at setup vs. the clock of a
  later step).

## Commands and results

- `yarn test:integration:vereino --filter TEST-C14` — `1 passed (2.1m)` (local, Testcontainers).
- `yarn typecheck:qa` — exit 0; `prettier --check` on the spec — clean; `yarn lessons:check` — valid; `yarn guard` — no blocking findings.

## Open problems / next steps

- None in code. The train clears `merge-train-failed` on the new commit and retests the PR.
