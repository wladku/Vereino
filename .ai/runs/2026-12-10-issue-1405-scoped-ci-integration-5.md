# Run: PR #1407 conflicts with `main` after #1411

- **Goal and trigger:** cezar run `a2a3363e` (`om-auto-fix-pr 1407`): the merge train reported that PR #1407 conflicts with `main` after #1411 (issue #1408) merged. Merge `main` in without rewriting history and push.
- **Issue / PR / branch:** #1405, PR #1407, `ci/issue-1405-scoped-integration-tests` (worked on a detached HEAD, pushed with `HEAD:` refspec).

## Steps

1. Duplicate guard: no other queued or running run for #1407. Claimed the PR (assignee, `in-progress`, comment).
2. `git merge origin/main` (1f987234a): conflicts in `.github/workflows/ci.yml` and `SDLC.md`.
3. Resolved the conflicts (below), committed the merge signed off.
4. Checks on the merged head (below), pushed.

## Decisions

- **Two mechanisms for the same rule.** #1411 shipped option 3 of the owner decision of 2026-12-10 as its own step `heavy` (`scripts/ci-heavy-jobs.mjs`, a hand-kept `HEAVY_JOBS` path list). One minute after filing #1408, the owner asked for option 3 inside this PR, with each job's paths "from the code" (comment on #1407, 2026-12-10 10:16). That is `heavyJobPaths` in `scripts/ci-scope.mjs`, which also runs the heavy jobs for `ci-full` and a single-PR train. Running both would mean two `if:` conditions per job that can disagree. The resolution keeps this PR's side in `ci.yml` and `SDLC.md` and notes that it replaces #1408's list.
- **`scripts/ci-heavy-jobs.mjs` stays in the tree.** The first resolution deleted it and its test. `yarn guard` blocked that (`test-deleted`), so both files were restored unchanged from `main`. CI no longer calls them. Their removal waits for the owner (follow-up noted on the PR). Nothing in the guard was worked around.

## Files changed (beyond the merge of `main`)

- `.github/workflows/ci.yml`: this PR's side of the conflict, comment names the replaced script.
- `SDLC.md`: this PR's paragraphs, with a note that CI no longer calls `scripts/ci-heavy-jobs.mjs`.

## Commands and results

- `yarn test:scripts` → 1055/1055 pass, 100 % lines, branches and functions.
- `yarn guard` → no blocking findings (warning: `ci.yml` changed). The earlier attempt that deleted the test was blocked: `test-deleted`.
- `yarn format:check`, `ci-runners:check`, `spec-changelogs:check`, `lessons:check`, `dockerfiles:check` → ok.
- `node scripts/ci-scope.mjs origin/main HEAD` (pull_request, batch size 4) → full suite (shared path `.github/workflows/ci.yml`), 9 shards, all four heavy jobs.
- No integration test was added or edited (CI tooling only), so none ran locally.

## Open problems and next steps

- The owner decides whether to delete `scripts/ci-heavy-jobs.mjs` and its test (the guard needs `guard-approved` for the deleted test).
- The required checks run on the pushed head. The merge train batches the PR again once they pass.
