# Run log: #2008, a merge-train batch does not wait for runners behind PR runs

- **Trigger:** Cezar `vereino-issue` run `62d58c13-b2af-4385-a5b1-5d09e30e3c42`, issue labelled `cezar` (owner approval in the issue, 2026-12-25).
- **Branch:** `fix/issue-2008-merge-train-batch-runners`
- **Skill:** `om-auto-fix-issue`, with the repo-local override.

## Steps

1. Duplicate guard: no other queued or running run for #2008. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Measured the week 2026-12-18 to 12-25 through the GitHub REST API: 466 `CI` runs (261 PR, 122 `main`, 83 `merge-train/**`) and 9,111 jobs. The analysis and replay scripts lived in a private temporary directory and are not committed. The numbers are in `docs/ops/ci-runners.md` → "Merge-train batches stay on GitHub (#2008)".
3. Replay: every job goes back into its pool at its real `created_at`, with its real run time (server shards 0.73×), on 20 hosted and 8 server slots, with random and FIFO picks. A random pick reproduces the measured tail: 11.8 % of batches over 60 min in the replay, 11.4 % measured.
4. Result: moving only the batch shards makes batches wait longer (21.5 % over 60 min). Five server shards for PR and `main` runs bring batches back to about today. Six make batches better, but PR and `main` waits about double. Seven or more saturate the server. A PR `max-parallel` of 6 to 8 does not help the batch.
5. As the issue asks, stopped and posted the numbers with a recommendation (issue comment 8067749815, CEZ:ASK). The owner then said to continue autonomously, so the run built the recommended option.
6. Built:
   - `integration-shard` `runs-on`: `!startsWith(github.ref, 'refs/heads/merge-train/')`, so a batch never reaches `vereino-ci`. PR and `main` keep `CI_SELF_HOSTED_SHARDS`.
   - `checksState` returns `cancelled` when a required check was cancelled and none failed: no `merge-train-failed` label, so no picker repair run. A batch whose head has a cancelled check is rebuilt with no suspect (`judgeBatch` → `rebuild`/`cancelled`, `DROP_REASONS.cancelled`). A PR with a cancelled check does not join a batch (`BATCH_SKIP_REASONS.cancelled`).
   - Tests, the `ci.yml` notes, `docs/ops/ci-runners.md`, `SDLC.md`, and the lesson `ci-runner-pools-do-not-dispatch-in-queue-order`.

## Decisions

- Kept the existing variable `CI_SELF_HOSTED_SHARDS` for PR and `main` runs and did not hard-code 5. No new variable, and the owner keeps the knob. The PR asks the owner to set it to 5 (a repository setting this run does not change).
- A cancelled batch is rebuilt at once rather than waiting `MERGE_TRAIN_BATCH_MAX_AGE_MINUTES`. A cancelled run cannot turn green, so waiting would only block the train.
- Out of scope, suggested as a follow-up: `main` is 35 % of the hosted minutes. The train squash-merges each PR of a batch, so a batch of 4 starts 4 full `main` runs.

## Commands and results

- `node --test` on the merge-train-plan, merge-train-batch, merge-train-guard and check-ci-runners tests: 117 passed.
- `yarn verify`: see the PR.

## Files changed

`.github/workflows/ci.yml`, `scripts/check-ci-runners.mjs`, `scripts/merge-train-plan.mjs`, `scripts/merge-train-guard.mjs`, `scripts/merge-train.mjs`, the tests in `packages/app/scripts/__tests__/`, `docs/ops/ci-runners.md`, `SDLC.md`, `.ai/lessons/ci-runner-pools-do-not-dispatch-in-queue-order.md`, and this log.

## Next steps

- Owner: set `CI_SELF_HOSTED_SHARDS` to 5, then re-measure after a week.
