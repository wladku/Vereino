# Issue #1575 — "{n} medicals to renew" badge per team on /club/groups

- **Date:** 2026-12-15
- **Agent / tool:** Claude Code (Opus 5.5), om-auto-fix-issue, cezar run `e0850d7b-bbcf-49b8-901f-e10c9be91090`
- **Trigger:** `cezar` label on #1575 (issue.labeled)
- **Spec / issue / branch:** `.ai/specs/2026-11-23-vereino-training-outlines-and-medical-expiry.md` (REQ-O02, DD-O02, DD-O03); #1575; `feat/issue-1575-groups-medicals-renew-badge`
- **Status:** completed

## Goal

Show a `warning` "{n} medicals to renew" badge on each team card of `/club/groups` (M-23), counted on the server
through `people.medicalStatus`, with the same scope and audit rules as `GET /api/people/medical-status`.

## Steps

1. Duplicate guard (no other run), claimed the issue (assignee, `in-progress`, `🤖` comment).
2. `people/services/medical.ts`: new `MedicalStatusReader.callerStatuses(ctx, personIds)` — trusted session scope,
   `people.medical.view`, `medicalStatusScopedIds`, `auditedRead` for a coordinator's or coach's read (DPIA D-14); the
   audited part (`auditedMedicalStatuses`) is shared with the status route, which now calls it (no behaviour change).
3. `groups`: `summarizeRosters` also returns `participantIds`; pure `medicalsToRenewByGroup` in `lib/group-list.ts`
   (unit tests); `GET /api/groups/groups` takes `includeMedicals=true` and then adds `medicalsToRenew` (one batched read
   for the page; null for a class group, without `people` or without the feature); `openApi` via `groupListRowSchema`.
4. `ClubGroupsPage.tsx`: asks with `includeMedicals=true`, renders `StatusTag status="warning"` with the existing plural
   keys `groups.club.medical.toRenew.*` (#1551); `medicalsToRenewText` moved to `client-helpers.ts` and shared with
   `ClubGroupPage.tsx`.
5. Isolation inventory: a read probe with `includeMedicals=true`.
6. Integration test `ISSUE-1575-groups-medicals-to-renew` (API counts, en/pl, 375 px, axe, coordinator audit row,
   coach scope, class group without badge).

## Decisions

- The count is opt-in (`includeMedicals=true`) instead of computed on every list read — the backend table, pickers and
  other callers of the list would otherwise read health data and write an audit row on every load (data minimisation,
  DPIA D-14); the response field stays additive as approved.
- The batch read is a new method on the existing `people.medicalStatus` reader rather than groups calling the route or
  reading `people` tables — keeps DD-O03 (scope enforced by `people`) and the 200-id cap of the HTTP route irrelevant.

## Files changed

See the PR diff (`people/services/medical.ts`, `people/api/medical-status/route.ts`, `groups/api/groups/route.ts`,
`groups/api/shared.ts`, `groups/data/validators.ts`, `groups/lib/group-list.ts` + test, `groups/components/**`,
isolation inventory, the new integration test, spec changelog file).

## Commands and results

- `yarn typecheck` — green.
- `jest src/modules/groups/lib/__tests__/group-list.test.ts` — 13 passed.
- `yarn test:integration:vereino --filter ISSUE-1575` — 1 passed (first two runs failed: the test pinned the English locale with a cookie on the wrong origin; it now matches the catalog text of either locale).
- `--filter TEST-O01` — 2 passed (status route refactored onto the shared audited read); `--filter ISSUE-628` — 1 passed (new isolation probe).
- `yarn verify` — all 27 steps passed; `yarn guard` — no blocking findings.

## Open problems / next steps

None known.
