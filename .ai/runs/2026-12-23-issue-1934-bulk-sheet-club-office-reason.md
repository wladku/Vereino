# Run: issue #1934 — the coordinator's bulk sheet names the club office's families as the reason

- **Trigger:** cezar run `186dcff2-4fa9-447c-b324-0f6b9a53de04` (workflow `vereino-issue`, label `cezar`), skill `om-auto-fix-issue`.
- **Issue:** #1934 (follow-up of PR #1921 / #1902 and #1922 / #1900). Branch `feat/issue-1934-bulk-sheet-club-office-reason`.
- **Goal:** when every family of the selection is left to the club office (IL-D03), the sheet says so instead of "the reason is not known".

## Steps

1. Duplicate guard: no other run of #1934. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Found that the held count (`heldForAdministrator`, `club-invitations-bulk-held`) comes from PR #1921, still open; `main` had
   neither. Released the claim with a comment, then waited for #1921 to merge.
3. Prepared the change on a local branch on top of #1921's head (not pushed), to move onto `main` after the merge:
   - `people/lib/invitation-empty-reasons.ts`: new reason `held_by_office`; `bulkEmptyReason` takes the held count as an
     optional third argument (default 0) and returns it when nobody can be invited, every other count is 0 and the held
     count is above 0 — checked before `no_participants`, since held guardians imply participants.
   - `people/components/club/CoordinatorBulkInvite.tsx`: passes the held count; texts for the new reason.
   - en/pl keys `people.invitations.bulk.phone.emptyReason.heldByOffice` and `heldByOfficeNext`.
   - Unit cases (held only; held beside other counts; held 0 stays unknown).
   - TEST-FI08: a group "Trampkarze" in the coordinator's section with one child whose only guardian is Anna (a coach):
     the coordinator's preview counts `heldForAdministrator: 1` and nothing else, and the sheet on the phone (pl, en,
     375 px) shows `data-reason="held_by_office"` with both texts and never the unknown text.

## Decisions

- PR #1921 stayed open (no change from 11:14Z to 13:00Z), so after the gate passed on its head the fix went up as a PR
  stacked on `feat/issue-1902-coordinator-sees-waiting-families` (its diff shows only this fix), to merge after #1921;
  GitHub retargets it to `main` once #1921 merges and its branch is deleted. The issue was claimed again for this.

- Only the case the issue names (every other count 0) gets the new reason; a held family beside joined or invited ones
  keeps the existing reasons, to keep the change minimal (wording only, no data or access change).

## Commands and results

- `npx jest src/modules/people/lib/__tests__/invitation-empty-reasons.test.ts` — 12 passed.
- `yarn typecheck` — clean (after `yarn generate`).
- `yarn test:integration:vereino --filter TEST-FI08` — 1 passed (3.1 min).
- `yarn verify` — first run failed at `format:check` (`TEST-FI08…spec.ts`, `invitation-empty-reasons.ts` not
  formatted); after `yarn format`, `yarn verify --from format:check` — all 21 steps passed (the steps before it passed in
  the first run).
- `yarn guard` — no blocking findings.

## Open problems / next steps

- Merge only after #1921. Once it is on `main`, the PR's base moves to `main`; merge `main` into the branch if GitHub
  shows a conflict (squash of #1921), and rerun TEST-FI08.

## Main merge after #1921 (2026-12-23, om-auto-fix-pr)

- Trigger: #1921 was squash-merged into `main` and the PR was retargeted to `main`; GitHub showed a conflict.
- Merged `origin/main` (cbb486147) into the branch on a detached head of the PR branch; no rebase or force-push.
- Conflicts: `CoordinatorBulkInvite.tsx` (header comment, `bulkEmptyReason` call) and `TEST-FI08…spec.ts` (header
  comment, the "Trampkarze" setup and the phone check). Each hunk was main's squashed #1921 text against this PR's
  additions on top of it; resolved as main plus this PR's `held_by_office` changes. `git diff origin/main` afterwards
  shows exactly the PR's own eight files.
- `yarn test:integration:vereino --filter TEST-FI08` — 1 passed (1.7 min).
- `yarn verify` — all 28 steps passed.
- PR body: the stacked note now says the PR targets `main` after #1921's squash merge.
