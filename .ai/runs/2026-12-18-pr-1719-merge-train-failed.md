# Run: PR #1719 after merge-train-failed

- **Goal and trigger:** cezar `vereino-pr` run (om-auto-fix-pr) for PR #1719 (issue #1690), which carried `merge-train-failed`.
- **Branch:** `docs/issue-1690-exercise-library-decisions`, worked on a detached HEAD and pushed with `git push origin HEAD:docs/issue-1690-exercise-library-decisions`.

## Steps

1. Duplicate guard: no other queued or running run for #1719 or #1690.
2. The train's batch commit `05475433f` (#1719 alone over `main` `8e3b13ac6`) failed `integration (shard 10/10)`: `TEST-PR09` at line 503, the ward page's "consents have been saved" flash not visible (both attempts).
3. The PR's diff against `main` is docs only (spec, changelog row, run log); it cannot change that test.
4. Merged `origin/main` (`8e3b13ac6`) in, no conflicts, no rebase or force-push.
5. Ran `yarn test:integration:vereino --filter TEST-PR09` locally on the merge result: `1 passed (2.7m)`.
6. The failure is the open `main` defect #1727 (member-page reads in a lapsed club raise the "Access denied" flash and hide the save flash), fixed by PR #1728. No change here.

## Decisions

- No test or code change in this docs PR: the cause belongs to #1727 / PR #1728.
- The merge commit is the new commit the train needs to try the PR again.

## Files changed

- This run log only (plus the merge of `main`).

## Open problems / next steps

- If the train fails again on `TEST-PR09` before PR #1728 lands, wait for #1728.
