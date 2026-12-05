# Run: PR #1167 — re-merge of main (2026-12-05)

- **Goal and trigger:** cezar `vereino-pr` run (om-auto-fix-pr) — PR #1167 (issue #1140) conflicted with `main` again after #1172 (club names in notifications, #1143) and #1173 merged.
- **Branch:** `feat/issue-1140-password-sync-social-sign-in`, worked on a detached HEAD at its origin tip `3f757c72`, pushed with `git push origin HEAD:feat/issue-1140-password-sync-social-sign-in`; no force-push, history kept.

## Steps

1. Duplicate guard: no other queued/running run for #1167/#1140.
2. `git merge --no-ff origin/main` (tip `b73bcca8`): two conflicts.
   - `packages/app/src/modules/account_links/di.ts`: kept both registrations — `SOCIAL_SIGN_IN_TOKEN` (this PR) and `CLUB_TITLE_TOKEN` (#1143) — and merged the doc comment.
   - `packages/app/src/modules/foundation/index.ts`: kept both export blocks (the `social-sign-in-mapping` re-export of this PR and main's club-title exports).
3. Checked that this PR adds no notification outside `createClubNotificationBatch` (main's #1143 rule): it creates none.

## Commands and results

- `yarn generate` — ok
- `yarn typecheck` — exit 0
- `yarn verify` — all 25 steps passed
- `yarn test:integration:vereino --filter TEST-GA06` — 1 passed (1.6m)
- `yarn test:integration:vereino --filter TEST-GA10` — 1 passed (1.5m) (main's test of the conflicting `di.ts` area)
- `yarn guard` — no blocking findings; one warning: `AGENTS.md` changed (the PR's DD-GA03 caller list, unchanged by this merge)

## Open problems / next steps

- PR stays `needs-qa` / `risk-high`: the merge train holds it until the owner tests it and sets `qa`. No review findings were addressed in this run (conflict-only re-merge).
