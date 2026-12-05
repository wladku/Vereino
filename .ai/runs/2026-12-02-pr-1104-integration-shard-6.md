# Run: PR #1104 integration (shard 6/9) failure (#1055)

- **Trigger:** cezar run `3da0cbfb-9912-4ef4-9306-6424f9b3c40c` (`vereino-pr`): required check `integration (shard 6/9)` failed on PR #1104.
- **Issue / PR / branch:** #1055, #1104, `fix/issue-1055-second-factor-daily-cap` (worked on a detached HEAD at its origin tip, pushed with `git push origin HEAD:fix/issue-1055-second-factor-daily-cap`).

## Steps

1. Duplicate guard: no other queued/running run for 1104/1055.
2. CI log (run 46885340367, job 143495826950): only TEST-O14 failed (also on retry). `club_core delete-club --dry-run` exited 1 with `refused, nothing was written: delete-club / tables_not_covered`. The `Unknown file extension ".tsx"` registry line is in `main`'s green log too, so it is not the cause.
3. `main` (f8aa814f, already in the branch) passed TEST-O14, but in another shard. A comparison of the two shards' test lists showed that the new TEST-2F05 had shifted the split: TEST-F07 now ran before TEST-O14 in shard 6, which runs on one worker and one database.
4. TEST-F07's token-link probe (`_fixtures/token-link-probe/probe.mjs`) creates `qa_probe_single_links` and `qa_probe_until_expiry_links` (both with `tenant_id`) and never dropped them. The club deletion's catalogue check refuses any `tenant_id` table that no module lists.
5. Fix: the probe drops both tables in a `finally` before it prints its result. A failure to drop is reported as the probe's `failure`, which the test asserts is null.

## Decisions

- Drop the test tables. Listing test-only tables in a `club-tables.ts` list would put test code into production lists.
- `main` was already contained in the branch, so there was nothing to merge.

## Files

- `packages/app/.ai/qa/tests/_fixtures/token-link-probe/probe.mjs`
- `.ai/lessons/test-probe-tables-are-dropped-before-the-probe-exits.md` (new)
- this log

## Commands and results

- `yarn test:integration:vereino --filter TEST-F07`: `1 passed (1.3m)`
- `yarn test:integration:vereino --filter TEST-O14`: `1 passed (1.6m)`
- `yarn lessons:check`: valid. `yarn format:check`: 0 unformatted.

## Open problems / next steps

- CI shard 6 should now pass. The ordering effect can only be fully proven by the CI shard, because a local run takes one test id.
