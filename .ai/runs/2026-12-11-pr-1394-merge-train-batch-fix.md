# Run: PR #1394 merge-train batch failure (issue #1384)

- **Goal and trigger:** cezar `vereino-pr` run (om-auto-fix-pr) for PR #1394, labelled `merge-train-failed` with `merge-train/verdict` = failure ("broke a batch on its own").
- **Issue / PR / branch:** #1384 / #1394 / `fix/issue-1384-password-reset-cross-club` (worked on a detached HEAD, pushed with `HEAD:<branch>`).

## Steps

1. Duplicate guard: no other queued or running run for #1394.
2. Read the batch runs 48670853424 (`batch #1394`) and 48663329407 (`batch #1394, #1399`): both failed only in
   integration shard 2/9, test `ISSUE-1376 create-club invites the administrator on the club's own address`:
   `Expected: "<APP_URL>/reset"`, `Received: "<APP_URL>/reset?tenant=<club tenant>"` (line 115).
3. Cause: a semantic conflict, not a bug. #1382 (ISSUE-1376) landed on `main` after this PR branched and asserts that the
   club address's `/reset` moves to the bare `APP_URL/reset`; this PR deliberately adds `?tenant=<club tenant>` to that
   redirect so the reset reaches the club's own account (the same change it already made to `TEST-M03`). The PR's own
   checks passed because its branch did not contain the new test.
4. Merged `origin/main` (no textual conflicts) and updated the ISSUE-1376 assertion to
   `${app.appUrl}/reset?tenant=${created.tenantId}`, with the reason in the comment.

## Decisions

- Update the older test, not the redirect: the `?tenant=` redirect is the fix of #1384 and is already asserted by
  `TEST-M03` and `ISSUE-1384` (AGENTS.md: a changed UI contract updates every older test that asserts it).

## Files changed

- `packages/app/.ai/qa/tests/club_core/ISSUE-1376-create-club-invitation-club-address.spec.ts`
- `.ai/runs/2026-12-11-pr-1394-merge-train-batch-fix.md`

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1376`: 1 passed (before the edit it failed in the batch as above).
- `yarn test:integration:vereino --filter TEST-M03`: 3 passed.
- `yarn test:integration:vereino --filter ISSUE-1384`: 3 passed.
- `yarn typecheck`: exit 0. `yarn guard`: no blocking findings.

## Open problems / next steps

- The PR still carries `needs-qa`; the merge train holds it until the owner sets `qa`.
