# Run: PR #1578 — integration shards 1/9 and 2/9 failed

- **Goal and trigger:** cezar `vereino-pr` run (om-auto-fix-pr) for PR #1578 (issue #1568): required checks
  `integration (shard 1/9)` and `integration (shard 2/9)` failed in CI run 49177035058.
- **Branch:** `feat/issue-1568-overlay-cli-migrations-isolation`, worked on a detached HEAD at its origin tip and pushed
  with `git push origin HEAD:<branch>`; no history rewrite.

## Steps

1. Duplicate guard: no other queued or running run for #1578/#1568. Claimed the PR (assignee, `in-progress`, comment).
2. Read both job logs. Both shards ran on self-hosted runners of the same machine (`cezar-ws-1`, `cezar-ws-4`) and
   both lost their app server and their Testcontainers PostgreSQL at the same second (2026-12-13T23:58:40Z), after
   about 30 passing tests each:
   - shard 1: `TEST-VD10` timed out waiting for `club-today-duties-tile`, then every later test failed with
     `connect ECONNREFUSED 127.0.0.1:5299` (the app);
   - shard 2: `ISSUE-488` failed in `yarn mercato entities seed-encryption` with `connect ECONNREFUSED 127.0.0.1:33193`
     (the database), then `ECONNREFUSED` on the app for every later test;
   - both logs end with `(HTTP code 404) no such container`.
   The other shards (GitHub-hosted runners) were green or still running. The PR touches neither the failing tests nor
   any Docker or process handling, so this is an infrastructure fault of the runner machine.
3. `git merge origin/main`: clean, no conflicts.
4. Local checks on the merge result: `yarn generate`, `yarn typecheck`, and the first failing test of each shard.

## Decisions

- No code change: the failures were not caused by the PR. Merging `main` and pushing starts a fresh CI run.

## Results

- `yarn generate`: pass. `yarn typecheck`: pass.
- `yarn test:integration:vereino --filter TEST-VD10`: 1 passed (2.9m).
- `yarn test:integration:vereino --filter ISSUE-488 --no-build`: 1 passed (2.5m).

## Open problems / next steps

- The machine-level cause of the container loss on the self-hosted runners at 23:58:40Z is not visible from this
  account (no Docker events or journal entries readable here).
- The merge train re-validates and merges; this run never merges.
