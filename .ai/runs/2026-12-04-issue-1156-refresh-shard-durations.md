# Run: refresh the integration shard duration plan (#1156)

- **Trigger:** cezar run `9027513f-a579-4590-bdd7-c2c7b8348b98`, `cezar` label on #1156 (owner-filed, 2026-12-04).
- **Skill:** `om-auto-fix-issue` (direct route: CI test-distribution data, no spec).
- **Branch:** `fix/issue-1156-refresh-integration-shard-duration-plan`.
- **Goal:** `packages/app/.ai/qa/shard-durations.json` reflects the current suite and `vereino-shard-plan.mjs show 9` plans no shard above about 30 min; otherwise raise the shard count.

## Steps

1. Duplicate guard: no other run of #1156 queued or running. Claimed #1156 (assignee, `in-progress`, claim comment).
2. Picked the source run: CI run 47260508252 on `main` (8f5cc66e, `feat(activities): SZSP event type…`, 2026-12-04 03:37Z). It was the latest green push run that ran the shards (the two later green runs were docs-only). All nine `playwright-report-shard-N` artifacts were present, and the shard jobs took 27–35 min.
3. Downloaded the nine artifacts into a private `mktemp -d` directory under `~/tmp`, then ran `update` on all nine `results.json`, then `show 9` and `show 10`.
4. Measured what that run actually spent per shard under the old plan, which had promised 22.9 min each: 22.5, 24.9, 27.7, 23.0, 23.0, 28.9, 22.1, 23.8 and 27.3 min of tests (Playwright wall time 22.7–29.9 min).
5. Added a recurrence note to the lesson `sharded-integration-suite-keeps-one-required-check`.

## Decisions

- **Nine shards stay.** The refreshed `show 9` plans 24.8 min for every shard, below the issue's threshold of about 30 min. `show 10` would plan 22.3 min. Job overhead (install, browser, production build) is about 5–6 min, so the shard jobs should take about 30–31 min.
- **`ci.yml` not edited.** The matrix stays at nine. The comment above `integration-shard` still says "about 23 min of tests per shard" (now 24.8). PR #1155 (timeout 90 min, still open) edits the lines right below that comment, so I left `ci.yml` alone to avoid a conflict between the two PRs. The timeout stays whatever #1155 sets.
- **Four newer specs are not in the table.** `payments/ISSUE-1147-club-stripe-keys`, `web_push/ISSUE-1123-web-push-{api,delivery,profile}` landed on `main` after run 47260508252. Until the next refresh they count as the mean file (about 31 s), as the planner is designed to do.

## Files changed

- `packages/app/.ai/qa/shard-durations.json`: 397 → 424 files, 223.3 min in total.
- `.ai/lessons/sharded-integration-suite-keeps-one-required-check.md`: recurrence 2026-12-04.
- This run log.

## Commands and results

```
$ node packages/app/scripts/vereino-shard-plan.mjs show 9      # before (old table)
shard 1/9 … 9/9: 22.9–23.0 min, 41–45 file(s)
$ node packages/app/scripts/vereino-shard-plan.mjs update <9 × results.json>
shard-plan: 424 file(s), 223.3 min in .ai/qa/shard-durations.json
$ node packages/app/scripts/vereino-shard-plan.mjs show 9
shard 1/9 … 9/9: 24.8 min each, 45–49 file(s)
$ node packages/app/scripts/vereino-shard-plan.mjs show 10
shard 1/10 … 10/10: 22.3–22.4 min, 40–43 file(s)
$ yarn lessons:check   → valid
$ yarn verify          → all 25 step(s) passed
$ yarn guard           → no blocking findings
```

No integration spec was added or changed, so no local integration run was needed. The PR's own CI run checks the plan (the acceptance criterion is every shard under 35 min).

## First CI run of the PR (47284593286)

All nine shards passed. Job times (start → end on a hosted runner): shard 1 35.8, shard 2 30.6, shard 3 35.1, shard 4 34.8, shard 5 35.5, shard 6 32.0, shard 7 30.1, shard 8 30.0, shard 9 29.0 min (mean 32.5, before the refresh 27–35). Shard 5 measured 29.6 min of tests against 25.1 planned, with every file about 20 % slower than in the table, so the spread comes from runner speed rather than the plan. The criterion "every shard under 35 min" missed narrowly on shards 1, 3 and 5. Ten shards (plan 22.3 min) would probably bring them under 35 min, but the issue says to raise the count only when the plan exceeds about 30 min, and one more shard costs runner capacity (`docs/ops/ci-runners.md`). Asked the owner which to choose. No answer came, and the run was told to continue alone, so it kept nine shards, as the issue's rule says (plan ≤ 30 min). Jobs of 29–36 min stay far below the 90 min timeout of #1155.

## Open problems

- The `ci.yml` comment says "about 23 min" and should say about 25. Update it after #1155 merges.

## Next steps

- If later `main` runs keep shard jobs above 35 min, raise the matrix to ten shards (`show 10`: 22.3 min). Update the comment above the job and the slot math in `docs/ops/ci-runners.md` in the same PR.
- Refresh the table again once the four untimed specs (payments, web_push) have run on `main`.
