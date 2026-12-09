# Run: PR #1305 — red CI after the main merge (runner shutdowns)

- **Trigger:** cezar `vereino-pr` run (om-auto-fix-pr 1305): integration shards 1, 4, 5, 6, 8, 9 and `image-smoke` failed on head `68a709785`.
- **Issue / PR / branch:** #1302 / #1305 / `feat/issue-1302-billing-list-season-series-2` (detached HEAD, pushed with `git push origin HEAD:<branch>`).

## Steps

1. Duplicate guard: no other queued or running run for 1305. Not a fork head. Claimed the PR (`in-progress`, claim comment).
2. Read the failed job logs of run 48160027666:
   - shards 1, 4, 5, 6, 8, 9: `##[error]The runner has received a shutdown signal. This can happen when the runner service is stopped, or a manually started runner is canceled.` — the self-hosted runners stopped mid-job; no test had failed.
   - `image-smoke`: `RUN yarn workspaces focus @vereino/app --production` crashed in Yarn's fetch step with `Error: The \`onCancel\` handler was attached after the promise settled.` — a Yarn/network flake in the Docker build, not the PR's code.
   - Classification: infra for all seven. Shards 2, 3 and 7 were still queued.
3. `origin/main` (`1db860acd`) is already an ancestor of the PR head; nothing to merge.
4. Reviewed the code diff again. One low-severity finding, filed as #1350: the series link of the billing list goes to a page that needs `facilities.rentals.manage`, which a treasurer (`facilities.reports.view`) may not hold.
5. Pushed this log, which starts a fresh CI run (a new push cancels the stuck one; `ci-changes.mjs` classifies the whole PR diff, so the full suite runs).

## Commands and results

- `yarn test:integration:vereino --filter TEST-SR08`: `1 passed (2.0m)`.

## Open problems / next steps

- Watch the new CI run; a red shard with a real test failure needs a fix on this branch.
