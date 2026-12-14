# Run: PR #1578 — integration shards 1/9 and 2/9 failed again

- **Goal and trigger:** cezar `vereino-pr` run (om-auto-fix-pr, task `e70c7f20`) for PR #1578 (issue #1568): required
  checks `integration (shard 1/9)` and `integration (shard 2/9)` failed in CI run 49187042722, the run started by
  the previous fix run (`.ai/runs/2026-12-14-pr-1578-integration-shards.md`).
- **Branch:** `feat/issue-1568-overlay-cli-migrations-isolation`. Worked on a detached HEAD at its origin tip and
  pushed with `git push origin HEAD:<branch>`. No history rewrite.

## Steps

1. Duplicate guard: no earlier queued or running run for #1578. Claimed the PR (assignee, `in-progress`, comment).
2. Read both job logs (`gh api .../actions/jobs/<id>/logs`, since the run was still in progress):
   - shard 1 (`cezar-ws-4`): `E27-S01` failed with `POST /api/activities/attendance-policies` → `null` status. Then
     `connect ECONNREFUSED 127.0.0.1:5881` (the app) for every later test;
   - shard 2 (`cezar-ws-2`): `E03-S04` failed after 35.8 s. Then `ECONNREFUSED` for every later test;
   - both logs show `terminating connection due to unexpected postmaster exit` at 2026-12-14T01:43:09.62Z, then
     `Queue worker (...) exited unexpectedly with exit code 1`.
3. Checked other runs: the Renovate PR `renovate/ai-sdk-google-4.x-lockfile` lost its shard 1 on `cezar-ws-3` at the
   same second (`(HTTP code 404) no such container`, 01:43:20Z). The PR's `enterprise-overlay` job runs on a
   GitHub-hosted runner (started 01:51:48Z, after the crash) and touches no self-hosted container.
4. `git merge origin/main`: already up to date.
5. Ran the first failing test of each shard locally on the branch tip.

## Decisions

- No code change: the PostgreSQL containers of several self-hosted jobs died at the same second, across two PRs. This is
  the same runner-machine fault as in run 49177035058 (23:58:40Z). This log commit starts a fresh CI run.
- Recorded the recurring pattern as lesson `self-hosted-shards-losing-containers-at-one-second-are-infra`.

## Results

- `yarn test:integration:vereino --filter E27-S01`: 1 passed (2.0m).
- `yarn test:integration:vereino --filter E03-S04 --no-build`: 1 passed (1.9m).
- `yarn lessons:check`: valid. `yarn guard`: no blocking findings (warning: `.github/workflows/ci.yml` changed, from the PR itself).

## Open problems / next steps

- The self-hosted machine lost containers twice in two hours (23:58:40Z and 01:43:09Z). The cause (Docker daemon,
  OOM killer, a cleanup job) is not readable from this account. The owner should look at the host's Docker events and
  journal for those times.
- The merge train re-validates and merges; this run never merges.
