# Run: PR #1247 CI fix (integration shard 2/9)

- **Goal / trigger:** cezar `vereino-pr` run; required check `integration (shard 2/9)` of PR #1247 (issue #1236) concluded FAILURE.
- **Branch:** `fix/issue-1236-push-device-cap` (worked on a detached HEAD at its origin tip `542720d7`, which already contains `main`).

## Steps

1. Read the job log (run 47714031439, job 146295847244): `ISSUE-1123-web-push-05 sends are paced per club` failed twice with
   `expect(stub.requests.length).toBe(15)`, received `10`.
2. Cause: the PR adds `MAX_DEVICES_PER_USER = 10` (#1236). The test subscribed 15 devices for the one guardian, so the
   subscribe command deleted the five oldest and only 10 pushes were sent. The product change is intended; the test
   predates it.
3. Fix: the test spreads its 15 devices over two recipients of the cancellation notice: 10 for the guardian, 5 for the
   session's coach (`notify-occurrence-cancelled` tells the coaches too; the admin cancels). The pacing assertions
   are unchanged: 15 sends of one club, at most 10 in any second.
4. Searched the other web push tests for more than 10 devices per user: none.

## Decisions

- Test fix, not product change: the cap is the issue's requirement, and pacing is per club, not per user, so two users
  test the same rule.

## Files changed

- `packages/app/.ai/qa/tests/web_push/ISSUE-1123-web-push-delivery.spec.ts`

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1123-web-push-05`: `--filter ISSUE-1123-web-push-05` found no tests (the filter matches file names); `--filter ISSUE-1123-web-push-delivery`: 4 passed (2.0m), test 05 passed in 8.1s

## Open problems / next steps

- None beyond CI re-running on the pushed commit.
