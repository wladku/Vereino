# Run: joined counter and the coordinator's bulk invitation, phase 2 (E53-S03 #1847)

- **Trigger:** cezar run `41265d00` (`/om-auto-fix-issue 1847`), the issue labelled `cezar` by the owner.
- **Spec:** `.ai/specs/2026-12-19-vereino-family-invitations-after-import.md`, phase 2 (status line unchanged:
  `In progress`).
- **Branch:** `feat/issue-1847-joined-counter-bulk-invitation`.
- **Approvals:** owner comment on #1756 (2026-12-21): Q-FI01 (coordinator sends for the own sections under IL-D03,
  new feature `people.invitations.bulk` for `coordinator`), Ask First item 1 (the summary route) and item 4 (the
  feature). No migration in this phase.

## Goal

Phase 2 as the spec lists it: the summary route and the DD-FI06 counter, the dashboard widget, the counter card on
`/club/invitations`, the group page subtitle, the `people.invitations.bulk` feature for `coordinator` and the
coordinator's bottom sheet, with TEST-FI05, TEST-FI06, TEST-FI08 and the ISSUE-628 probes of the summary route.

## Steps

1. Duplicate guard: only this run was queued or running for #1847; docs PR #1842 and phase 1 (#1856) are merged.
   Claimed the issue (assignee, `in-progress`, claim comment).
2. Pure logic: `people/lib/families-joined.ts` (`familyStatus`, `familiesJoinedSummary`, `familiesJoinedTotals`) and
   `bulkReach` in `people/lib/bulk-invitations.ts`; unit tests at 100 % (line, branch, function).
3. `people/services/families-joined.ts`: the reach's participant groups (the plan's `selectedRows`, now exported) →
   active guardianships → persons (decrypted in memory) → account states (one query) → section names through
   `clubCoreDirectory` (resolved with `hasRegistration`, as `place-scope.ts`).
4. `GET /api/people/invitations/summary` with `metadata` (`people.invitations.share`) and `openApi`; isolation probes
   (no filter, club B group, club B section) in `inventory/people.json`.
5. Coordinator slice (Q-FI01): feature `people.invitations.bulk` in `people/acl.ts` and the `coordinator` role of
   `@vereino/core` `roles.ts` (+ unit test); the bulk routes now require it (the administrator holds it via
   `people.*`); the plan reads the coordinator's sections only and keeps a guardian only when `shareActingRole`
   answers for them (IL-D03); `people.persons.create_account` allows the `coordinator` grant only for `bulk: true`
   input (the per-person route strips it), and `createPersonAccount` then re-checks IL-D03 for the person under its row
   lock (the coordinator grant matches no person target, so `authorizeScoped` cannot decide it).
6. UI: widget `people.dashboard.familiesJoined`; `FamiliesJoinedCard` and `CoordinatorBulkInvite` (feature check
   before any bulk read, so a coach never gets a 403) on `/club/invitations`; `FamiliesJoinedSubtitle` on the group
   page (non-throwing `apiCall`, hidden while loading or on error). The chunked send loop moved to
   `components/bulk-invitation-send.ts`, shared by the panel page and the sheet. i18n en/pl.
7. Tests TEST-FI05 (API), TEST-FI06 (browser), TEST-FI08 (coordinator IL-D03 limit); older tests on the same testids
   (TEST-IL02, TEST-FI04) re-run.

## Decisions

- The widget is offered with `people.accounts.manage` (administrator); the coordinator and coach see the counter on
  the phone, as the spec's surfaces table lists.
- A family whose only contacts have a blocked account counts as "no e-mail" (DD-FI06 "otherwise"); a person linked to
  a user the club cannot read counts as blocked, as in the phase 1 plan.
- Summary rows carry `sectionId` in addition to the spec's fields, so the coordinator's sheet can offer the own
  sections without another read (additive).
- An out-of-reach person on the coordinator's `create_account` path answers 404 `person_not_found` (IL-D04, D-034).

## Files changed

See the PR diff; new: `people/lib/families-joined.ts` (+ test), `people/services/families-joined.ts`,
`people/api/invitations/summary/route.ts`, `people/widgets/dashboard/families-joined/*`,
`people/components/bulk-invitation-send.ts`, `people/components/club/{FamiliesJoinedCard,CoordinatorBulkInvite}.tsx`,
TEST-FI05/06/08.

## Commands and results

- Unit: `jest people/lib/__tests__/{families-joined,bulk-invitations}.test.ts --coverage` → 24 passed, both files
  100 % line/branch/function (a first run left 84.6 % branches in the group sort; rewritten without the id ternary).
- `node --test packages/core/src/__tests__/roles.test.mjs` → pass.
- `yarn test:integration:vereino --filter` (each locally, after the changes):
  TEST-FI05 ✓, TEST-FI08 ✓, TEST-FI06 ✓ (first run failed at the last API check: `Received has value: undefined`
  from `previewBulk` with the admin token the browser sign-in had ended — lesson `sign-in-browser-ends-the-api-token`;
  fixed with a fresh token), TEST-FI04 ✓, TEST-IL02 ✓, ISSUE-628 ✓ (6.2 min), ISSUE-938 ✓, TEST-FI02 ✓.
- `yarn verify`: failed once at `typecheck:qa` (`string | null` e-mail in TEST-FI06), once at `lint`
  (`no-confusing-void-expression` ×3; also removed a `packages/app/coverage/` folder my coverage run had left), once
  at `i18n:check-hardcoded --strict` (two untranslated `Error` messages); each fixed and resumed; the rest passed
  (`all 19 step(s) passed` from `i18n:check-hardcoded` to `build`), then one full run before the push (below).

## Open problems / next steps

- Phase 3 (reminder job, migration) stays for its own story.
- `yarn mercato foundation sync-role-acls-if-changed` grants `people.invitations.bulk` to existing coordinator roles on
  deploy (the feature is in the `@vereino/core` role catalogue); new clubs get it from setup.
