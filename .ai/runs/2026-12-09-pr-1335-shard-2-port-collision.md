# Run: PR #1335 — integration (shard 2/9) failed on a runner port collision

- **Trigger:** cezar `vereino-pr` run (om-auto-fix-pr 1335): required check `integration (shard 2/9)` concluded FAILURE.
- **Issue / PR / branch:** #1334 / #1335 / `fix/ci-merge-train-drop-pull-request-target` (detached HEAD, pushed with `git push origin HEAD:<branch>`).

## Steps

1. Duplicate guard: no other queued or running run for 1335 or 1334.
2. Read the failed jobs of CI run 48172495156 (head `d204c5dbf`):
   - `integration (shard 2/9)` never ran a test. Starting the Vault container failed: `(HTTP code 500) server error - failed to set up container networking: driver failed programming external connectivity on endpoint ...: error while calling RootlessKit PortManager.AddPort(): listen tcp4 0.0.0.0:32938: bind: address already in use`. A random host port picked by Testcontainers was taken on the shared self-hosted runner: infrastructure flake.
   - `image-smoke` failed with `EACCES: permission denied, open '/smoke-capture/email-capture.jsonl'` and then `sign-in as the smoke account failed (POST /api/auth/login 503)`. The same failure is on `main` (CI run 48156985537), so it is not caused by this PR (a workflow trigger, run logs and a lesson).
3. `git merge origin/main`: already up to date (`1db860acd`).
4. Diff already reviewed in the previous run (`2026-12-08-pr-1335-merge-main.md`): no findings; no new commits from others since.
5. Pushed this log; the new head cancels the doomed run (`cancel-in-progress` on PR refs) and starts a fresh CI run.

## Decisions

- No code change: neither failure touches the PR's diff. Not rerunning only the failed jobs, because the run was still in progress (rerun is refused until it completes) and the new commit replaces it.
- No integration test run locally: the PR changes no app code or test.

## Open problems / next steps

- `image-smoke` on the self-hosted runner fails on `main` too (the capture directory is not writable by the container's user under rootless Docker). Outside this PR; reported on the PR for the owner.
