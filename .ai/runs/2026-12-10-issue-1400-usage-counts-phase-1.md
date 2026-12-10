# Run: #1400 — operator usage statistics, phase 1 (daily counts, staging pilots, usage list)

- **Trigger:** Cezar `vereino-issue` run, label `cezar` on #1400 (owner wladku), 2026-12-10.
- **Spec:** `.ai/specs/2026-12-09-vereino-operator-usage-statistics.md` (Ready), phase 1 (story E45-S02), epic #1388.
- **Branch:** `feat/issue-1400-daily-usage-counts-pilots`.
- **Approvals:** Ask First pre-approved on #1389 / PR #1390 (tables in the operator scope, counts only; Q-US01 migration,
  Q-US03 AGENTS.md wording, Q-US13 platform charts).

## Steps

1. Duplicate guard (`/api/v1/runs`): only this run for #1400. Claimed #1400 (assignee, `in-progress`, 🤖 comment).
2. Read the spec, the `pilot_register` module and the source modules (`people`, `groups`, `activities`,
   `communication`, `payments`, `foundation` account helpers).
3. Contract in `@vereino/core` (`usage-metrics.ts`): catalogue (25 keys), kinds, sources, contributor type, day bounds.
4. Contributors `pilotRegisterUsage.people|activities|communication|payments`, each in its own module, registered in
   its `di.ts`; additive helpers `foundation.activeAccountSignIns` and `groups.directory.participantIdsOn`.
5. `pilot_register`: table `pilot_register_usage_days`, columns `staging_pilot`, `staging_pilot_since`, migration
   (offline `yarn db:generate`, reviewed; `down` drops the table); pure libs `usage-metrics`, `usage-periods`,
   `usage-trend`, `staging-pilot`, `usage-list`; command `pilot_register.usage.record_day`; usage step as the daily
   job's last step; command `pilot_register.pilots.set_staging_pilot`; routes `GET /usage/clubs`,
   `POST /pilots/{id}/staging-pilot`.

## Decisions

- The contributor gets `{ day, timeZone, measuredAt, rolling }` (`UsageCountRequest`) instead of a bare day: the
  catch-up and backfill ask for event metrics only; the EntityManager is a type parameter so `@vereino/core` stays
  ORM-free.
- `staff_days_since_signin` counts club days from the latest staff sign-in to the stored day (the previous club day),
  so "last staff sign-in" = stored day − value.
- `attendance.family_declarations` counts attendance rows whose (latest) declaration was made that day with source
  `app` or `link`; a declaration is upserted, so a change on a later day moves it (documented in the contributor).
- `payments.recorded` excludes reversing entries, overpayment parts and payments reversed since.
- The participants of a club day come from a new `groups.directory.participantIdsOn` (people reads groups only through
  its optional directory; without `groups` the coach and participant roles are absent).
- `usage_range_too_long` belongs to the detail route (phase 2) and is not added yet.
6. UI: Usage page (`/backend/operator/usage`, menu Operator › Usage between Pilots and Size tiers), staging pilot dialog
   (`RequiredMark`, `RequiredNote`, `ErrorSummary`, field error, focus) and badge on the register list and detail;
   en/pl texts; isolation inventory (`exempt`, proven by `ISSUE-1400-usage-access`); `AGENTS.md` wording (Q-US03);
   module boundary unit test (`pilot_register/__tests__/module-boundaries.test.ts`, outside `lib/` because the pure-lib
   lint rule forbids `node:fs` there).
7. Integration tests (one id per run): `ISSUE-1400-usage-counts` (TEST-US01 + TEST-US02), `ISSUE-1400-usage-access`
   (TEST-US03), `ISSUE-1400-usage-list` (TEST-US04 list part), `ISSUE-1400-usage-staging-pilot` (TEST-US08).

## Test results

- `ISSUE-1400-usage-counts`, first run: failed — `accounts.club_admin` 0 instead of 1 (the CLI club's `club_admin`
  grant starts today, the job counts yesterday: test data, not code; grant moved back in the test). Second run:
  failed — club B `charges.issued` 1 instead of 0 (the fixture's payment fallback created a charge; fixed). Third run
  (`--no-build`, no app change since the build): `1 passed (1.7m)`.
- `ISSUE-1400-usage-access`: `1 passed (1.7m)`. `ISSUE-1400-usage-staging-pilot`: `1 passed (1.7m)`.
- `ISSUE-1400-usage-list`: failed twice at 375 px ("no horizontal scroll", received 845, then 643): the wrapper grid
  let the table grow (fixed with a one-column grid track); the platform `DataTable` scrolls its columns inside its card
  by design, so the test now checks that the card fits the screen and the 7-day activity is in view, and the activity
  column moved next to the club (group under the name below `sm`). Then `1 passed (1.5m)`, and again after the last UI
  change on a fresh build: `1 passed (1.5m)`.
- `yarn verify`: failed on `format:check` (one test file), `ds:check` (arbitrary `grid-cols-[minmax(0,1fr)]`, replaced
  by `grid-cols-1`), `glossary:check` (Polish "Zajęcia" → "Terminy"); each fixed and resumed; final full run:
  `[verify] all 27 step(s) passed`.
- `yarn guard`: no blocking findings (warning: `AGENTS.md` changed — the Q-US03 wording approved on #1389 / PR #1390).
- `yarn test`: first run failed the 100 % threshold on `pilot_register/lib/usage-list.ts` (lines 96, 102: a club
  without a slug in the search, the "b is null" comparison); tests added, `usage-list.ts` 100/100/100/100.
- `yarn lint`: no error in source; errors only in `packages/app/.ai/qa/test-results/html/**` (the local Playwright
  report, lesson `local-playwright-report-breaks-lint`), removed before the final gate.

## Lessons

- New: `counts-of-yesterday-need-backdated-roles-in-tests`.

## Not covered by integration tests (and why)

- The production refusal of the staging pilot mark: the runner is a non-production instance by design; the rule is the
  unit-tested `stagingPilotRefusal` (`lib/__tests__/staging-pilot.test.ts`).
- A switched-off source module (absent metrics): every module is enabled in this runtime; the branch is
  `hasRegistration` in `services/usage.ts` and `usageDaysToAsk`/`sanitizeUsageCounts` in the unit tests.

## Next steps

- Phase 2 (#E45-S03): club detail with charts, comparison, quiet flag and e-mails, weekly summary, `usage-status`, the
  link from the register detail to the usage page.
- Phase 3 (#E45-S04): `usage-backfill`, retention proof, `docs/ops/clubs.md`.
- After the deploy on staging: mark the six pilot clubs as staging pilots (spec *Rollout*).
