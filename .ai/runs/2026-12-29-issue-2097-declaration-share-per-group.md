# Run: the declaration share per group (#2097)

- **Trigger:** cezar run `vereino-issue` on issue #2097 (label `cezar`), skill `om-auto-fix-issue`.
- **Source:** gap analysis round 4, section P44 (PR #2091); product brief A01 (`product-brief.md:373`).
- **Branch:** `feat/issue-2097-declaration-share-per-group`.
- **Approval:** the issue records the owner's Ask First approval: an additive field or optional parameter on the
  existing route, no migration.

## Goal

A counts-only group breakdown under each section row of `GET /api/activities/reports/declaration-share`, with the
same rules as the section share and unchanged section numbers, plus a line in the runbook's "How the families
activated their accounts".

## Steps

1. Duplicate guard: no other queued or running run for #2097. Claimed the issue (assignee, `in-progress`, `🤖`
   comment).
2. Re-checked the P44 references on `main`: `activities/services/declaration-share.ts` (rows by `sectionId`),
   `lib/declaration-share.ts`, the runbook section in `docs/ops/clubs.md`.
3. `lib/declaration-share.ts`: `ShareSession` carries `groupId`; new `groupShares(sectionIds, sessions)` sharing one
   accumulator with `sectionShares` (the section code path counts exactly as before). Unit tests: groups add up to
   the section, sections outside the reach are left out, one group id in two sections stays apart; 100 % coverage.
4. Service: `groups` under each section row (`groupId`, `groupName`, `sessions`, `confirm`, `absence`, `headline`),
   only groups with a `done` session of the period, sorted by name; names from the groups directory (`findGroups`), a
   removed group gets an empty name.
5. Route OpenAPI: the `groups` array and the description.
6. Panel: a second table "Declarations in Vereino by group" under the section table; phone: each section card lists
   its groups with the overall share (as a `<dl>`, so the card count `li` locator of E27-S02 stays right).
7. i18n en/pl: `groups.title`, `groups.description`, `groups.empty`, `columns.group`, `groupRemoved`.
8. Runbook paragraph "How many declared in Vereino"; module README line.
9. Integration tests extended: E27-S01 (API groups, coordinator reach, panel group cell, no person id), E27-S02
   (phone group lines).

## Decisions

- **Always in the answer, no new parameter:** the field is additive, cheap (one `findGroups` read of the groups that
  ran) and both screens use it; a parameter would add a second response shape.
- **Only groups that ran a session:** a group without a `done` session would only add rows of dashes; the section
  row keeps "No completed sessions" for that case.
- **Not grouped by today's section of a group:** the key is (session section, group), so a section's groups always
  add up to the section row even if a group moved sections.

## Files

- `packages/app/src/modules/activities/lib/declaration-share.ts`, `lib/__tests__/declaration-share.test.ts`
- `packages/app/src/modules/activities/services/declaration-share.ts`
- `packages/app/src/modules/activities/api/reports/declaration-share/route.ts`
- `packages/app/src/modules/activities/components/DeclarationShareReport.tsx`, `components/club/ClubDeclarationSharePage.tsx`
- `packages/app/src/modules/activities/i18n/en.json`, `i18n/pl.json`, `README.md`
- `packages/app/.ai/qa/tests/activities/E27-S01-declaration-share-report.spec.ts`, `E27-S02-declaration-share-on-the-phone.spec.ts`
- `docs/ops/clubs.md`

## Commands and results

- `npx jest src/modules/activities/lib/__tests__/declaration-share.test.ts --coverage`: 10 passed, file 100 %.
- `yarn typecheck` (after `yarn generate`): passed.
- `yarn test:integration:vereino --filter E27-S01`: 1 passed (5.0m).
- `yarn test:integration:vereino --filter E27-S02`: 1 passed (5.6m).
- `yarn verify`: every step up to `typecheck:qa` passed; then `[verify] failed at lint (exceeded the step limit of 10 min)`
  with a server load average of about 70 on 32 cores (other runs' Playwright and builds), lint itself reporting only
  two existing warnings. `VERIFY_STEP_TIMEOUT_MINUTES=0 yarn verify --from lint`: `[verify] all 23 step(s) passed`
  (lint 595 s, test 37 s, build 103 s).
- `yarn guard`: no blocking findings.

## Open problems

- None for the change. The lint step runs close to its 10-minute limit when the shared server is loaded.

## Next steps

- Review and merge through the merge train.
