# Run: ship the invitation-link share-reach fix of #1048 as a public PR

- **Trigger:** cezar quick-task `cc57c573`, owner decision of 2026-12-05 on #1048 (ship the prepared fix through a normal public PR).
- **Issue:** #1048 (labels `bug`, `security`, `priority-high`, `risk-medium`).
- **Spec:** `.ai/specs/implemented/2026-11-26-vereino-invitation-link-and-qr.md` (IL-D03).
- **Branch:** `fix/invitation-link-share-reach` (pushed from a detached HEAD, as the task asked).

## Steps

1. Duplicate guard: no other queued or running run for #1048.
2. Fetched the prepared branch (head `c19d683c`, two commits: the fix and the IL-D03 spec row) onto a detached HEAD.
3. Merged `origin/main` in (no rebase). One conflict in `people/services/invitation-links.ts` imports: kept `main`'s
   `endPasswordSetupLinks` (#1054) and the fix's `RoleAssignment`. The spec row followed the spec's move to `implemented/`.
4. Added the spec changelog file `2026-12-05-issue-1048-share-reach.md` (the fix edited IL-D03 without one).
5. Ran `yarn verify`, `yarn guard` and `yarn test:integration:vereino --filter TEST-IL03` (results below).

## Change

`shareActingRole` lets a coach or coordinator take a guardian's invitation link only when every active ward of the
guardian is in their coached groups or coordinated sections and the guardian holds no current or future staff role
(`hasStaffRole`); otherwise 404, as for an unknown id. The pending-families list applies the same rule. The club
administrator is unchanged.

## Results

See the PR body for the commands and their results.

## Open problems / next steps

- After the merge the owner closes the advisory's fork PR and publishes the advisory (not part of this run).
