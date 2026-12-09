# Run: PR #1335 — integration shards 5/9, 7/9 and image-smoke failed on the self-hosted runners

- **Trigger:** cezar `vereino-pr` run `ee89b549` (om-auto-fix-pr 1335): CI run 48201478321 (head `3a8c12f42`) failed `integration (shard 5/9)`, `integration (shard 7/9)` and `image-smoke`.
- **Issue / PR / branch:** #1334 / #1335 / `fix/ci-merge-train-drop-pull-request-target` (detached HEAD, pushed with `git push origin HEAD:<branch>`).

## Steps

1. Duplicate guard: no other queued or running run for 1335.
2. Read the failed jobs of CI run 48201478321:
   - `integration (shard 5/9)` and `integration (shard 7/9)` never ran a test: `(HTTP code 500) server error - failed to set up container networking: ... RootlessKit PortManager.AddPort(): listen tcp4 0.0.0.0:33070: bind: address already in use` (shard 7/9: port 33078). The same runner port collision as shard 2/9 in the previous run.
   - `image-smoke`: `EACCES: permission denied, open '/smoke-capture/email-capture.jsonl'`, then `FAIL no-store — sign-in as the smoke account failed (POST /api/auth/login 503)`. Fails the same way on `main` (CI run 48157016680).
3. Both are tracked in #1351 (self-hosted runner flakes; claimed by run `b2bdc7a9`). `CI_SELF_HOSTED` was switched off on 2026-12-09 04:30 UTC, so the next run uses `ubuntu-latest`.
4. `origin/main` (`8a97f78cc`) was already merged into the branch (`9c079512b`); a fresh CI run (48231549509) was queued on that head.
5. Review of the diff: the trigger removal is complete (`git grep pull_request_target` finds only historical security reports, the standards and `CODE_REVIEW.md`); no findings.
6. Committed this log before the queued run started, so the push does not discard a finished result.

## Decisions

- No code change: none of the failures touches the PR's diff (workflow trigger, run logs, a lesson).
- No local integration test: the PR changes no app code or test.
- Did not fix the image-smoke capture-directory permission here: it is runner work outside this PR, and #1351 owns it.

## Open problems / next steps

- Wait for CI on `ubuntu-latest`; the merge train takes the PR once its required checks are green.
