# Run: PR #1709 integration shards 6/9 and 7/9 failures (#1690)

- **Goal and trigger:** cezar `vereino-pr` run (om-auto-fix-pr); PR #1709 carried `merge-train-failed` after the required checks `integration (shard 6/9)` and `integration (shard 7/9)` failed on head `7e93a2e43` (CI run 50107248546).
- **Issue / PR / branch:** #1690 / #1709 / detached HEAD at `origin/feat/issue-1690-exercise-library-training-outlines`, pushed as `HEAD:feat/issue-1690-exercise-library-training-outlines`.

## Steps

1. Duplicate guard: no other queued or running run for #1709/#1690.
2. Base: the PR head already contained the latest `origin/main` (`db3f2575b`); no merge needed.
3. Shard 7/9 (job 154517257106): 80 passed, 1 failed on both tries — `club_core/TEST-N01-club-sidebar-group.spec.ts:168`:
   `Error: pl: groups.nav.group … + "/backend/training/exercises"`. The PR adds the backend page `/backend/training/exercises` (`pageGroupKey: 'groups.nav.group'`, `pageOrder: 36`, after Training outlines), and TEST-N01 lists the Classes group's items in order. Real test gap (AGENTS.md: a new menu item greps the QA tests for older tests that assert the menu).
4. Fix: TEST-N01 expects `['/backend/training/exercises', 'training.exercises.title']` after the training outlines. No other test asserts the order of that group (grep for `groups.nav.group` and the neighbouring hrefs).
5. Shard 6/9 (job 154517257058): `Timed out waiting 3000s for the test suite to run` — 85 passed, 1 flaky (`pilot_register/TEST-PR09-lapse-rule.spec.ts:157`, passed on retry), 2 did not run. The shard holds no test of this PR. `main` hit the same 50-minute cap on shard 6 the same day (CI run 50067371438: 83 passed, 2 did not run). Tracked by #1705, fixed by the open PR #1713 (ten shards on a duration table); not addressed here.

## Files changed

- `packages/app/.ai/qa/tests/club_core/TEST-N01-club-sidebar-group.spec.ts`
- `.ai/runs/2026-12-17-issue-1690-integration-shards-6-7.md`

## Commands and results

- `yarn test:integration:vereino --filter TEST-N01` — `2 passed (2.0m)`.

## Open problems / next steps

- Shard 6 may hit the 50-minute cap again until #1713 lands; a rerun of that shard is the remedy, not a change in this PR.
