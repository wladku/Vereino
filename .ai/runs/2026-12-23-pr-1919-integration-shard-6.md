# Run: PR #1919 — integration shard 6/12 red (TEST-FI01)

- **Trigger:** cezar `vereino-pr` task, run `13b517e5`: the required check `integration (shard 6/12)` of PR #1919 (issue #1899) failed.
- **Branch:** `feat/issue-1899-admin-reads-invitation-email`, worked on a detached HEAD at its `origin` tip and pushed with `git push origin HEAD:<branch>`.

## Steps

1. Read the shard log (run 51219850149, job 158213828527): one failure, `TEST-FI01-bulk-invitation.spec.ts:15` (and its retry), at `expect(text).not.toContain('@')` on the `GET /api/people/invitations/bulk` answer.
2. Cause: the PR adds `email` (the invitation e-mail preview) to that answer, and `email.from` is the instance's sender `From` header (`"<club> via Vereino" <address>`), which the dialog shows by design (issue #1899: "sender name, subject and body"). The old blanket `@` guard predates the preview; its intent is that no guardian e-mail reaches the preview.
3. Merged `origin/main` (no conflicts).
4. Narrowed the guard, not weakened it: every family address is still checked against the whole answer; the `@` check now covers the whole answer except `email`, and `email` except its `from`. The same guard in `TEST-FI08-coordinator-bulk-invitation.spec.ts` (another shard, still pending) got the same change. `BulkPreview` in `_fixtures/bulk-invitations.ts` gained the optional `email` key.

## Decisions

- Keep `email.from` in the response: the issue asks for the sender to be shown, and the club's sender address is no personal data of a family.

## Results

- `yarn typecheck`: exit 0.
- `yarn test:integration:vereino --filter TEST-FI01`: 2 passed (1.6m) — the people test and the same-id activities test.
- `yarn test:integration:vereino --filter TEST-FI08`: 1 passed (1.5m).

## Open problems / next steps

- None beyond the remaining CI shards.
