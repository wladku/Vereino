# Run: issue #2194 — integration shards run 48-50 min on `main` and time out on slower runners

- **Trigger:** cezar `vereino-issue` run (issue labelled `cezar`), skill `om-auto-fix-issue` with the repo-local override.
- **Issue / branch:** #2194 / `fix/issue-2194-integration-shards-timeout-slow-runners`.
- **Goal:** rebalance or add integration shards so that no shard passes in more than about 40 min on `main`; do not
  raise a timeout or weaken a test.

## Steps

1. Duplicate guard: no other queued or running run for 2194. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. The table `packages/app/.ai/qa/shard-durations.json` was last refreshed on #1868 (2026-12-22): 682 files, 350.5 min.
3. Job minutes per shard of the eight latest green `main` push runs (53164147488, 53140693699, 53122239642,
   53085099060, 53035433196, 53012539092, 52963781444, 52923027530): shards 1-5 (server, `CI_SELF_HOSTED_SHARDS=5`)
   31-39 min; shards 6-12 (GitHub-hosted) 27-55 min, several 48-55.
4. Downloaded their 96 `playwright-report-shard-*` artifacts (into a private `mktemp -d` under `$HOME/tmp`, deleted
   afterwards). The old table planned 33-34 min for each shard's files; the measured test time was 23-29 min on the
   server shards and up to 47 min on the hosted ones.
5. `node --max-old-space-size=12288 scripts/vereino-shard-plan.mjs update <the 96 results.json>` (the default heap ran
   out on 4.2 GB of reports).
6. With the new table: Playwright wall time of each shard divided by the planned time of its files — server 0.87 /
   0.94 / 1.03 (min / median / max), hosted 0.82 / 1.08 / 1.39; Playwright wall minus test time at most 3.4 min.
7. Raised `MAX_SHARDS` in `scripts/ci-scope.mjs` from 12 to 16; updated its test, the `ci.yml` comments,
   `docs/ops/ci-runners.md` and the lesson `shard-plan-drift-runs-a-shard-into-the-playwright-timeout`.

## Decisions

- Sixteen shards. `show n` after the refresh, worst shard: 12 → 32.2 min, 13 → 29.7, 14 → 27.6, 15 → 25.7,
  16 → 24.1. At the hosted maximum of 1.39 times: 14 shards give 38.4 min of Playwright time, too close to 40 with the
  suite growing about 3.5 min of tests a day; 16 give 33.5 min (about 40 min per job with install and build), which
  leaves about two weeks of growth before the 40 min mark.
- The hosted maximum, not the median, sets the count: a merge-train batch runs every shard on GitHub (#2008), and a
  batch-of-one timeout marks an innocent PR as culprit (lesson `shard-timeout-on-a-slow-runner-marks-a-batch-of-one-culprit`).
- Cost: with `CI_SELF_HOSTED_SHARDS=5` a `main` or PR full run puts 11 shards on GitHub instead of 7 (15 heavy jobs
  against 11), and a batch 16 instead of 12. Total job minutes grow only by the per-shard install and build (about
  6-8 min per shard, so about +30 job-minutes per full run on about 400). Raising `CI_SELF_HOSTED_SHARDS` gives GitHub
  room back; left to the owner (docs/ops/ci-runners.md, "Tuning").
- Not chosen: weighting shards by runner kind (server shards are faster) — a batch has no server shards, and the
  runner of a shard depends on the event, so the plan cannot know it.
- No timeout raised, no test touched. The `main` ruleset requires the aggregate `integration` check, not the
  per-shard names, so sixteen shards need no ruleset change (checked on #1868).

## Commands and results

- `vereino-shard-plan.mjs update …` → `shard-plan: 788 file(s), 385.6 min in .ai/qa/shard-durations.json`.
- `node --test scripts/__tests__/ci-scope.test.mjs scripts/__tests__/vereino-shard-plan.test.mjs` (from
  `packages/app`) → 53 passed, 0 failed.
- `yarn verify` → `[verify] all 28 step(s) passed`.
- No integration spec changed, so no local integration run; the change only moves files between shards.

## Files changed

- `packages/app/.ai/qa/shard-durations.json` (refreshed)
- `scripts/ci-scope.mjs`, `packages/app/scripts/__tests__/ci-scope.test.mjs` (`MAX_SHARDS` 16)
- `.github/workflows/ci.yml` (comments), `docs/ops/ci-runners.md` (shard counts, GitHub job load)
- `.ai/lessons/shard-plan-drift-runs-a-shard-into-the-playwright-timeout.md` (recurrence, rule of thumb)
- this run log

## Open problems / next steps

- The PR's own CI runs a scoped suite (or none) unless it carries `ci-full`; the first `main` push after the merge
  shows the real per-shard times on sixteen shards.
- The table drifts about 3.5 min of tests a day; refresh it about weekly (automation of that refresh is still an owner
  decision, suggested on #1868).
