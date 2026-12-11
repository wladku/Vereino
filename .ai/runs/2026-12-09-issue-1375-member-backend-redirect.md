# Run: issue #1375 — member-only user on /backend sees "Pulpit jest niedostępny"

- **Trigger:** cezar `vereino-issue` run `d7b4cb5d-47d8-4fa0-a878-525b1917d08a` (skill `om-auto-fix-issue`), 2026-12-09.
- **Issue:** #1375 (owner-filed bug, `priority-medium`, `risk-low`).
- **Branch:** `fix/issue-1375-member-backend-redirect`.

## Goal

A signed-in user who holds only member features and opens `/backend` (bookmark, the signed-in `/`, an old link) lands
on the member interface `/club` instead of the platform dashboard's error card (403 on `/api/dashboards/layout`). API
calls keep answering 403; staff keep the dashboard.

## Steps

1. Duplicate guard: no other queued or running run for #1375. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Root cause: `/backend` renders the platform `DashboardScreen` for every session; it reads `GET /api/dashboards/layout`,
   which requires `dashboards.view`. The Vereino member roles (`vereino_member`, `vereino_payer`, and `vereino_coach`)
   do not hold it, so the card shows. The sign-in landing (`memberLanding`) already sends members to `/club`, but `/`
   for a signed-in visitor (`homeRedirect`), the second-factor default, the panel club switcher and bookmarks all go
   to `/backend`.
3. Post-"set password" redirect checked: `POST /api/auth/reset/confirm` answers `/login?tenant=…`, and the sign-in
   landing then sends a member to `/club`, so that path was not the cause.
4. Fix: pure rule `panelDashboardRedirect` (`people/lib/member-rules.ts`), service `panelDashboardRedirectFor`
   (`people/services/member-landing.ts`) and page middleware `people.member-dashboard` on the exact target `/backend`
   (`people/backend/middleware.ts`), the same pattern as `people.member-password-page` (#876).
5. Tests: unit tests for the rule; integration test `ISSUE-1375` (member → `/club` from `/backend` and `/`, API still
   403, admin keeps the dashboard).

## Decisions

- **Condition = no `dashboards.view`, linked to a person, holds `people.self`.** It names the feature whose absence
  breaks the page (features, never role names, DD-N09). A coach without a panel role also lacks `dashboards.view` and
  saw the same card; they now land on `/club` too, which matches their sign-in landing. A user linked to no person
  keeps `/backend` with its "not linked" notice (TEST-N04 asserts it); the operator (no `people.self`) is unchanged.
- **Exact target `/backend`:** other panel pages keep their own feature guards; only the dashboard showed an error.
- **Any failure keeps the dashboard** (logged warning), as the password-page middleware does.

## Files changed

- `packages/app/src/modules/people/lib/member-rules.ts`
- `packages/app/src/modules/people/lib/__tests__/member-rules.test.ts`
- `packages/app/src/modules/people/services/member-landing.ts`
- `packages/app/src/modules/people/backend/middleware.ts`
- `packages/app/.ai/qa/tests/people/ISSUE-1375-member-backend-dashboard.spec.ts`

## Commands and results

- `yarn workspace @vereino/app jest src/modules/people/lib/__tests__/member-rules.test.ts` → 35 passed.
- `yarn test:integration:vereino --filter ISSUE-1375` → `1 passed (2.3m)`.
- `yarn verify` → `all 27 step(s) passed`.
- `yarn guard` → `No blocking findings.`

## Open problems / next steps

- None known.
