# Run: PR #1002 — merge `main` after #1001 (pilot register phase 2) and fix the failed `integration` check

- **Trigger:** cezar `vereino-pr` run 110229d9 (om-auto-fix-pr), 2026-12-01.
- **Issue / PR / branch:** #995 / #1002 / `feat/issue-995-reminders-deciding-status-admin-view` (worked on a detached HEAD at
  its origin tip, pushed with `git push origin HEAD:<branch>`; no force-push, no rebase).

## Goal

The PR conflicted with `main` after #1001 (phase 2: monthly snapshot and size tiers) landed, and the required check
`integration` was red.

## Steps and decisions

1. Duplicate guard: no earlier queued/running run for #1002. Claimed the PR (assignee, `in-progress`, 🤖 comment).
2. Classified the red `integration`: shard 4/8 of CI run 46703062095 was cancelled at the job's time limit (45 min)
   after tests 58–60 passed; no test failed. Infrastructure/timeout, not a code failure — the new push reruns it.
3. Merged `origin/main`. Conflicts in 11 files, all from #1001 touching the same module:
   - `commands/pilots.ts`: union — `PilotLogAction` holds `snapshot`, `advance` and `reminder`; the result type keeps
     both `context`/`reminder` (#995) and `snapshot` (#994); the log context merges both; all three system commands
     are registered.
   - The daily job: #1001 made the worker run `record_snapshot`, this PR made it run `runDaily` (status move,
     reminder). Decision: `services/daily.ts` runs the snapshot **first**, then the status move and the reminder, and
     the worker and the shell command `pilot_register daily` both use it (the club-jobs comment of each side already
     said the other phase joins the same job). A snapshot failure (`groups` missing) throws before the status move,
     so the engine retries the whole day; every step is idempotent. `DailyResult` gains a `snapshot` step.
   - `lib/club-jobs.ts` (one description for all steps), `workers/daily.ts`, `di.ts`, `data/validators.ts`, i18n
     catalogs, `_fixtures/pilot-register.ts`: unions. `lib/__tests__/club-jobs.test.ts` and
     `ISSUE-629-retire-club-schedules.spec.ts` (both sides added the same job, 25 sweep schedules): `main`'s version.
   - `AGENTS.md`: `main`'s scope note plus this PR's two additions (shell twin of the daily job, club status route).
   - `docs/ops/clubs.md` (auto-merged): the `pilot_register daily` sentence now names the snapshot step.

## Commands and results

- `yarn generate` → ok; `yarn typecheck` → ok.
- `yarn workspace @vereino/app jest src/modules/pilot_register` → 9 suites, 68 tests passed.
- `yarn verify` → stopped at `format:check` (`commands/pilots.ts`: the merged union type); `yarn format`, committed
  as a `style` commit, then `yarn verify --from format:check` → all remaining 19 steps passed (the first 6 passed in
  the first run).
- `yarn test:integration:vereino --filter <ID>`, one id per run: `TEST-PR06` 1 passed (1.7m), `TEST-PR05` 1 passed
  (1.3m), `TEST-PR07` 1 passed (1.3m), `TEST-PR08` 1 passed (1.3m), `TEST-PR02` 1 passed (1.3m).

## Files changed

`.ai/runs/2026-12-01-pr-1002-merge-main-phase-2.md`, the merge commit (files listed above), `docs/ops/clubs.md`,
`packages/app/src/modules/pilot_register/services/daily.ts`.

## Open problems / next steps

- The merge train picks the PR up again once the required checks are green.
