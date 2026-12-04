# Run: merge main into PR #1146 again (issue #1139)

- **Trigger:** cezar run `34bc5fbf`, workflow `vereino-pr` (om-auto-fix-pr): PR #1146 conflicted with `main` after #1112 (open events) merged.
- **Branch:** `feat/issue-1139-link-second-club-invitation`, worked on a detached HEAD at its origin tip, pushed with `git push origin HEAD:<branch>`; no force-push, no history rewrite.

## Steps and decisions

1. Duplicate guard: no other queued/running run for 1146/1139. Claimed the PR (`in-progress`, assignee, 🤖 comment).
2. Merged `origin/main` (`e1a0aa7d`). Conflicts in four files, all numbering collisions with #1112:
   - `docs/compliance/ropa.md`: main took A20 (open events) — account links moved to **A21**, its retention reference to R29.
   - `docs/compliance/retention.md`: main took R27/R28 — account links moved to **R29** (`ropa A21`).
   - `docs/compliance/legal-verification.md`: kept both Q-OE11 and Q-GA02; Q-GA02 now points to ropa A21.
   - `ISSUE-629-retire-club-schedules.spec.ts`: both branches added sweep schedules — `SWEEP_SCHEDULES = 31` (open events 2 + account links 1).
   - Run log `2026-12-03-issue-1139-guardian-account-phase-1.md` updated to the new numbers.
3. No Ask First item touched (no new migration, dependency or contract in this merge).

## Results

- `yarn verify`: all 25 steps passed.
- `yarn test:integration:vereino --filter ISSUE-629-retire-club-schedules`: 1 passed (2.1 min).
- `yarn guard`: no blocking findings (warning: `AGENTS.md` changed — the branch's own Q-GA01 exception entry, unchanged by this merge).

## Open / next

- CI on the pushed head; PR stays `needs-qa` for the QA gate; the merge train merges.
