# Run: PR #1703 — integration shard 6 timed out

- **Trigger:** cezar `vereino-pr` run: the required check `integration (shard 6/9)` of PR #1703 concluded FAILURE (CI run 50016884435).
- **Issue / PR / branch:** #1686 / #1703 / `feat/issue-1686-seed-pilot-away-match-lifts` (worked on a detached HEAD, pushed with `git push origin HEAD:<branch>`).
- **Skill:** `om-auto-fix-pr` (CI stabilization only; the PR had no reviews or comments to act on).

## Steps

1. Duplicate guard: no other queued or running run for 1703 / #1686.
2. Read the shard 6 log: `87 passed (50.0m)`, `1 did not run`, `Timed out waiting 3000s for the test suite to run`. Every test passed; Playwright's global 50 min cap (`PW_GLOBAL_TIMEOUT_MINUTES`) stopped the shard.
3. Cause: the PR branch carried the old `packages/app/.ai/qa/shard-durations.json`. Planned with `planShards` on the PR head, about 190 spec files were unknown to the table (each weighted as the mean), so the duration-balanced plan no longer matched real times; on `origin/main` (table refreshed in e04e9ab2f) only 4 files are unknown. Main's own shard 6 passed in the same hour (about 49 min including set-up). Not caused by the PR's code: its new spec TEST-PL08 runs in shard 8 on the PR head.
4. Merged `origin/main` into the PR head (no conflicts; the only files both sides touched, `BACKWARD_COMPATIBILITY.md` and `foundation/index.ts`, change different lines).
5. Checks after the merge (below), then pushed.

## Decisions

- No test, timeout or shard count changed: the fix is the up-to-date base, which carries the refreshed plan (never green by weakening a check).

## Commands and results

- `yarn generate` → exit 0; `yarn typecheck` → exit 0.
- `npx jest src/modules/club_core/lib src/modules/foundation/lib/__tests__/pilot-seed.test.ts` → `Test Suites: 43 passed`, `Tests: 518 passed`.
- `yarn test:integration:vereino --filter TEST-PL08` → `1 passed (2.3m)`, exit 0.

## Files changed

- Merge of `main` only, plus this run log.

## Open problems / next steps

- CI on the pushed merge must confirm all nine shards; the PR still waits for review (label `review`).
