# Run log — issue #1950: milestone contract and contributors for a club's first steps

- **Trigger:** cezar run `4a1b52fa-040a-45ca-ae77-260ac405cd5a` (workflow `vereino-issue`, label `cezar` on #1950), skill `om-auto-fix-issue` with the repo-local override.
- **Issue:** #1950 (`feature`, `priority-high`, `risk-medium`). Ask First (additive public contract) approved by the owner on 2026-12-25, recorded in the issue body.
- **Branch:** `feat/issue-1950-milestone-contract-contributors`. No spec: the issue is the contract (same shape as `clubUsageCounts.<module>`, #1396).

## Steps

1. Duplicate guard (`/api/v1/runs`): no other run for #1950. Claimed the issue (assignee, `in-progress`, 🤖 comment naming run, worktree and branch).
2. Read the usage counts seam (`packages/core/src/usage-metrics.ts`, `*/services/usage-contributor.ts`) and the start-steps seam (`club-start-steps.ts`, `*/services/start-steps-contributor.ts`) as the model.
3. Checked every source the issue names against the installed records:
   - `organizations.created_at` (directory) — exists.
   - `people_role_assignments` (`club_admin`, `coach`; `valid_from`, `created_at`) — exists.
   - Traces: `action_logs.actor_user_id`/`created_at`/`tenant_id` (unencrypted columns), `user_consents.granted_at`, `sessions.created_at` (both keyed by `user_id`), `users.last_login_at` — all exist.
   - `groups_memberships` (`coach`/`assistant`, `valid_from`, `created_at`) — exists, read through `groups.directory`.
   - `people_invitation_links` — exists but has no kind column; "staff link" and "guardian link" are read from the link's person (a person holding a coach period, or the guardian of a guardianship).
   - `people_imports` (`committed_at`), `people_guardianships.created_at` — exist.
   - `activities_occurrences.start_at` with `activities_attendances` rows — exist.
   - `payments_payments.created_at`, `amount`, `reverses_payment_id` — exist.
4. Added `packages/core/src/club-milestones.ts` (catalogue, modules, precision, token, contract, pure helpers) + unit tests (100 %).
5. Added one contributor per module in `services/milestones-contributor.ts`, with the rules as pure folds in `lib/milestones.ts` and raw SQL in `data/queries.ts` (S5.8); registered each in `di.ts`. Extended `groups.directory` with `leaderMembershipStarts`.
6. Unit tests per key in every module's `lib/__tests__/milestones.test.ts`, each with a second club's rows that would win if the scope were not kept.
7. Integration test `ISSUE-1950` (`club_core/ISSUE-1950-club-milestones.spec.ts`) with a QA probe (`_fixtures/club-milestones-probe/probe.mjs`) that resolves the five DI contributors against the real database for two clubs.
8. `BACKWARD_COMPATIBILITY.md` §4: the new seam.

## Decisions

- **Coach period** = a `people` `coach` role assignment or (with `groups`) a `coach`/`assistant` group membership: the reading of the people list (`person-list.ts`) and Q-CS11. Without `groups` only the role assignment counts.
- **Role start** = the later of `valid_from` at 00:00 in the club's time zone and `created_at` (the issue's rule for the coach membership, used for the administrator grant too); a trace before it never counts.
- **Traces:** an activity trace (action log as actor in the club's tenant, accepted consent, kept session) on or after the start; only without one the account's `last_login_at` on or after the start (the issue's "else").
- **first_family:** committed imports (`committed_at`), not previewed or cancelled ones, which brought no family.
- **first_session_with_attendance:** a cancelled session or one that has not started yet does not count (a declaration ahead of a session is no session held).
- **first_payment:** a positive amount that is not a reversing entry; a payment reversed later still counts.
- **Scope twice:** each query is scoped in SQL and the pure fold again drops any row of another scope, so the unit tests prove the scope with a second club's rows.
- `signInMilestones`: the person of the user (live, in the club) holds `club_admin` or a coach period on the club's today.

## Files changed

- `packages/core/src/club-milestones.ts`, `packages/core/src/index.ts`, `packages/core/src/__tests__/club-milestones.test.mjs`
- `packages/app/src/modules/{club_core,people,groups,activities,payments}/lib/milestones.ts` + `lib/__tests__/milestones.test.ts`
- `packages/app/src/modules/{club_core,people,groups,activities,payments}/services/milestones-contributor.ts`, their `di.ts`
- `packages/app/src/modules/{club_core,people,activities}/data/queries.ts`, `groups/services/group-directory.ts`
- `packages/app/.ai/qa/tests/club_core/ISSUE-1950-club-milestones.spec.ts`, `_fixtures/club-milestones.ts`, `_fixtures/club-milestones-probe/probe.mjs`
- `BACKWARD_COMPATIBILITY.md`

## Commands and results

- `yarn workspace @vereino/core test` — pass, `club-milestones.ts` 100/100/100.
- `npx jest src/modules/*/lib/__tests__/milestones.test.ts` — 5 suites, 18 tests pass; each `lib/milestones.ts` 100 % lines/branches/functions.
- `yarn generate && yarn typecheck` — pass.
- `yarn test:integration:vereino --filter ISSUE-1950` — first run failed (test bug, not product):
  `Error: first_session_with_attendance … expect(received).toBeGreaterThanOrEqual(expected) Expected: >= 1798188505572 Received: 1798186728117`
  — `startNow` moves the session to a window that began ~30 min before the test, so that key may predate the test's
  start; it is asserted exactly against the session's start instead. Rerun: `1 passed (3.4m)`; on the final commit
  `1 passed (2.6m)`.
- `yarn verify` — first run failed at `lint` with three errors of this change (two unnecessary `as` assertions in
  `group-directory.ts` and `milestones-contributor.ts`, `@next/next/no-assign-module-variable` in the probe); fixed,
  `yarn verify --from lint`: `all 23 step(s) passed` (the 5 steps before `lint` passed in the first run).
- `yarn guard` — `No blocking findings.`

## Open problems / next steps

- No consumer yet (inert by design); a later issue adds the one that stores or shows the milestones.
