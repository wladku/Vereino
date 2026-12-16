# Run: PR #1666 — fix the failed required check `integration (shard 9/9)`

- **Trigger:** cezar `vereino-pr` run `2c53ebd2-d126-4499-8a8a-a59b560d6fa8` (`om-auto-fix-pr 1666`); the PR carried `merge-train-failed`.
- **Issue / PR / branch:** #1665 / #1666 / `fix/issue-1665-club-roles-cannot-see-notifications` (worked on a detached HEAD at its origin tip, pushed with `HEAD:<branch>`).

## Steps

1. Duplicate guard: no other queued or running run for 1666/1665. Claimed the PR (assignee, `in-progress`, claim comment).
2. Base merge: `origin/main` had no commits beyond the PR's base (`3b49769d8`); nothing to merge.
3. CI log of run 49738029097, job `integration (shard 9/9)`: 74 passed, 1 failed, both attempts the same:
   `E06-S20-member-case-share-announce.spec.ts:140` — `expect(headerBox?.height ?? 999).toBeLessThanOrEqual(92)`, `Received: 97`.
4. Root cause: the PR renders the notification bell (`communication.injection.club-notifications`, `min-h-11`) in the
   club bar of `MemberShell`. The bar's text sets it to 36 px; the 44 px bell made it 44 px, so the 375 px header
   (bar + the ward switcher row of 52 px + border) went from 89 to 97 px, above #1467's limit.
5. Fix: `-my-1` on the bell — the 44×44 px tap box stays, it overlaps the bar's own padding instead of growing it. The
   test's bound is unchanged (#1467 acceptance: header at most about 90 px).
6. Review of the whole PR diff (no independent review had run): role grant `notifications.view` on `vereino_member`
   recorded in `BACKWARD_COMPATIBILITY.md`; the platform routes answer only the caller's own notifications; every
   member frame renders the header spot; no blocking finding.
7. Lesson `in-app-notices-need-a-surface-their-recipients-see` extended with the header-height rule.

## Decisions

- Fix the layout rather than raise the test's 92 px bound: the bound is the owner-set acceptance of #1467, and the bar
  can hold a 44 px target without growing.

## Files changed

- `packages/app/src/modules/communication/widgets/injection/club-notifications/widget.client.tsx`
- `.ai/lessons/in-app-notices-need-a-surface-their-recipients-see.md`
- this run log

## Commands and results

- `yarn test:integration:vereino --filter E06-S20` — 1 passed (was failing in CI with 97 > 92).
- `yarn test:integration:vereino --filter ISSUE-1665` — 1 passed; `--filter E20-S07` — 1 passed.
- `yarn lessons:check` — valid; `yarn guard` — no blocking findings.

## Open problems / next steps

- The merge train picks the PR up again after the new commit's checks pass; `needs-qa` stays.
