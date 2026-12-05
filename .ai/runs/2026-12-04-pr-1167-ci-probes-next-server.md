# Run: PR #1167 — integration shards 1/9, 2/9, 7/9 red (issue #1140)

- **Trigger:** cezar `vereino-pr` run (om-auto-fix-pr), owner request: read the CI logs of PR #1167 and fix the cause.
- **Branch:** `feat/issue-1140-password-sync-social-sign-in` (worked on a detached HEAD, pushed with `HEAD:<branch>`).

## Findings

All 16 failures on the three shards (TEST-A13, TEST-S02, TEST-S04, ISSUE-628, J-003, ISSUE-488, TEST-028, TEST-R14,
TEST-G04, TEST-F08, TEST-N04 ×2, TEST-S03, TEST-S06, TEST-A02, TEST-C01) had the same error: the test's plain-Node probe
exited 1 with

```
Error [ERR_MODULE_NOT_FOUND]: Cannot find module '.../node_modules/next/server' imported from
.../@open-mercato/core/dist/modules/auth/lib/requestRedirect.js  Did you mean to import "next/server.js"?
... "msg":"Failed to load generated registry, continuing without its entries" (command-loaders.generated.ts)
```

Cause: the PR made `foundation/index.ts` re-export `SOCIAL_SIGN_IN_TOKEN` (and the `SocialSignInMapping` type) from
`foundation/services/identity.ts`, which imports `NextResponse` from `next/server` and the platform's
`requestRedirect`. The index is reached from command and subscriber files (for example the new
`account_links/commands/password.ts`), which the generated registries load in plain Node. Build and typecheck pass; only
plain-Node loaders fail. The same mistake as #736 (lesson `module-files-loaded-by-node-never-import-next-server`).

## Changes

- `foundation/services/social-sign-in-mapping.ts` (new, import-free): the token and the type.
- `foundation/services/identity.ts` imports them from there; `foundation/index.ts` re-exports from there.
- Lesson `module-files-loaded-by-node-never-import-next-server` updated with the repeat; promoted to an `AGENTS.md`
  Never rule (same mistake corrected twice).
- Merged `origin/main` (clean, no conflicts).

## Checks

- `yarn typecheck` — passed.
- `yarn lessons:check` — valid.
- `yarn test:integration:vereino --filter TEST-S06` — 1 passed (failed in CI before).
- `--filter TEST-GA06` (the PR's own test) — 1 passed; `--filter TEST-S02` — 1 passed (failed in CI before); `--filter TEST-N04` — 2 passed (failed in CI before).
- `yarn verify` — all 25 steps passed; `yarn guard` — no blocking findings (warning: AGENTS.md changed, intended).

## Open / next

- A static check (a `yarn verify` step like `di-commands:check`) that refuses a `next/server` value import reachable
  from a module's index, commands, subscribers or CLI would catch this before CI; suggested as a follow-up.
