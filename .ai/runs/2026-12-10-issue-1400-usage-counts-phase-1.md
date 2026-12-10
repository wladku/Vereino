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
