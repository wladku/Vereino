# Run: issue #1551 — category, level and league on the group cards; "{n} medicals to renew" in the squad header

- **Trigger:** cezar run `vereino-issue` (label `cezar` on #1551), skill `om-auto-fix-issue`.
- **Issue:** #1551 (owner-filed, feature, priority-medium, risk-low; no spec needed — mockup under D-031, README M-23).
- **Branch:** `feat/issue-1551-group-category-medical-renewals`.

## Steps

1. Duplicate guard: no other queued/running run for #1551. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. `@vereino/ui` medical model: `needsMedicalRenewal` (red or orange) and `medicalsToRenewCount` (over the loaded statuses,
   one per person), with unit tests in `medical-status.test.mjs`.
3. `groups/components/client-helpers.ts`: `groupClassParts` — section, age category, level and league, each only when set.
4. `/club/groups` card: the class parts replace the section alone. `/club/groups/[id]` header: the class line
   (`data-testid="club-group-class"`) replaces the section line.
5. Squad roster: next to "Medical: not valid", a warning `StatusTag` "{n} medicals to renew"
   (`club-group-medical-renew`, `data-count`) when the loaded statuses hold red or orange ones; tapping applies the filter.
   Plural keys `groups.club.medical.toRenew.{one,few,many,other}` in en and pl.
6. Integration tests: TEST-A17 sets Żaki's league and asserts it on the card and in the header; TEST-O01 asserts
   "2 medicals to renew" (one orange, one red) and that tapping it presses the filter.

## Decisions

- The count follows the issue and the mockup (red + orange), while the filter it applies stays "not valid" (red only,
  M-O1/DD-O02). The orange players keep their warning chip; the filter was not widened because it is spec-defined.
- The tag counts the statuses of the roster view the page has loaded (the issue: "the medical statuses the page already
  loads"); no new request or response field.
- Out of scope per the issue: a medical count on the group list, the PZPN export link.

## Files changed

- `packages/ui/src/member/medical-status-model.ts`, `packages/ui/src/__tests__/medical-status.test.mjs`
- `packages/app/src/modules/groups/components/client-helpers.ts`
- `packages/app/src/modules/groups/components/club/ClubGroupsPage.tsx`, `ClubGroupPage.tsx`
- `packages/app/src/modules/groups/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/groups/TEST-A17-coordinator-roster-phone.spec.ts`
- `packages/app/.ai/qa/tests/people/TEST-O01-medical-status.spec.ts`

## Commands and results

- `yarn install`, `yarn format` — 0 reformatted.
- `yarn verify` — all 27 steps passed (coverage 100 % lines/branches/functions; one pre-existing lint warning in
  `packages/ui/src/member/error-summary-model.ts`, not touched here).
- `yarn test:integration:vereino --filter TEST-A17` — 1 passed (2.8 min).
- `yarn test:integration:vereino --filter TEST-O01` — 2 passed (2.8 min).
- `yarn guard` — no blocking findings.

## Open problems / next steps

- None in scope. Follow-up named by the issue as out of scope: a medical count on the group list (needs a new response
  field).

## Step: merge main again (2026-12-14, om-auto-fix-pr, cezar run 97e425d1)

- Trigger: PR #1565 conflicted with `main` after #1548 (PR #1564) landed the coordinator's medical date sheet.
- Conflicts in `ClubGroupPage.tsx` (header comment) and `groups/i18n/en.json`, `pl.json` (#1548's `medical.setDate…`
  keys next to this PR's `medical.toRenew.*`): both sides additive, kept both. `TEST-A17` auto-merged.
- `yarn verify` — all 27 steps passed.
- `yarn test:integration:vereino --filter TEST-A17` — 1 passed; `--filter TEST-O01` — 2 passed;
  `--filter ISSUE-1548` — 1 passed (the conflicting area).
