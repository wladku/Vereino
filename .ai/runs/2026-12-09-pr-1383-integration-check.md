# Run: red required check `integration` on PR #1383 (#1374)

- **Trigger**: cezar run `7ef42048-851e-4cef-93de-d932f43c4aa3` (workflow `vereino-pr`, `om-auto-fix-pr`), PR #1383 for issue #1374: "required check integration failed".
- **Branch**: `fix/issue-1374-cli-registry-tsx` (worked on a detached HEAD at `origin/fix/issue-1374-cli-registry-tsx`, pushed with `git push origin HEAD:fix/issue-1374-cli-registry-tsx`).
- **Spec**: none (bug fix).

## Steps

1. Duplicate guard (`/api/v1/runs`): no other queued or running `vereino-pr` run for 1383. PR head is in this repository (`isCrossRepository: false`).
2. CI run 48398189541: only `integration (shard 4/9)` (job 148647216665) failed, after 1 min, in the step `npx playwright install --with-deps chromium`, before any test ran:
   ```
   Package fonts-freefont-ttf is not available, but is referred to by another package.
   E: Unable to locate package fonts-unifont
   E: Unable to locate package xfonts-cyrillic
   ...
   Failed to install browsers
   Error: Installation process exited with code: 100
   ```
   The job ran on the GitHub-hosted image `ubuntu-26.04` version `20261207.23.1`; its apt step printed no `Hit:`/`Get:` line, so the apt sources gave no packages. `integration (shard 5/9)` and `enterprise-overlay` passed the same step on the previous image `20261129.15.1`. Classification: **infra** (runner image / apt), not the PR's code; the PR touches no test and no workflow.
3. Merged `origin/main` (1 commit, docs only: D-057) into the PR head; no conflicts, no code changed, so no local integration rerun of a conflicting area was needed.

## Decisions

- No workflow change in this PR: the apt failure is outside #1374's scope and touches every PR's CI. If the new hosted image keeps failing, a separate `fix(ci)` issue should handle it.

## Files changed

- `.ai/runs/2026-12-09-pr-1383-integration-check.md` (this log); merge of `main`.

## Next steps

- Watch the new CI run; if `integration` shards on GitHub-hosted runners fail again at `playwright install --with-deps`, file a `fix(ci)` issue for the hosted-image apt sources.
