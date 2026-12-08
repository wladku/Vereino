# Run: diagnose the CI and merge-train stall of 2026-12-08

- **Trigger**: owner request from the decision session of 2026-12-08, about 14:00 CET (cezar task, quick-task workflow).
- **Branch**: `fix/ci-merge-train-drop-pull-request-target`
- **Issue/spec**: none. This is an ops fix. PR #1330 (priority-high) is affected, not changed.

## Goal

At 12:51 UTC the owner saw 26 queued `CI` runs, `ubuntu-latest` jobs of #1330 queued since 12:13 UTC, apparently "only 3 jobs" running, and repeated `startup_failure` runs of `Merge train`. Find the causes and fix what the repository owns.

## Steps and evidence (all read-only until the fix)

1. `gh variable list`: only `MERGE_TRAIN_BATCH_SIZE=4` and `MERGE_TRAIN_BATCH_MAX_AGE_MINUTES=240`. `CI_SELF_HOSTED` is unset. `gh api repos/wladku/Vereino/actions/runners` returns no runners. So the self-hosted expression in `ci.yml` resolves to `ubuntu-latest`, and every job of #1330's run 48057381879 has the label `ubuntu-latest` and no runner label that nobody serves.
2. Counted the jobs of every `queued` and `in_progress` run (13:1x UTC): **20 `in_progress`, 182 `queued`**. 20 is the GitHub Free concurrency limit (`docs/ops/ci-runners.md`). The running jobs were integration shards and `browser-smoke` of 7 PR runs created 11:20–11:41 UTC. Each of those runs was listed as `queued` because some of its jobs were still waiting. "Only 3 jobs" came from looking at the one run whose status was `in_progress`.
3. The 9 queued `main` runs (04:52–10:08 UTC) are pushes from batch merges: three commits about 5 s apart, each running a full CI that is never cancelled (#967). Most of them had finished every job except the final `integration` aggregator, which was queued for a free slot (for example 47989807756: aggregator queued since 10:20 UTC). The merge train's own one-job run 48057576081 had also waited for a slot since 12:14 UTC.
4. `Merge train` `startup_failure`: every `pull_request_target` run has failed since 2026-12-02 23:02 UTC (last success 22:32 UTC, no workflow change in between). The `workflow_run`, `push`, `schedule` and `workflow_dispatch` runs succeed. The API and `gh run view` give no reason. The public run page's annotation says: "GitHub restricts `pull_request_target` on public repositories by default. To allow the event trigger, configure an Actions policy." These runs never got a runner, so they did not add to the queue, but they left several failed runs per label change.
5. `gh issue view 1049`: closed 2026-12-06, so the hold on the self-hosted switch (`docs/ops/ci-runners.md` "Capacity") is lifted.

## Decisions

- Removed the `pull_request_target` trigger from `.github/workflows/merge-train.yml` instead of asking for an Actions policy. The engineering standards (S14.2) and `CODE_REVIEW.md` forbid that event. SDLC.md documents the train's triggers as CI completion, push to `main` and every 15 minutes, and since 2026-12-02 label changes have only ever taken effect through those triggers. `scripts/merge-train.mjs` does not read the event name.
- No change to the CI concurrency or the `runs-on` expressions. The queue is a capacity problem: the hosted limit of 20 jobs against about 20 jobs per CI run. Fixing it means the owner turning on the self-hosted runners. Cancelling superseded `main` runs would reverse the owner decision #967.

## Files changed

- `.github/workflows/merge-train.yml`: dropped `pull_request_target` and added a comment explaining why.
- `.ai/lessons/ci-queue-diagnosis-counts-jobs-not-runs.md`: new lesson.
- `.ai/runs/2026-12-08-ci-merge-train-stall.md`: this log.

## Commands and results

- `yarn ci-runners:check`, `yarn verify`: see the PR body.

## Open problems / owner steps

- Turn on the self-hosted runners on cezar-ws (`docs/ops/ci-runners.md`): run `sudo scripts/ci-runner-setup.sh install` from a checkout of `main`, put the owner's runner-administration token into `/etc/vereino-ci/github-token` (root only), run `sudo scripts/ci-runner-setup.sh start`, then `sudo scripts/ci-runner-setup.sh status`, and confirm that the runners appear under Settings → Actions → Runners. Only then set the repository variable `CI_SELF_HOSTED=true`.
- Optional: lower `MERGE_TRAIN_BATCH_SIZE` or reconsider #967 (a full CI for every `main` commit of a batch) while only the hosted runners serve CI.
