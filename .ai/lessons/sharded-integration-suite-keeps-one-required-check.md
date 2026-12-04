---
title: "Shard the integration suite behind one aggregate job that keeps the required check name"
modules: ["platform"]
areas: ["testing"]
topics: ["ci", "integration-tests", "playwright", "sharding", "required-checks", "timeout"]
---

# Shard the integration suite behind one aggregate job that keeps the required check name

**Context**: By 2026-11-06 the single `integration` CI job ran 43–46 min against a 45 min limit, and green runs were cancelled with `The operation was canceled.` and no test failure (#193, #196). Raising the limit to 60 min (#177) only bought time. Setup (dependency install + Playwright browser) took about 1 min, so caching it would not help. The time went into the production build plus Playwright with `workers: 1`.

**Problem**: A matrix job reports one check per shard (`integration (shard 1/3)` …), but the `main` ruleset requires a check named `integration`. Renaming the job or matrixing it silently leaves the required check pending forever, so no PR can merge.

**Rule**: Run the suite as `yarn test:integration:vereino --shard <i>/<n>` in an `integration-shard` matrix (each shard has its own Testcontainers database and build) and keep a small job named `integration` with `needs: integration-shard`, `if: always()`, which fails unless `needs.integration-shard.result == 'success'`. When a shard nears its timeout, first check whether the shards are unbalanced (refresh the per-file times with `node packages/app/scripts/vereino-shard-plan.mjs update <every shard's results.json>` and compare with `… show <n>`); add a shard number to the matrix only when the balanced plan itself nears the limit, never raise `timeout-minutes`. Spec files must stay independent of each other, because a shard runs any subset of them.

**Recurrence (2026-11-28, #498 / PR #887)**: the Open Mercato 0.10.1 upgrade made every browser test about 40 % slower (shard 4: 25 min of tests on `main`, 35 min on the PR, the same 78 specs; API-only specs kept their time). The six shards then took 35–45 min, and a merge-train batch (run 46124853275) cancelled shard 4/6 at 45 min with 67 of 78 tests passed and nothing hung. It looked like a hang because the log ends with server log lines and `The operation was canceled.`; comparing the `✓ N` timestamps per spec against `main` showed a uniform slowdown. The fix went to eight shards. Before calling a cancelled shard a hang, compare its per-spec times with the same shard on `main`.

**Recurrence (2026-12-01, #1009)**: shard 4/8 hit the 45 min timeout three times in one day while shards 7 and 8 finished in 21–24 min. Playwright's `--shard i/n` cuts the alphabetically sorted spec files into runs of equal *test counts*, not equal time, so the slow neighbours (`foundation/ISSUE-628` at 4.8 min, `ISSUE-525`, `ISSUE-629`, the `club_core` export and limits specs) piled into one shard: 35 min of tests in shard 4 against 16 in shard 7. Simulating more count-based shards from the run's `results.json` still left a 33 min shard at ten and a 28 min one at twelve. Since then `--shard i/n` of `vereino-ephemeral.mjs` sets `VEREINO_SHARD`, and the Playwright config runs shard i of a longest-first plan over `packages/app/.ai/qa/shard-durations.json` (nine shards of about 23 min of tests each). A spec the table does not know counts as the mean file.

**Recurrence (2026-12-04, #1156)**: three days and about 30 new spec files after #1009, the plan still promised 22.9 min per shard, but the green `main` run 47260508252 measured 22.1–28.9 min of tests per shard (mean 24.8; jobs 27–35 min). Two merge-train batches that night passed 45 min with every test green. The table only weighs what it has measured: new specs count as the mean file, and older specs that grow slower are never re-weighed. Refreshing it from that run's nine `results.json` gave nine shards of 24.8 min (ten would give 22.3), so the count stayed at nine. Refresh the table from one complete green `main` run after each wave of feature PRs (and whenever the measured spread between shards passes about 5 min), not only when a shard times out.

**Applies to**: `.github/workflows/ci.yml`, `packages/app/scripts/vereino-ephemeral.mjs`, `packages/app/scripts/vereino-shard-plan.mjs`, `packages/app/.ai/qa/shard-durations.json`, the `main` ruleset's required checks, every new `.ai/qa` integration spec.
