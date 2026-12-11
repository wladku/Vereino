# Run: issue #1366 — TEST-GA04 B-session idle timeout, TEST-GA05 remaining route methods

- **Trigger:** cezar `vereino-issue` run (om-auto-fix-issue 1366, label `cezar`).
- **Issue / branch:** #1366 (epic #1077) / `test/issue-1366-test-ga04-ga05-routes`.
- **Spec:** `.ai/specs/implemented/2026-12-02-vereino-guardian-account-across-clubs.md` (TEST-GA04, TEST-GA05; REQ-GA06, REQ-GA07).

## Steps

1. Duplicate guard: only this run (`3ae20599`) for 1366. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. TEST-GA04: after G's full sign-in at club B (treasurer there), `POST /api/foundation/session/activity` with B's token answers `staff: true` and `idleTimeoutSeconds > 0`. The check comes before A's role grant, which ends B's sessions.
3. TEST-GA05: for each A role (administrator, coordinator, coach, treasurer) the test now also calls:
   - `POST link-requests` with B's invitation on A's address: 404;
   - `POST merges` with B's address: 201 (a code of the caller's own account, page on B's address) or 403;
   - `POST merges/requests` with G's switch code to B and with the caller's own merge code (host B): 403/404;
   - `POST merges/confirm`: 403/404 (no request in A);
   - `DELETE memberships/{G's B row id}` and `GET` of the same path: 403/404/405.
   No answer carries a B marker; the merge answer may carry only B's slug, the address the caller typed.
   With the 8 earlier calls this covers all 13 route methods of `inventory/account_links.json`.
4. `at` in `_fixtures/account-links.ts` accepts `DELETE`.
5. Spec changelog file `2026-12-09-issue-1366-ga04-ga05-coverage.md`.

## Decisions

- `memberships/[id]` has only `DELETE`. The issue names `GET` as well, so the test also calls `GET` and expects no 2xx and no marker.
- The status lists accept 403, because whether each staff role holds `account_links.use` is outside this test's claim. The test is about isolation: nothing of B in any answer, and nothing that works.
- No code change: no leak found.

## Commands and results

- `yarn test:integration:vereino --filter TEST-GA05`: 1 passed (2.1m).
- `yarn test:integration:vereino --filter TEST-GA04`: 1 passed (2.4m).
- `yarn verify`: all 27 steps passed. `yarn guard`: no blocking findings.

## Open problems / next steps

- None.
