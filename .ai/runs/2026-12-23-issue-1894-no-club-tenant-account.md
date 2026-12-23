# Run: #1894 account invitation and backend shell for a tenant that holds no club

- **Goal and trigger:** cezar run `81d66d84-e051-4992-8f16-41da4cb6f35f` (workflow `vereino-issue`, label event on #1894),
  skill `om-auto-fix-issue`. Story P0-S5 / PC-6 of the municipality view (epic #1840, D-070). The story says: a test
  shows that a user of a tenant that holds no club and has no person record, with an auth role declared by a module, can
  be invited, sign in with the staff second factor and open the backend shell. If that already works, the test alone
  closes it; otherwise make the smallest generic change. No behaviour change for club tenants. Approved by the owner on
  2026-12-21 and filed on 2026-12-22 (issue body).
- **Branch:** `test/issue-1894-no-club-tenant-account` (renamed from the task branch
  `feat/issue-1894-account-invitation-backend-shell` because the change is test-only).

## Steps

1. Duplicate guard: no other queued or running run for #1894. Claimed the issue: assignee, `in-progress` and the `🤖`
   comment naming this run.
2. Read the existing parts: `pilot_register init-operator-scope` (the one tenant without a club so far), foundation
   `createAccount` / `sendAccountInvitation`, the staff second factor (`holdsSecondFactorRequirement`: RBAC feature
   `foundation.second_factor.required`), the platform's `ensureCustomRoleAcls`, `people.member-landing` and the
   backend shell's `use-staff-person.ts`.
3. Wrote the probe `_fixtures/no-club-account-probe/probe.mjs`. It sets the tenant up as a module's shell command would:
   a tenant and organization (own key and encryption maps), a role declared by a fixture module's
   `setup.defaultRoleFeatures` (`ensureRoles` + `ensureCustomRoleAcls`), and the invited user (`createAccount` +
   `sendAccountInvitation`, in Polish). Then wrote `ISSUE-1894-no-club-tenant-account`. It checks the e-mail, sets the
   password on `/reset/`, signs in on `/login` (challenged; the e-mailed code finishes it), lands on `/backend`, opens
   it in both languages with no unexpected 4xx/5xx and no toast, and the API session holds the role's features.
4. First run: everything passed except the refusal list. `GET /api/people/me 403` is by design for an account without
   `people.self`: `use-staff-person.ts` sends `OWN_FORBIDDEN_HEADERS` and treats 403 as "no person", as for the
   operator (#993). Added it to the expected reads. Second run: passed.

## Decisions

- **No product change.** The story's own rule applies: the path already works, so the test alone closes it.
- **The "not linked to a person" notice stays a consumer concern.** The notice of `people.member-landing` on
  `/backend` says "not linked to a person of the club". `people` cannot tell that a tenant holds no club:
  `club_core_club_settings` is missing for test clubs made by `createClub` too, and those still expect the notice
  (`E02-S03`). Hiding the notice in core would therefore change club behaviour. The established seam is the owning
  module's own `auth/login` landing interceptor, which runs first (`pilot_register.operator-landing`, #999). The test
  accepts `/backend` with or without the notice and says so in a comment.
- **Invitation copy:** the probe uses the `club` variant naming the account. A consumer that needs other wording sends
  its own e-mail with `passwordSetupLink`, or adds a variant in its own story.

## Files

- `packages/app/.ai/qa/tests/_fixtures/no-club-account-probe/probe.mjs` (new)
- `packages/app/.ai/qa/tests/foundation/ISSUE-1894-no-club-tenant-account.spec.ts` (new)
- `.ai/lessons/account-of-a-tenant-without-a-club.md` (new)
- this run log

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1894`, first run: failed on
  `unexpected refusal while signing in and landing` → `["GET /api/people/me 403"]`.
- Same command after the fix to the expected list: `1 passed (1.8m)`.
- `yarn verify`: failed at `format:check` (`probe.mjs is not formatted`). `yarn format`, then
  `yarn verify --from format:check`: all 21 steps passed. A full `yarn verify` and `yarn guard` on the commit are in
  the PR body.
- `yarn lessons:check`: `Lessons catalog is valid`.

## Open problems / next steps

- The municipality module (Enterprise) adds its own landing interceptor and roles. The lesson
  `account-of-a-tenant-without-a-club` lists the steps.
