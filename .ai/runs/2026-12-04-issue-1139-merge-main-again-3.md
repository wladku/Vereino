# Run: merge main into PR #1146 a fourth time and fix the owner's QA findings (issue #1139)

- **Trigger:** cezar run `b5218b06`, workflow `vereino-pr` (om-auto-fix-pr): PR #1146 conflicted with `main` after #1126 (volunteer duties) and #1123 phase 2 merged.
- **Branch:** `feat/issue-1139-link-second-club-invitation`, worked on a detached HEAD at its origin tip, pushed with `git push origin HEAD:<branch>`; no force-push, no history rewrite.

## Steps and decisions

1. Duplicate guard: no other queued/running run for 1146/1139. Claimed the PR (`in-progress`, assignee, 🤖 comment). Head is in this repository (not a fork).
2. Merged `origin/main` (`ef3e46ec`) — commit `d88d1e8b`. Conflicts:
   - `docs/compliance/ropa.md`: main's duties took A21 → account links is now **A22**.
   - `docs/compliance/retention.md`: main's duties took R29 → account links is now **R30** (`ropa A22`).
   - `docs/compliance/legal-verification.md` (auto-merged): Q-GA02 now points to ropa A22.
   - `ISSUE-629-retire-club-schedules.spec.ts`: both sides added one sweep schedule (`duties:daily`, `account_links:cleanup`); git kept 33, the right count is **34**.
   - Auto-merged `roles.ts`, `roles.test.mjs`, `modules.ts`, `vereino-modules.json`: unions, checked by hand.
   Pushed the merge alone after `yarn verify` (25/25) and ISSUE-629 (1 passed).
3. The owner's QA decision on the PR (2026-12-04 00:22, OWNER) lists findings to fix in this PR before merge; none had a commit yet, so this run fixed them:
   - 1: `handoffs/peek` additionally answers `hostClubName`, `otherClubName`, `signedIn` (additive response fields); the confirmation page shows the club of its address in the top bar and names both clubs in its title and body.
   - 2: signed out, the confirmation says "Sign in to {A} to link your account with {B}" and the button reads "Sign in and link" (the click still goes through the platform's 401 → sign-in → back path).
   - 3: hint under the club address field.
   - 4: the shared-password sentence names the club the person comes from.
   - 7: a Back button on every failure state of `/club/link/[code]` (history back, else `/club`).
   - 10: `qa-instruction` block written into the PR body; the body's compliance numbers updated to A22/R30.
   Findings 6 and 8 stay in #1152, 5 and 9 as the owner decided. Spec API row for `peek` updated; changelog file `2026-12-04-issue-1139-qa-findings.md`.
4. TEST-GA01 extended: top bar = host club, heading names both clubs, no sign-in prompt when signed in, the continue panel names A, anonymous peek answers `signedIn: false`, the signed-out page names both clubs, a spent code shows the Back button, the address hint text in en and pl.
5. No Ask First item: no migration, dependency, new module or breaking contract (peek gains fields only).

## Results

- `yarn verify` (merge alone): all 25 steps passed. After the QA fixes: all 25 steps passed.
- `yarn test:integration:vereino --filter ISSUE-629-retire-club-schedules`: 1 passed (2.2 min).
- `--filter TEST-GA01`: 1 passed (1.7 min); `--filter TEST-GA02`: 1 passed (1.6 min); `--filter TEST-GA05`: 1 passed (1.6 min).
- `yarn guard`: no blocking findings (warning: `AGENTS.md` changed — the branch's own Q-GA01 exception entry).

## Open / next

- CI on the pushed head; `needs-qa` stays for the QA gate (the owner re-checks finding 1); the merge train merges.
