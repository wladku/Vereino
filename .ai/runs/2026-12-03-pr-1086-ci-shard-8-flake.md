# Run: PR #1086 integration shard 8/9 failure (issue #1058)

- **Trigger:** cezar task `vereino-pr` (om-auto-fix-pr) for PR #1086: required check `integration (shard 8/9)` failed
  at 2026-12-03T07:45Z (run 47057498187, job 144090034255).
- **Branch:** `fix/issue-1058-verify-attestation-source-ref` (detached HEAD at its origin tip `376ba614`, pushed with
  `git push origin HEAD:fix/issue-1058-verify-attestation-source-ref`; no force-push, no history rewrite).

## Steps

1. Duplicate guard: no other queued or running run for PR 1086.
2. Read the job: it failed in _Install dependencies_, before any test ran (Playwright install and the test step were
   skipped). Both Yarn attempts died in the resolution step:
   `YN0001: Error: write ECANCELED Canceled because of SSL destruction`, then
   `Error: The onCancel handler was attached after the promise settled.` — a registry/network failure on the runner.
3. The PR changes no `package.json` or `yarn.lock` (only `deploy/vps/bin/vereino-deploy`, `scripts/vps-smoke.sh`,
   `docs/ops/vps.md`, the VPS spec and run logs), and the other eight shards ran the same install. Classified as an
   infrastructure flake; no code change.
4. The branch is 0 commits behind `main` (`git rev-list --left-right --count origin/main...HEAD` = `0 4`), so no merge
   of `main` was needed (and merging only to rerun CI is forbidden by AGENTS.md).
5. Pushed this run log, which starts a fresh CI run on the PR head.

## Open problems / next steps

- None. If shard 8 fails again in _Install dependencies_ with a network error, rerun the job; a failure in the test
  step needs a new look.
