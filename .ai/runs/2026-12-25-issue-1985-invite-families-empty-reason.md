# Run: issue #1985 — Invite families names why nobody can be invited

- **Trigger:** cezar run `90b9f545-2c18-4cf7-b411-28f21c0cf19c`, `om-auto-fix-issue` on label `cezar` (issue by the owner).
- **Issue:** #1985 — `/backend/people/invitations` said "every family is already invited or has joined" whenever
  `counts.toInvite === 0`, also when the guardians only lacked an e-mail.
- **Branch:** `fix/issue-1985-invite-families-no-email`.

## Steps

1. Duplicate guard (no other run of #1985), claim (assignee, `in-progress`, `🤖` comment).
2. Root cause: `BulkInvitationsPage.tsx` showed one fixed text (`people.invitations.bulk.empty`) for every empty plan.
3. Fix: `people/lib/invitation-empty-reasons.ts` gains `panelEmptyReason(counts)` (reuses `bulkEmptyReason` with the
   plan's guardian total as the families count; the administrator is the club office, so nothing is held) and
   `firstDataTab(counts)`. The page shows the reason's own text (`people.invitations.bulk.emptyReason.*`, en + pl), sets
   `data-reason` on `people-bulk-empty`, and for missing data a **Show "No e-mail"** button that opens the first tab
   listing those guardians; "invited or joined" remains only for that reason.
4. Tests: unit tests for both helpers; new integration test `ISSUE-1985` (one group with a no-e-mail guardian, one with
   an invited guardian, both locales); `TEST-FI04` now asserts the reason `needs_office` after its send (its fixture
   keeps no-e-mail, no-birth-date and shared-e-mail guardians).

## Decisions

- Panel texts are separate from the phone sheet's (`phone.emptyReason.*`): those tell a coordinator to ask the club
  office, while here the reader is the club office.
- `held_by_office` cannot occur on the panel; it maps to the neutral `unknown` text to keep the map total.

## Commands and results

- `jest invitation-empty-reasons.test.ts` — 18 passed.
- `yarn generate`, `yarn typecheck` — green.
- `yarn test:integration:vereino --filter ISSUE-1985` — 1 passed (3.4 min).
- `yarn test:integration:vereino --filter TEST-FI04` and `yarn verify` — see the PR body.

## Open problems / next steps

None known.
