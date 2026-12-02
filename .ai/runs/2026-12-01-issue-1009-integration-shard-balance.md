# Run: issue #1009 — integration shard 4 runs at its 45 min timeout (2026-12-01)

- **Goal / trigger:** cezar task (workflow `vereino-issue`, `om-auto-fix-issue`), queued by the `cezar` label on #1009 (opened by the owner). Every integration shard must finish under about 35 min on a normal CI run, and the `ci.yml` comment must record the new shard count and the reason.
- **Spec / issue / branch:** no spec (CI tooling fix, `direct` route); #1009; `fix/issue-1009-integration-shard-4-timeout`.

## Steps

1. Duplicate guard: no other queued or running run for #1009. Claimed the issue (assignee, `in-progress`, `🤖` comment naming this run).
2. Measured the green merge-train run 46668344275: shard jobs took 21–44 min. The JSON reports (`playwright-report-shard-*`) give 206 min of tests in 395 spec files, with 16.3 min of tests in shard 7 and 35.0 min in shard 4. Job time minus test time is 5–9 min per shard (checkout, install, Testcontainers, `yarn initialize`, production build).
3. Read Playwright 1.64's `filterForShard`: it cuts the sorted test groups (one per file, `workers: 1`) into runs of equal *test count*. The slow `foundation` specs (ISSUE-628 at 4.8 min, ISSUE-525, ISSUE-629) and the `club_core` export/limits specs sit next to each other, so one shard gets them all. Simulating that count-based split from the reports: 8 shards → max 37.0 min of tests, 9 → 31.9, 10 → 33.1, 12 → 27.9. More shards alone does not meet the acceptance. The only built-in weighting is the internal `PWTEST_SHARD_WEIGHTS` variable, which still cuts by count, so it does not help either.
4. Added `packages/app/scripts/vereino-shard-plan.mjs`: a longest-first plan (each file to the shard with the least time so far, ties by path, so every shard job computes the same plan) over `packages/app/.ai/qa/shard-durations.json`; an unknown spec counts as the mean file. CLI `update <results.json>...` rewrites the table from one CI run's reports, `show <n>` prints a plan. The Playwright config reads `VEREINO_SHARD=i/n` and sets `testMatch` to that shard's files (excluding the `testIgnore` roots, which discovery also lists: 202 platform specs in `node_modules`). `vereino-ephemeral.mjs --shard i/n` now sets `VEREINO_SHARD` instead of passing `--shard` to Playwright; its CLI is unchanged.
5. Planned with the table: 8 shards → 25.8 min of tests each, 9 shards → 22.9 min each. With 5–9 min of setup, 8 shards would land at 31–35 min, on the edge of the acceptance, so CI goes to 9 shards (about 28–32 min per job) for room as the suite grows. Updated the shard check name in `docs/ops/ci-runners.md` and `docs/ops/github-settings.md` (`integration (shard N/9)`; not a required check).
6. Updated lesson `sharded-integration-suite-keeps-one-required-check` (recurrence and rule: balance first, then add a shard).

## Decisions

- **Balance by measured time, not test count.** It meets the acceptance with one more shard; count-based shards would need 12+ jobs and still leave one shard 28 min.
- **Committed timing table, refreshed by hand.** No CI job rewrites it: a PR would otherwise need the timings of its own run. New specs weigh as the mean file until the next refresh; the `ci.yml` comment and the lesson name the refresh command.
- **Nine shards, not eight.** Eight balanced shards are at the limit of the "~35 min" target; the self-hosted pool has 6 slots, so the ninth shard costs one more queued job per CI run (about 7 min of setup), which is the price of the margin.

## Files changed

- `.github/workflows/ci.yml` — nine shards, comment with the reason.
- `packages/app/scripts/vereino-shard-plan.mjs`, `packages/app/scripts/__tests__/vereino-shard-plan.test.mjs` — new planner and its tests.
- `packages/app/.ai/qa/shard-durations.json` — per-file times of run 46668344275.
- `packages/app/.ai/qa/tests/playwright.config.ts` — `testMatch` from the plan when `VEREINO_SHARD` is set.
- `packages/app/scripts/vereino-ephemeral.mjs`, its test — `--shard` sets `VEREINO_SHARD`.
- `docs/ops/ci-runners.md`, `docs/ops/github-settings.md` — shard check name.
- `.ai/lessons/sharded-integration-suite-keeps-one-required-check.md`.

## Commands and results

- `yarn test:scripts`: 884 tests passed; `vereino-shard-plan.mjs` and `vereino-ephemeral.mjs` at 100 % lines, branches and functions.
- `npx playwright test --config .ai/qa/tests/playwright.config.ts --list` without and with `VEREINO_SHARD=1/9` … `9/9`: 395 files in total, every file in exactly one shard (41–45 files per shard).
