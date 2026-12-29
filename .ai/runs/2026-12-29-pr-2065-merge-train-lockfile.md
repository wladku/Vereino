# Run: PR #2065 — merge train failed at `yarn install --immutable` (undici 7.30.5 bump)

- **Trigger:** cezar `vereino-pr` run `7d1801a5-0e7b-45fe-b3c3-152fdf1beef2`, 2026-12-29, `om-auto-fix-pr 2065`.
- **PR:** #2065 (Renovate, `chore(deps): update dependency undici to v7.30.5`), branch `renovate/undici-7.x`, labelled
  `merge-train-failed`. Worked on a detached HEAD at `origin/renovate/undici-7.x`, pushed with
  `git push origin HEAD:renovate/undici-7.x` (fast-forward, no history rewrite).

## Steps
1. Duplicate guard (`/api/v1/runs`): the only other run for 2065 (`ac7b86c7…`, 2026-12-28) is `done`.
2. PR is not from a fork. Claimed it: assignee, `in-progress`, `🤖` comment.
3. What failed: merge-train batches `52552539906` (#2065 alone) and `52548479191` (#2065 + #2066). In both, every job
   stopped at "Install dependencies": `yarn install --immutable` reported `YN0028` (lockfile would be modified). On top of
   current `main`, which gained an `undici@npm:^7.30.1` entry (non-major production update #2062), Yarn merges it with
   the PR's pinned `undici@npm:7.30.5` into one entry `"undici@npm:7.30.5, undici@npm:^7.30.1"`. The PR's lockfile,
   written before #2062, still had two separate entries. Not a flake and not the undici code itself.
4. `git merge origin/main` (clean, no conflicts), then `yarn install`: `yarn.lock` changed by exactly the diff CI printed
   (+1/−8 lines, the two undici 7 entries merged). Committed it.

## Decisions
- Fixed by refreshing the lockfile on the PR branch, as the train requires a new commit anyway. No dependency is added or
  changed beyond what the PR already bumps, so no Ask First item applies.
- No integration test run locally: the change adds or edits no test and no source file, and CI named no test (every job
  failed at install). The previous run already ran `ISSUE-1331` against the undici bump.

## Files changed
- `yarn.lock` (merged undici 7 entries), this run log; plus the merge of `main`.

## Commands and results
- `yarn install --immutable` after the commit: `Done with warnings` (exit 0; warnings are the existing peer notes).
- `yarn guard`: "No blocking findings."
- `yarn forbidden-packages:check`: passed.

## Open problems / next steps
- The new CI run on the pushed head must go green; then the merge train picks the PR up again (new head commit).
- Renovate will keep refusing to rebase this PR (edited by someone else); a future undici release needs a manual rebase
  request or a fresh Renovate PR.
