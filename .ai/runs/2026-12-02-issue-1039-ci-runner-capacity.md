# Run log — #1039 MT-AC-01: measure the CI queue, size the cezar-ws runners

- **Goal and trigger:** Cezar run `0ecc09c9` (workflow `vereino-issue`, `om-auto-fix-issue`) for #1039, labelled `cezar`. The owner decided on 2026-12-02, in two comments on #1039:
  1. Measure queue time against run time per job over the last 20 PR runs. This step is read-only.
  2. If queueing dominates, propose the self-hosted runner count for cezar-ws in a PR to the runner setup docs and scripts, with the CPU and RAM headroom. No paid hosted minutes.
  3. Keep `CI_SELF_HOSTED` unset and register no runner slot until #1049 is closed. The PR may be prepared, but it applies only after #1049.
- **Spec / issue / branch:** `.ai/specs/2026-11-18-merge-throughput.md` (MT-AC-01), issue #1039, branch `docs/issue-1039-ci-runner-capacity`.

## Steps

1. Ran the duplicate guard (`/api/v1/runs`): no other run for #1039. Claimed the issue: assignee, `in-progress`, and a 🤖 comment.
2. Read-only state checks:
   - `gh variable list` shows only `MERGE_TRAIN_BATCH_SIZE`, so `CI_SELF_HOSTED` is unset.
   - `actions/runners` returns `total_count` 0.
   - `id vereino-ci` reports no such user.
   - Conclusion: the #834 runners were never installed or switched on, and every job below ran on `ubuntu-latest`. #1039's premise that the p50 was measured "after self-hosted runners" is therefore not true: the #834 lever has not been applied yet.
3. Measurement. Source: `GET actions/workflows/ci.yml/runs?event=pull_request&status=success&per_page=20`, then `runs/<id>/jobs?filter=latest` for each run.
   - Queue time is `started_at − created_at` per job; run time is `completed_at − started_at`. Skipped jobs are left out.
   - Run wall time is the last job's `completed_at` minus the run's `created_at`. `updated_at` is not used, because it moves after the run ends.
   - The script was ad hoc, in a private temporary directory, and is not committed.
4. Per-slot cost. Ran one shard on cezar-ws: `/usr/bin/time -v yarn test:integration:vereino --shard 1/9`, with a 5 s sampler of the summed RSS of the process tree and `docker stats` for the test container.
5. Host headroom: `sar -q` and `sar -r` from `/var/log/sysstat` for 2026-11-25 to 2026-12-02, and `systemctl --user show cezar.service -p MemoryMax`.
6. Wrote the proposal:
   - `scripts/ci-runner-setup.sh` defaults: `SLOTS` 6 → 12, `CPU_QUOTA` 1200% → 1600%, `MEMORY_HIGH` 20G → 56G and `MEMORY_MAX` 24G → 64G.
   - `docs/ops/ci-runners.md` → "Capacity" with the evidence below.
   - The MT-AC-01 line of the spec, and a spec changelog file.

## Results

### Run wall time (20 latest successful PR runs, 2026-12-01 16:32Z to 2026-12-02 10:15Z)

p50 **100.5 min** (11.1 to 144.8). The 4 docs-only runs (7 jobs, no shards) took 11 to 16 min. The two full runs that started with no queue took 34.2 min (46823036467) and 39.4 min (46744576314). Every other full run overlapped 1 to 5 other PR runs.

| Run | Jobs | Wall (min) | Longest shard wait (min) | Total wait (min) | Total run (min) |
|---|---|---|---|---|---|
| 46859236208 | 20 | 130.1 | 80.7 | 739 | 331 |
| 46853018032 | 20 | 134.4 | 96.4 | 933 | 319 |
| 46851760306 | 20 | 100.1 | 51.9 | 329 | 338 |
| 46851743548 | 20 | 94.6 | 38.5 | 227 | 321 |
| 46839711945 | 7 | 11.8 | — | 0 | 12 |
| 46823036467 | 20 | 34.2 | 0.1 | 1 | 312 |
| 46788516406 | 20 | 100.9 | 57.9 | 468 | 290 |
| 46787923518 | 20 | 105.2 | 60.4 | 407 | 317 |
| 46777716582 | 20 | 71.9 | 30.8 | 368 | 305 |
| 46774345791 | 19 | 53.1 | 10.0 | 73 | 335 |
| 46768374074 | 7 | 15.7 | — | 29 | 13 |
| 46758193498 | 19 | 109.0 | 35.9 | 438 | 330 |
| 46756370143 | 19 | 107.8 | 35.1 | 313 | 335 |
| 46744576314 | 19 | 39.4 | 1.2 | 2 | 311 |
| 46729946921 | 7 | 12.7 | — | 19 | 9 |
| 46728065334 | 7 | 11.1 | — | 6 | 9 |
| 46713622836 | 19 | 102.4 | 64.5 | 761 | 335 |
| 46703723351 | 19 | 128.3 | 66.0 | 484 | 339 |
| 46702710973 | 19 | 144.8 | 91.4 | 1037 | 332 |
| 46692385002 | 19 | 124.8 | 62.7 | 424 | 336 |

### Per job: wait for a runner against run time (minutes)

| Job | n | Wait p50 | Wait p90 | Wait max | Run p50 | Run p90 | Run max |
|---|---|---|---|---|---|---|---|
| integration shard | 136 | 30.4 | 70.3 | 96.4 | 30.8 | 38.0 | 45.0 |
| vps-smoke | 16 | 7.5 | 40.2 | 54.9 | 14.3 | 15.8 | 43.0 |
| image-smoke | 16 | 12.5 | 42.3 | 89.0 | 11.6 | 12.5 | 12.8 |
| gate | 20 | 2.3 | 14.9 | 22.4 | 10.7 | 11.8 | 12.9 |
| enterprise-overlay | 16 | 14.3 | 49.8 | 61.2 | 10.2 | 11.9 | 13.4 |
| perf | 16 | 17.1 | 44.7 | 63.4 | 5.2 | 6.5 | 6.8 |
| browser-smoke | 20 | 10.0 | 36.6 | 88.1 | 5.0 | 5.6 | 5.8 |
| changes, ops-lint, dependency-review, pr-title, integration | 100 | 4.1–5.0 | 13.0–25.1 | 21.8–40.4 | 0.1 | 0.2 | 0.4 |

All 340 jobs waited **7,057 min** in total and ran for **5,228 min**: queueing dominates. The median wait was 11.3 min and p90 was 57.9 min. At peak, 38 of these jobs were queued at once.

A full PR run has 19–20 jobs, against GitHub Free's limit of 20 concurrent hosted jobs, so one full run alone fills the hosted pool. The ninth shard of #1010 added one job per run.

### One shard on cezar-ws (2026-12-02, runners off, other Cezar runs active)

`yarn test:integration:vereino --shard 1/9` passed all 47 tests in 12.9 min of Playwright time and **14.7 min** of wall time, including the build. The same shard takes 30.8 min at the median on a hosted runner.

- **CPU:** 1,216 s of user time and 118 s of system time, so **1.5 cores** on average.
- **Memory:** the RSS of the process tree peaked at **8.0 GiB** during `next build` and stayed at **4–5 GiB** during the tests. `/usr/bin/time` showed a largest single process of 5.3 GiB. The PostgreSQL container used about 0.2 GiB.

### Host headroom (sysstat, 2026-11-25 to 2026-12-02)

| Day | Mean load (1 min) | Highest 10-min load | Lowest available memory |
|---|---|---|---|
| 11-25 | 1.0 | 8.1 | 98.8 GiB |
| 11-26 | 1.8 | 9.5 | 95.7 GiB |
| 11-27 | 1.3 | 13.3 | 86.9 GiB |
| 11-28 | 0.7 | 20.9 | 83.7 GiB |
| 11-29 | 2.2 | 17.6 | 83.1 GiB |
| 11-30 | 7.9 | 22.1 | 81.2 GiB |
| 12-01 | 1.1 | 21.0 | 96.6 GiB |
| 12-02 | 1.3 | 12.7 | 89.4 GiB |

The server has 32 cores and 121 GiB. Peak memory use was about 40 GiB, so at least 81 GiB stayed available. `cezar.service` (user unit) has `MemoryMax` 96 GiB.

## Decisions

- **12 slots, not 6.** A full run has 13 heavy jobs: `gate`, 9 shards, `browser-smoke`, `image-smoke` and `perf`.
  - With 6 slots, every full run waits for a second round of shards, about 15 min more. A lone run would take about 30 min, before any overlap with another PR.
  - With 12 slots, the 9 shards and 3 short jobs start together, and a lone run should take about 15–20 min. A second run started at the same moment waits about one shard length.
  - 13 slots would remove the last short wait, but would add about 5 GiB more for about 5 min less.
  - These times are estimates; the re-measurement on 10 PR runs decides MT-AC-01.
- **Caps: 1600% CPU, `MemoryHigh` 56G, `MemoryMax` 64G.**
  - *CPU.* 12 slots at about 1.5 cores need about 18 cores. The 16-core cap leaves the Cezar builds and the sandboxes 16 cores, and only the rare load peaks of about 22 contend.
  - *Memory.* 12 slots at about 5 GiB need about 60 GiB. The 12 builds at a run's start can exceed `MemoryHigh`, which throttles rather than kills. The observed peak of 40 GiB plus 64 GiB is 104 GiB of 121.
  - *Overcommit.* The Cezar limit (96 GiB) plus 64 GiB exceeds the server's memory. This is stated in the runbook, with the #834 values as the option that does not overcommit. The owner said not to touch Cezar's settings, so the CI side carries the adjustment.
- **The setup script's defaults change, not only the docs.** The runners were never installed, so the first `install` after #1049 builds the proposed size with no extra flags. Nothing changes on the server until the owner runs it.
- **No paid hosted minutes; no workflow change.** The hosted-only jobs (`vps-smoke`, `enterprise-overlay`, the short checks) drop to 7 per run under the 20-job limit once the heavy jobs move to cezar-ws.
- **The measurement script is not committed.** This is the third manual CI measurement (#834, #858, #1039), so a committed `scripts/ci-queue-report.mjs` with tests is worth a follow-up. It is suggested here, not done, to keep this PR to the decided scope.

## Files changed

- `scripts/ci-runner-setup.sh`: defaults `SLOTS=12`, `CPU_QUOTA=1600%`, `MEMORY_HIGH=56G` and `MEMORY_MAX=64G`.
- `docs/ops/ci-runners.md`: "Capacity" (sizing, evidence, the #1049 gate, overcommit, the check after the switch), 12 runners in the owner's step 3, and "Open choices".
- `.ai/specs/2026-11-18-merge-throughput.md`: the MT-AC-01 line (still open, next lever recorded).
- `.ai/specs/changelog/2026-11-18-merge-throughput/2026-12-02-issue-1039-runner-capacity.md`
- `.ai/lessons/ci-wall-time-check-runner-switch-and-queue-first.md`
- this run log

## Commands and results

- Local shard: `yarn test:integration:vereino --shard 1/9` → `47 passed (12.9m)`, exit 0.
- Gate: see the PR body.

## Open problems / next steps

- **Owner, after #1049 is closed:** run `sudo scripts/ci-runner-setup.sh install`, add the token, then `start`. Set `CI_SELF_HOSTED=true` and watch the slice memory and the Cezar build times for the first day.
- Then re-measure 10 PR runs with the method above and record MT-AC-01. If the p50 is still above 30 min, the next lever is building the production image once and sharing it across the shards. The shard spent 12.9 of its 14.7 min in Playwright, so setup and build took under 2 min on cezar-ws. The build sets each slot's 8 GiB peak, so sharing it saves memory more than time.
- MT-AC-01 stays open; #1039's "Done when" needs that re-measurement, so the issue stays open after this PR.
