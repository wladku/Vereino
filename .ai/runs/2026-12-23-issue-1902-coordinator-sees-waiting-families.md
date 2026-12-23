# Run: the coordinator sees how many families wait for the administrator (#1902)

- **Trigger:** cezar run `ff4f9f7a` (`/om-auto-fix-issue 1902`), the issue labelled `cezar` by the owner.
- **Source:** finding M6 of the synthetic E53/E54 walkthrough (PR #1887); epic #1756 (E53).
- **Spec:** `.ai/specs/2026-12-19-vereino-family-invitations-after-import.md` (status line unchanged); changelog file
  `2026-12-23-issue-1902-held-for-administrator.md`.
- **Branch:** `feat/issue-1902-coordinator-sees-waiting-families`.
- **Approval:** the issue's owner decision of 2026-12-22. No migration, route, module, dependency or reach change.

## Goal

One line on the coordinator's bulk invitation sheet with a number only — how many families of the selection IL-D03
leaves to the club office — backed by one additive count in the bulk preview answer.

## Steps

1. Duplicate guard: only this run for #1902. Dependency PR #1865 merged (2026-12-22). Claimed the issue.
2. Pure `heldForAdministratorCount` in `people/lib/bulk-invitations.ts` (+ unit tests, 100 % kept): the held-back
   guardians without an account, each once.
3. `people/services/bulk-invitations.ts`: `bulkInvitationPlanWithHeld` collects the guardians `shareActingRole`
   refused (the same IL-D03 call as before, unchanged) and returns `{ plan, heldForAdministrator }`;
   `bulkInvitationPlanFor` (the send command) still returns the plan only.
4. `GET /api/people/invitations/bulk` answers the additive `heldForAdministrator` (OpenAPI updated).
5. `CoordinatorBulkInvite.tsx`: a line under the counts (`club-invitations-bulk-held`), hidden at zero; en/pl keys
   `people.invitations.bulk.phone.heldForAdministrator` ("label: number" form, so no plural forms are needed).
6. Tests: TEST-FI08 asserts 2 for the coordinator's section and own sections, 0 for another section (isolation) and 0
   for the administrator, IL-D03 exclusions unchanged; a browser check at 375 px in pl and en shows the line without
   the held-back names. TEST-FI06 asserts the line is hidden at zero.

## Decisions

- Count only held-back guardians **without an account**: a held-back guardian who already joined or was invited
  waits for nobody.
- Count guardians, as the sheet's "Invite families (n)" already does.
- The count is computed inside the same plan read, so it covers exactly the selection's rows in the caller's reach
  (no other section or club can be counted) and costs no extra query.

## Commands and results

- `yarn verify`: first run failed at `format:check` (the new unit test unformatted); after `yarn format`,
  `yarn verify --from format:check` — all 21 remaining steps passed (generate…lint passed in the first run).
- `yarn test:integration:vereino --filter TEST-FI08`: 1 passed (1.8 m).
- `yarn test:integration:vereino --filter TEST-FI06`: 2 passed (2.3 m).

## Files changed

`people/lib/bulk-invitations.ts` (+ test), `people/services/bulk-invitations.ts`,
`people/api/invitations/bulk/route.ts`, `people/components/club/CoordinatorBulkInvite.tsx`, `people/i18n/{en,pl}.json`,
`.ai/qa/tests/people/TEST-FI08…`, `TEST-FI06…`, `_fixtures/bulk-invitations.ts`, the spec changelog file, this log.

## Open problems / next steps

- The real check at the first multi-section club stays as the walkthrough report lists it.
