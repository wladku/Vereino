# Run: no-referrer and no-store headers on the invitation link page (#1064)

- **Goal and trigger:** cezar `vereino-issue` run (`d9ee5e4c`), issue #1064 (bug, security, A05; filed by the owner from the security report of #1032): `/club/i/:token` carries the raw 7-day invitation token in its path but had neither `Referrer-Policy: no-referrer` nor `Cache-Control: no-store`, unlike `/club/d/:token*` and the `/p/...` token pages.
- **Branch:** `fix/issue-1064-invitation-link-no-referrer` from `main` (f8aa814f); PR #1094.

## Steps

1. Duplicate guard: no other queued or running run of #1064. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Added a `headers()` entry for `/club/i/:token*` in `packages/app/next.config.ts` with `Referrer-Policy: no-referrer` and `Cache-Control: no-store`, next to the declaration link entry.
3. TEST-IL04 (`people/TEST-IL04-invitation-link-invalid.spec.ts`): every opening of a link page (invalid states, the unknown token and the valid newest link) now asserts both headers, like the declaration-link assertion in ISSUE-192.
4. Gate, guard, PR.

## Decisions

- Extended TEST-IL04 instead of adding a new test id: it already opens the link page in every state, so the assertion costs no new club or browser context.
- `cache-control` is asserted with `toContain('no-store')`: Next.js may merge its own directives for a dynamic page; `no-store` is what matters.

## Files changed

`packages/app/next.config.ts`, `packages/app/.ai/qa/tests/people/TEST-IL04-invitation-link-invalid.spec.ts`, this run log.

## Commands and results

- `yarn test:integration:vereino --filter TEST-IL04` → `1 passed (1.4m)` with the new header assertions.
- `yarn verify` → `[verify] all 25 step(s) passed`.
- `yarn guard` → `No blocking findings.`

## Open problems / next steps

None. (A scripted edit of this log failed on an invalid `newline` argument and truncated the file in the first commit; rewritten in a follow-up commit.)
