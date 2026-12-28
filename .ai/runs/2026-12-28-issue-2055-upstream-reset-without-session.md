# Run: issue #2055 — upstream draft, setting the password gives no session (P30)

- **Trigger:** cezar `vereino-issue` run `a8f61de4-0f80-4c34-bea2-64d1111c58de`, label event on #2055 (2026-12-28).
- **Issue:** #2055, from the gap analysis round 3 (P30). Owner decision 2026-12-27: write the draft only; filing is
  approved separately.
- **Branch:** `docs/issue-2055-draft-upstream-password-session-report`.

## Steps

1. Duplicate-run guard: only this run for #2055. Claimed the issue (assignee, `in-progress`, claim comment).
2. Checked upstream `main` at `0820c5b62e` (2026-12-28) through `gh api`: `auth/api/reset/confirm.ts:65` answers a
   `/login` redirect with no cookie; `authService.confirmPasswordReset` (`:270-297`) deletes all sessions; only
   `auth/api/login.ts` issues sessions; the platform invitation also links `/reset/<token>`
   (`auth/commands/users.ts:757`). Same behaviour in the installed 0.11.0 `dist`.
3. Duplicate search on open-mercato/open-mercato (issues and PRs, all states): five phrase searches with no match, a
   title search for "reset"; related #888, #5901, #12265, #12550, #14645, #11923, none a duplicate.
4. Wrote `.ai/upstream/2026-12-26-reset-password-without-session.md` (status `draft`, file name as the issue names
   it). Nothing posted upstream; no local auth change.

## Decisions

- Proposal is opt-in (default off) and reuses the login path so MFA and interceptors stay in front of a full session
  (#14645 shows the risk of a side path); a smaller hook alternative is offered.
- Not a security finding: a UX gap; the existing session revocation on reset is kept.

## Files changed

- `.ai/upstream/2026-12-26-reset-password-without-session.md` (new)
- `.ai/runs/2026-12-28-issue-2055-upstream-reset-without-session.md` (this log)

## Commands and results

- `yarn verify`: see the PR; docs-only change.

## Open problems / next steps

- The owner decides whether and when to file the draft upstream.
