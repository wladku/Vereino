# Operator usage statistics: how every club uses Vereino, next to the pilot register

**Date**: 2026-12-09
**Status**: Ready for implementation — owner answers on #1389 (2026-12-09) and the owner review on PR #1390 (2026-12-09); Ask First pre-approved on #1389 for tables in the operator scope that hold counts only, and Q-US01, Q-US03 and Q-US13 approved explicitly

> **Moved to Enterprise (D-063, owner decision of 2026-12-18 on #1739).** The operator usage statistics are the Enterprise module `usage_statistics`. Its build, its remaining phases and its detailed spec live in the private Enterprise repository, not here. The public side is limited to #1750 (PR #1753): the module id in the `enterprise-switch` block of `packages/app/src/modules.ts`, the generic `clubUsageCounts.<module>` counts, and the staging pilot mark of the pilot register. Every mention below of glue in the public `pilot_register` (usage step of the daily job, usage routes, page and commands) describes the design as written on 2026-12-09, not where it is built. Epic E45 #1388 closed on 2026-12-14 as built in the Enterprise package, so the status line above records the state of 2026-12-09, not pending work. This spec stays here as history and is not extended in the public repository.

> Related: #1389 (this story, E45-S01), epic #1388, decision D-060 (`research/decisions/D-060-operator-usage-statistics.md`), D-048 and the pilot register spec (`implemented/2026-12-01-vereino-pilot-register.md`: DD-PR01 operator scope, DD-PR04 counted only on production, DD-PR05 one daily idempotent club job, DD-PR06 one integer through a DI service, DD-PR10 the `operator` role, REQ-PR03 not counted clubs), D-034 (cross-club isolation, `ISSUE-628-cross-club-isolation`), the many-clubs spec (`2026-11-22-vereino-many-clubs-one-instance.md`, DD-M07 club job sweep), foundation II DD-G07 (`registerModuleSchedule` and the scheduled-job scope guard), E27-S03 (#820, the pilot's leading indicators inside one club), the stop criterion proposed on PR #1363 (weekly attendance and payments per club, 3 months after the pilot starts). Code read: `pilot_register/lib/club-jobs.ts` (`pilot_register:daily`, `dailyAt 02:30`), `pilot_register/services/daily.ts`, `pilot_register/services/snapshots.ts` (`GROUPS_ACTIVE_PARTICIPANT_COUNT`, `hasRegistration`), `pilot_register/lib/operator-scope.ts` (`isProductionInstance`), `pilot_register/lib/reminders.ts` (`VEREINO_OPERATOR_EMAIL`), `pilot_register/services/reminders.ts` (dispatch `idempotencyKey`), `pilot_register/services/operator-scope-init.ts`, `pilot_register/lib/club-tables.ts`, `pilot_register/subscribers/club-deleted.ts`, `pilot_register/acl.ts`, `pilot_register/api/pilots/[id]/end/route.ts` (an operator action with a reason), `pilot_register/components/PilotsTable.tsx`, `foundation/services/register-module-schedule.ts`, `foundation/services/scheduled-job-scope.ts`, `groups/services/active-participant-count.ts`, `activities/services/pilot-indicators.ts` and `payments/services/paid-on-time.ts` (counts through optional DI), `people/services/person-directory.ts` (`roleHolderIdsOn`), `foundation/services/accounts.ts` (`activeAccountUserIds`), the platform `User.lastLoginAt` (`users.last_login_at`), `activities/data/entities.ts` (`activities_occurrences.status` `planned`/`done`/`cancelled`, `activities_club_events`, `activities_attendances`), `communication/data/entities.ts` (`communication_thread_messages.kind`), `payments/data/entities.ts` (`payments_charges`, `payments_payments`), `@open-mercato/ui/backend/charts` (`LineChart`, `BarChart`, installed with the platform). Identifiers: decisions `DD-US01…`, requirements `REQ-US01…`, journeys `J-US01…`, tests `TEST-US01…`, acceptance `US-AC-01…`, questions `Q-US01…`. Numbers withdrawn on the owner review (REQ-US08, J-US04, TEST-US06, US-AC-08, DD-US09: the billing basis CSV) are not reused.

## TLDR

The operator runs Vereino instances for many clubs and keeps a pilot register per club (D-048). The register says when a pilot ends, not whether the club uses Vereino. This spec adds **usage statistics** to the operator panel, next to the register, for the same `operator` role in the same operator scope (DD-PR01, DD-PR10). Once a day each club's own job asks the club's modules for **counts only** — accounts signed in during the last 7 and 30 days by role, sessions held and with attendance recorded, club events, messages, charges issued and payments recorded — and stores them as daily rows in the operator scope, keyed by the club's register row. The operator sees a **list of clubs with a trend**, filtered and compared by register status, a **club detail with charts**, a **"gone quiet" flag** (14 days without a sign-in by a coach or administrator) with an e-mail when a quiet spell starts, a reminder every 7 days and a note when the club comes back, and a **weekly summary e-mail every Monday morning**. Today's pilots run on staging, so the operator can mark a not counted register row as a **staging pilot**: it gets the full statistics in its own group without starting the register's dates, reminders or lapse rule. Other not counted clubs (examples, tests) stay apart with no flag and no e-mail. Usage rows are kept as long as the club's register row, also after the club is deleted. Nothing about a person, and no amount of money, ever leaves a club. The billing basis CSV is not in this epic: it comes with invoicing.

## Problem Statement

- The pilot register shows status, dates, the monthly count of active players and the tier (REQ-PR04). It cannot tell a club that runs its week in Vereino from one that signed in once and stopped.
- A pilot that goes quiet is only noticed at its end (the 30-day reminder), when it is too late to help the club.
- The owner wants to compare pilot clubs with paying clubs to learn what "healthy" looks like; no view shows usage across clubs.
- The only usage view, the pilot report of E27-S03 (#820), is inside one club and visible only to that club's administrator; the operator cannot and must not open it (D-034).
- Today's pilot clubs (opatkowianka, ks-ola, gwiazda, ks-kacper, olek, proswim) run on the staging instance, where every register row is not counted (DD-PR04). A rule that only looks at counted rows would show the operator nothing about the pilots that matter now.
- The stop criterion proposed on PR #1363 (at least 2 clubs recording attendance and payments every week) has no source today.

## Overview and Success Measures

- **Primary outcome:** the operator learns that a counted club or a staging pilot has gone quiet within 1 day of the threshold being reached (target: 100 % of quiet spells of counted clubs and staging pilots produce one start e-mail, measured from the stored flag and e-mail timestamps).
- **Leading indicators:** share of counted clubs and staging pilots with a complete row for each of the last 7 days; a weekly summary delivered every Monday (dispatch log); weekly counts of attendance and payments per club available for the stop criterion.
- **Baseline:** 0 — no cross-club usage view exists; the operator learns about a club's use only by asking it.
- **Market / product reference:** SaaS customer-health dashboards (ChurnZero, Vitally, Stripe's and Intercom's account activity views, Plausible-style daily aggregates): daily active accounts, key actions per account, a health flag and a trend arrow per customer, a weekly digest, a drill-down with time-series charts. Adopted: daily aggregates per customer, a simple threshold flag with an alert e-mail and reminders, a weekly digest, trend against the previous period, filter by lifecycle stage. Rejected: per-user activity timelines and event-level tracking (personal data in the operator scope; D-034), composite health scores with weights (opaque with a handful of clubs; the raw counts are readable), in-app product analytics scripts (a third party on children's data).

## Goals

- **REQ-US01** — Once a day, for every club with a live register row, the club's own job stores one row per metric of the previous club day in the operator scope; each value is a non-negative integer computed by the module that owns the records, in the club's scope.
- **REQ-US02** — The stored metrics are exactly those of the metric catalogue (*Domain Vocabulary*); no row holds a person id, a name, a free text or an amount of money.
- **REQ-US03** — The operator sees a list of clubs with, per club: register status (or "Staging pilot"), the club's last staff sign-in date, accounts signed in during the last 7 days and the trend against the 7 days before, sessions held and the share with attendance recorded during the last 7 days, and the "gone quiet" flag; filtered by group (register status or "Staging pilot") and searchable by club name or slug.
- **REQ-US04** — The operator compares groups: a summary per group (pilot, deciding, paid, ended, no decision, staging pilot) shows the number of clubs and the median of each headline metric over the chosen period (last 7 days, last 30 days, a calendar month).
- **REQ-US05** — The operator opens a club detail with charts over time (per day, week or month) for every metric, the register summary and a link to the register row.
- **REQ-US06** — The operator marks a not counted register row on a non-production instance as a **staging pilot**, and removes the mark, each with a reason recorded in the audit log. A staging pilot gets the full statistics (list, comparison as its own group "Staging pilot", detail, quiet flag, quiet e-mails, weekly summary). Marking changes nothing else on the register row: its `counted` flag, dates, status moves, reminders and lapse rule stay as they are, so marking does not start a pilot. Not counted rows without the mark (examples such as `victoria`, test clubs) are collected but shown only in the "Not counted" tab: no quiet flag, no e-mail, no place in the summary or the comparison.
- **REQ-US07** — A counted club whose pilot has started, or a staging pilot, is flagged "gone quiet" when no coach and no club administrator has signed in for 14 days (the default threshold). The operator receives one e-mail when the quiet spell starts, a reminder every 7 days while the club stays quiet, and one e-mail when the club comes back (a coach or administrator signs in again and the flag clears). Every e-mail is idempotent per spell and reminder number.
- **REQ-US09** — When the module ships, the record-based metrics of the last 90 days are filled in for existing clubs by a shell command; sign-in metrics start on the first daily run.
- **REQ-US10** — Usage rows are kept as long as the club's register row. There is no time-based pruning. Deleting a club does not delete its usage rows: they hold no personal data and stay so the operator can understand why a club left.
- **REQ-US11** — No operator code reads a club's personal data, and no club role, platform superadmin or club B session can read club A's statistics; every route is in the isolation inventory.
- **REQ-US12** — The list and the club detail work on a phone (375 px): the list shows club, group, quiet flag and the 7-day trend; the charts stack and stay readable. The list is phone first; the detail may be desktop first.
- **REQ-US13** — Every Monday morning (07:00 Europe/Warsaw) the operator receives one **weekly summary** e-mail listing every counted club and every staging pilot with: group (register status or "Staging pilot"), accounts signed in during the last 7 days and the trend against the week before, sessions held and sessions with attendance recorded during the last 7 days, and the quiet flag. Club names and numbers only. It is produced in the operator scope from the register and usage rows alone.

## Non-goals

- Code, migrations or tables in this PR (design only).
- **The billing basis CSV** (a monthly export of who pays, from when and by which tier): it comes with invoicing, once the company exists (D-048 §6, D-060).
- Prices, amounts of club money (fees, charges, payments, cash), invoicing, KSeF (E34; no company yet, D-048 §6).
- Any operator access to a club's personal data, records or screens; per-person activity, per-user timelines or "who signed in" lists.
- Superadmin features; a superadmin keeps no access to the statistics (DD-PR10).
- Showing the statistics to the club (the club has the E27-S03 report); any e-mail to the club about its usage.
- One operator panel across instances: staging and production are separate instances, each with its own operator panel, register and statistics.
- Starting a pilot by marking a staging pilot; changing the register's `counted` rule (DD-PR04).
- Per-module adoption counts (facilities, payments, outlines, lifts, duties) in the first version.
- A composite health score, predictions or automatic actions on a quiet club (no access change).
- Real-time counters; the freshest data is yesterday's.
- Tracking of page views, clicks or devices.
- A new role or more operator accounts (later, by invitation).

## Proposed Solution

1. **Extend `pilot_register`, not a new module** (Q-US01, approved). The statistics share the register's operator scope (`pilotRegisterScope()`, DD-PR01), its `operator` role and `pilot_register.view` feature (DD-PR10, Q-US02), its daily club job (DD-PR05), its operator e-mail address (`VEREINO_OPERATOR_EMAIL`) and its "Operator" menu group. Each usage row points at the register row (`pilot_id`), so status filters, not counted clubs and staging pilots come from the register without a copy.
2. **One instance, one panel.** Staging and production are separate Vereino instances, each with its own database, operator tenant, register and operator panel. The statistics of an instance cover that instance's clubs only; nothing crosses between instances.
3. **Staging pilots** (REQ-US06, DD-US11). Two new columns on `pilot_register_pilots`: `staging_pilot` (boolean, default false) and `staging_pilot_since` (date). The operator marks or unmarks a row on the register detail (`POST /api/pilot_register/pilots/{id}/staging-pilot`, `pilot_register.manage`), with a required reason that goes to the audit log, like the register's `end` action. The mark is refused on a production instance (`isProductionInstance()`) and on a counted row (it already has the full statistics). The daily job's earlier steps never read the mark, so dates, status moves, reminders and the lapse rule behave as today. A staging copy of the production database never carries a mark (production refuses it).
4. **Counts cross through optional DI contributors, one per owning module** (DD-US02), the pattern of `groupsActiveParticipantCount` (DD-PR06) and `payments.paidOnTime` (#820). `pilot_register` resolves the token `clubUsageCounts.<module>` with `hasRegistration`; each contributor has one method `count(em, clubScope, day)` that returns `{ [metricKey]: integer }` for the keys it owns, and nothing else. A missing module (switched off) means its metrics are absent (stored as no row, shown as "—"), not 0.
   - `people`: sign-ins by role (it owns persons, guardianships and `roleHolderIdsOn`, and reads the platform user's `last_login_at` through the foundation's account helpers) and the staff last sign-in date (an integer day count, see the vocabulary);
   - `activities`: sessions held, sessions with attendance recorded, sessions cancelled, club events, attendance declarations by families;
   - `communication`: messages sent, by staff and by families;
   - `payments`: charges issued, payments recorded.
   `pilot_register` never queries another module's table.
5. **A usage step in the existing daily club job** (`pilot_register:daily`, 02:30 club time; Q-US05). As its last step, isolated so a failure is recorded as the job's problem without undoing the earlier steps, it:
   - computes the previous club day's metrics (and, catching up, any of the last 7 days that has no row for a record-based metric);
   - writes one row per metric to `pilot_register_usage_days` in the operator scope with the register service (insert or no-op on the unique key);
   - for a counted row or a staging pilot, updates the quiet state on the register row and sends the due quiet e-mail (start, reminder or back).
   No new club job key, so `SWEEP_SCHEDULES` in `ISSUE-629-retire-club-schedules` does not change. It runs for every live register row, counted or not (unmarked not counted clubs are collected and shown in their tab, REQ-US06). E-mails go out only when the instance is production and the row is counted, **or** the row is a staging pilot.
6. **Sign-ins come from an existing source** (Q-US08): the platform user's `last_login_at`. Because the last sign-in time only moves forward, "users whose `last_login_at` is within the last N days" is exactly "users who signed in during the last N days". No new event, no new table in a club, no history of sign-ins. The window ends at the job's run time.
7. **Weekly summary** (REQ-US13, DD-US12). A scheduled job of the operator organization, not a club job: `registerModuleSchedule` upserts `pilot_register:weekly-summary` (cron `0 7 * * 1`, Europe/Warsaw) for the operator organization from `pilot_register init-operator-scope`, and the worker trusts the scope only through the scheduled-job scope guard (foundation II DD-G07) and only when it equals `pilotRegisterScope()`. It reads `pilot_register_pilots` and `pilot_register_usage_days` of the operator scope only, folds them with the same pure functions as the list, and sends one e-mail to `VEREINO_OPERATOR_EMAIL` (`idempotencyKey` `usage-weekly:<operatorOrg>:<ISO week>`). It lists counted clubs on a production instance and staging pilots on any instance; with nothing to list it sends nothing.
8. **Operator screens** (`/backend/operator/usage`, `/backend/operator/usage/summary`, `/backend/operator/usage/[pilotId]`), read through new `GET` routes under `/api/pilot_register/usage/…`, behind `pilot_register.view`, built with `DataTable`, `StatusBadge` and the platform's `LineChart`/`BarChart` from `@open-mercato/ui/backend/charts` (no new dependency, Q-US13). The register's club detail links to the club's usage and carries the staging pilot action; the usage detail links back.
9. **Backfill** (`yarn mercato pilot_register usage-backfill [--days 90]`, shell only): for each club of the DD-M07 club list, in that club's scope, the record-based metrics of the last N days (max 365) are computed and stored; idempotent.
10. **Retention** (REQ-US10, DD-US13): no pruning. The existing `club_core.club.deleted` subscriber keeps doing what it does today (it ends the register row) and leaves the usage rows in place; the rows live as long as the register row.

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| DD-US01 Extend `pilot_register` (one new table, four new columns, new routes and pages) | same scope, role, feature, job, e-mail and menu; the usage row needs the register's status, `counted` flag and staging pilot mark; no new module to register, configure and secure | a new module `operator_usage` | it would need its own copy of the operator scope helpers and either import `pilot_register` internals (not allowed between business modules) or duplicate the register's status |
| DD-US02 One optional DI contributor per owning module, returning integers keyed by metric | each module keeps its query and index; only numbers leave; a switched-off module drops its metrics cleanly; the pattern exists twice (DD-PR06, #820) | `pilot_register` reads the source tables itself | cross-module reads and personal data in reach of operator code (D-034) |
| DD-US03 Daily rows, in a long shape (one row per club, day and metric) | daily rows give weekly and monthly views and catch a quiet week; the long shape adds a metric without a migration and stores "absent" as no row | monthly rows | a quiet club is seen a month late; trends need weekly points |
| | | a wide row with one column per metric | every new metric is a migration; absent and 0 are hard to tell apart |
| DD-US04 The usage step joins the existing daily job | one schedule, one sweep per club, no change to the club-job inventory or `SWEEP_SCHEDULES` | a separate club job key `pilot_register:usage` | a second schedule per club and an ISSUE-629 change for the same run time; kept as the fallback if the step slows the job |
| DD-US05 Sign-ins from `users.last_login_at` | exact for "signed in during the last N days", already maintained by the platform, no new data | a new sign-in event log in each club | a per-user sign-in history (personal data) and a migration in every club for one count |
| DD-US06 Rolling sign-in metrics are measured once, at the run | the platform keeps only the last sign-in, so a missed day cannot be measured later; the chart shows a gap | recompute later from an audit log | the audit log holds no sign-ins of every user; reading it per user is personal data |
| DD-US07 "Gone quiet" = no coach or administrator sign-in for 14 days | staff run the club's week (sessions, attendance, fees); a club with only guardians signing in is drifting; one readable rule | a weighted health score | opaque with a few clubs; can be added later from the same rows |
| DD-US08 Medians in the group comparison | a single large club does not dominate a group of three | averages or sums | skewed by one club |
| DD-US10 The platform's `LineChart` / `BarChart` (Q-US13, approved on the PR review) | installed with `@open-mercato/ui` (recharts already its dependency); no new dependency | own SVG trend lines and bars (the owner's first answer on #1389) | the PR review settled Q-US13 on the platform charts; still no new dependency, and the list's small trend stays a text arrow with a percentage |
| | | a chart library added to `@vereino/app` | a dependency for what the platform already ships |
| DD-US11 Staging pilot = an operator mark on a not counted row, separate from `counted` | today's pilots run on staging; the operator needs their statistics now, while `counted` drives the register's dates, reminders and lapse rule (DD-PR04) and must not start a pilot on staging | set `counted = true` on staging | it would start the register's dates, reminders and lapse rule for a club that has no agreement |
| | | collect statistics for every not counted club | example and test clubs would raise quiet flags and e-mails; noise |
| DD-US12 The weekly summary is a scheduled job of the operator organization | it needs every club at once; reading the operator scope's register and usage rows is enough, so no club data and no system scope is read; `registerModuleSchedule` and the scope guard exist (DD-G07) | a step of each club's daily job | one club's job cannot see the others |
| | | a system-scope job across club tenants | reads club scope for no gain; the usage rows already hold every number |
| DD-US13 Usage rows live as long as the register row; a club's deletion keeps them | they hold counts only, no personal data; the owner wants to see why a club left | 24-month pruning and deletion with the club (the first draft) | rejected on the owner review: the history is the point, and the rows are small |

## Domain Vocabulary and Business Rules

### Metric catalogue (first version, Q-US04: as listed)

Every metric is an integer ≥ 0 of one **club day** (00:00–24:00 in the club's time zone, `ClubSettings.timezone`), computed in the club's scope by the named contributor. "Staff" means a club administrator (`club_admin` grant), a coach or an assistant (a `coach` or `assistant` group membership valid on the day). "Family" means a guardian or a participant acting for themselves.

| Key | Meaning (exact) | Source module / records | Kind |
|---|---|---|---|
| `signins_7d.club_admin` | distinct active users with the `club_admin` grant on the day (`roleHolderIdsOn`) whose `last_login_at` ≥ run time − 7 days | `people` (+ platform `users.last_login_at` through the foundation's account helpers) | rolling, measured at the run |
| `signins_7d.coach` | the same for users of persons with a `coach` or `assistant` membership valid on the day | `people` via `groups` directory | rolling |
| `signins_7d.guardian` | the same for users of persons who are a guardian of at least one person on the day | `people` | rolling |
| `signins_7d.participant` | the same for users of persons with a `participant` membership valid on the day who have their own account (adult or above the club's own-account age); its own role (Q-US07) | `people` via `groups` directory | rolling |
| `signins_7d.any` | distinct users of the club (any role, each once) whose `last_login_at` ≥ run time − 7 days | `people` | rolling |
| `signins_30d.<role>` and `signins_30d.any` | the same five with 30 days | `people` | rolling |
| `accounts.<role>` and `accounts.any` | distinct active users in each role on the day (the denominator of the sign-in shares) | `people` | rolling |
| `staff_days_since_signin` | whole days from the latest `last_login_at` of any staff user to the run's club day; absent when the club has no staff user who ever signed in | `people` | rolling |
| `sessions.held` | sessions (`activities_occurrences`) starting on the day with status `planned` or `done` (not cancelled, not deleted) | `activities` | event |
| `sessions.attendance_recorded` | of `sessions.held`, those with status `done` (the coach closed the list) at the run | `activities` | event |
| `sessions.cancelled` | sessions starting on the day with status `cancelled` | `activities` | event |
| `attendance.family_declarations` | attendance declarations made that day by a guardian or a participant (not by staff) | `activities` | event |
| `club_events.created` | club events (`activities_club_events`) created that day, not deleted | `activities` | event |
| `messages.staff` | original messages (`kind = 'message'`) created that day in any thread, authored in a staff acting role | `communication` | event |
| `messages.family` | the same, authored in a family acting role | `communication` | event |
| `charges.issued` | charges (`payments_charges`) created that day, any source type, not cancelled | `payments` | event |
| `payments.recorded` | payments (`payments_payments`) recorded that day, any channel (online, cash, transfer), not reversed | `payments` | event |
| `active_players` | not stored here: the register's monthly snapshot (`pilot_register_snapshots`, DD-PR06) is shown on the same charts | `pilot_register` | monthly |

A person with several roles counts once in each role and once in `.any`. Counts are per club only, never per group or section (Q-US14). The build story confirms each definition against the installed records and stops and asks if one cannot be computed as written (for example, if "created that day" needs a column that does not exist).

### Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Club day | the calendar day in the club's time zone; the job at 02:30 records the previous club day | `ClubSettings.timezone` (snapshot on the register row, `club_time_zone`) | — |
| Usage row | (`pilot_id`, `day`, `metric`, `value`), one per key; immutable once written, except a rerun of the same day by backfill writes nothing new | `pilot_register_usage_days` | unique (`pilot_id`, `day`, `metric`): a second insert is a no-op |
| Absent metric | no row: the contributor is not registered (module off), failed, or the rolling metric was not measured that day | — | shown as "—" and as a gap in charts; never as 0 |
| Catch-up | the step writes event metrics for any of the last 7 club days without a row; rolling metrics only for the previous day | daily job | a contributor error is recorded as the job's problem; the next run retries |
| Week / month view | event metrics: the sum of the days of the period; rolling metrics: the value of the last day of the period that has one; shares (attendance recorded / held) from the sums | `lib/usage-periods.ts` (pure) | a period with no row of a metric shows "—" |
| Trend (7 days) | `signins_7d.any` of the latest day against the value 7 days earlier: up when ≥ +10 %, down when ≤ −10 %, otherwise flat; no arrow when either value is absent or both are 0 | `lib/usage-trend.ts` (pure) | — |
| Last staff sign-in | the run day minus `staff_days_since_signin` | computed | absent: "never" |
| Staging pilot | a register row with `counted = false` and `staging_pilot = true`, marked by the operator on a non-production instance with a reason (audit log); `staging_pilot_since` is the marking day | `pilot_register_pilots` | marking a counted row or on production: 409 `staging_pilot_not_allowed`; the mark never changes `counted`, dates, status, reminders or the lapse rule |
| Watched row | a row that gets the quiet flag, the quiet e-mails and a place in the weekly summary and the comparison: a counted row, or a staging pilot | register | unmarked not counted rows are never watched |
| Group | a counted row's register status today (`pilot`, `deciding`, `paid`, `ended`, `no_decision`); every staging pilot is in the group `staging_pilot` whatever its register status | register | a club that changed status since a compared month is grouped by today's status; the page says so |
| Gone quiet | a watched row is quiet when its latest `staff_days_since_signin` ≥ the threshold (default 14, `VEREINO_USAGE_QUIET_DAYS` 1–90 only to change it), or that metric is absent while the watch started at least that many days ago (counted: the pilot's start date; staging pilot: `staging_pilot_since`) | `lib/usage-quiet.ts` (pure); state on the register row (`quiet_since`) | counted rows with status `awaiting_activation` or `ended`, rows of a deleted club and unmarked not counted rows are never quiet |
| Quiet spell | starts on the first run that finds the row quiet (`quiet_since` set to that day) and ends on the first run that does not, or when the mark of a staging pilot is removed (`quiet_since` cleared) | register row `quiet_since`, `quiet_last_notice` | — |
| Quiet e-mails | **start**: on the spell's first day; **reminder n** (n = 1, 2, …): on the first run on or after `quiet_since` + 7·n days while the spell lasts, only the latest due reminder after a missed run; **back**: on the run that ends the spell because a coach or administrator signed in (not when a mark is removed or the row stops being watched) | `lib/usage-quiet.ts` decides, the step sends through `foundation` dispatch | `idempotencyKey` `usage-quiet:<clubOrg>:<quietSince>:start`, `…:reminder:<n>`, `…:back`; sent only when (production and counted) or staging pilot; unset `VEREINO_OPERATOR_EMAIL`: skipped and logged, the flag still shows |
| Weekly summary | the Monday 07:00 Europe/Warsaw e-mail: one line per watched row (counted rows only on a production instance), sorted quiet first, then by group and club name: club name, group, `signins_7d.any` of the latest day with the trend, sessions held and with attendance recorded over the last 7 club days, quiet since | `lib/usage-weekly.ts` (pure) over the operator scope's rows | `idempotencyKey` `usage-weekly:<operatorOrg>:<ISO week>`; nothing to list: no e-mail; unset address: skipped and logged |
| Not counted | `counted = false` and no staging pilot mark (REQ-PR03); collected, shown only in the "Not counted" tab, never in the comparison or the summary, never e-mailed about | register | — |
| Retention | usage rows stay as long as their register row; no pruning; a deleted club's rows stay (the register row stays too, D-048 retention) | `pilot_register_usage_days` | if a register row is ever removed, its usage rows go with it in the same transaction |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Operator | read the usage list, comparison and club detail; receive the quiet e-mails and the weekly summary | a user of the operator tenant with the `operator` role; the operator scope comes from env, never from the request; a session of any other tenant gets 403 even with the feature (the register's rule) | `pilot_register.view` (existing, Q-US02) |
| Operator | mark or unmark a staging pilot with a reason | the same | `pilot_register.manage` (existing) |
| Club administrator, coach, guardian, participant | nothing in the statistics | — | — |
| Platform superadmin | nothing (`includeSuperadminRole: false`, DD-PR10) | — | — |
| Operator in the shell | `usage-backfill`, `usage-status` | shell access is the gate (many-clubs spec) | none |

Each instance has its own operator tenant and panel; a staging operator sees only the staging instance's clubs, a production operator only production's.

Trusted scope: a contributor always runs in the club scope of the club's own job (or of the backfill's per-club step); it receives `tenantId` and `organizationId` from the job, never from a request, and returns integers only. Usage rows are written and read only in the operator scope from env. The weekly summary job runs in the operator organization's scope and reads only register and usage rows.

**System-scope / cross-scope operations** (Q-US03, approved): no new kind. The existing `AGENTS.md` exception entries of the pilot register gain words:

1. the `pilot_register` service entry: the daily job "touch[es] only the row whose `club_organization_id` is that club (and its snapshots)" becomes "(and its snapshots and usage rows)";
2. the same entry names the weekly summary: "the operator organization's scheduled job `pilot_register:weekly-summary` reads only register and usage rows of the operator scope";
3. the shell-only `pilot_register backfill` entry gains `pilot_register usage-backfill`, which lists clubs the same way (`clubsWithJobState`, DD-M07) and computes each club's metrics in that club's scope.

No operator code reads any club table. The register keeps reading only `club_core_club_settings` identifiers as today (pilot register spec, *Users, Permissions, and Scope*).

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Operator scope, role, features, menu group | reuse | `pilot_register` (DD-PR01, DD-PR10) | `pilotRegisterScope()`, `pilot_register.view`, `pilot_register.manage` | DD-US01 |
| Usage rows, quiet state, staging pilot mark | app-own (extend) | `pilot_register` | new table, four columns on `pilot_register_pilots` | DD-US01, DD-US03, DD-US11 |
| Daily run per club | reuse | `foundation` club jobs, job `pilot_register:daily` | new last step | DD-US04 |
| Weekly run of the operator organization | reuse | `foundation` `registerModuleSchedule` + scheduled-job scope guard | worker `pilot_register:weekly-summary` | DD-US12 |
| Sign-in counts | extend | `people` (new contributor `clubUsageCounts.people`) | optional DI, integers | DD-US02, DD-US05 |
| Session, attendance, club event counts | extend | `activities` (`clubUsageCounts.activities`) | optional DI | DD-US02 |
| Message counts | extend | `communication` (`clubUsageCounts.communication`) | optional DI | DD-US02 |
| Charge and payment counts | extend | `payments` (`clubUsageCounts.payments`) | optional DI | DD-US02 |
| Active players | reuse | `pilot_register_snapshots` | — | — |
| Operator e-mails | reuse | `foundation` dispatch, the register's operator e-mail path | `VEREINO_OPERATOR_EMAIL` | — |
| Charts | reuse | `@open-mercato/ui/backend/charts` | components | DD-US10 |
| Club list for backfill | reuse | `pilot_register/data/queries.ts` `clubsWithJobState` (DD-M07 key) | shell only | — |

The contributor contract type (`ClubUsageCountsContributor`) lives in `@vereino/core` (framework-free types; DD-US02) so the four modules do not import `pilot_register`.

## Architecture and Data Flow

```text
foundation sweep ── pilot_register:daily {club scope} (02:30 club tz)
   ├─ (existing) snapshot, status moves, reminders, lapse        (never read the staging pilot mark)
   └─ usage step (last, isolated)
        ├─ for each registered clubUsageCounts.<module>:
        │     count(em, clubScope, day) → { metricKey: integer }      (club scope, module's own query)
        ├─ pilotRegister.recordUsage(pilotId, day, values)              (operator scope, insert or no-op)
        └─ watched row? quiet rule → set/clear quiet_since;
              start | reminder n | back e-mail → VEREINO_OPERATOR_EMAIL ((production ∧ counted) ∨ staging pilot)

scheduler ── pilot_register:weekly-summary {operator org} (Mon 07:00 Europe/Warsaw)
              reads register + usage rows of the operator scope → one summary e-mail

club_core.club.deleted ── (existing subscriber) register row ended; usage rows kept

operator ── /backend/operator/usage            ── GET /api/pilot_register/usage/clubs
         ── /backend/operator/usage/summary    ── GET /api/pilot_register/usage/summary
         ── /backend/operator/usage/[pilotId]  ── GET /api/pilot_register/usage/clubs/{pilotId}
         ── /backend/operator/pilots/[id] [Staging pilot] ── POST /api/pilot_register/pilots/{id}/staging-pilot
shell    ── pilot_register usage-backfill [--days 90] | usage-status
```

- **Module boundaries:** `pilot_register` owns the usage table, the quiet state and the staging pilot mark; each source module owns its count query; nothing else changes in those modules.
- **Extension points:** optional DI tokens `clubUsageCounts.people|activities|communication|payments`; the existing club job; a module schedule of the operator organization; a link and an action on the register's club detail.
- **Alternatives considered:** a read-time query across clubs (rejected: system-scope reads of club tables on every page view); a platform analytics module (none installed for cross-tenant aggregates).
- **Compatibility:** additive. No existing route, payload, event or column changes; the daily job's earlier steps behave as today; the `club_core.club.deleted` subscriber does not change.

## User Journeys

### Journey J-US01 — The weekly look on the phone

1. Monday morning the operator reads the weekly summary e-mail, then opens Operator › Usage on the phone. The list shows watched clubs: "UKS Orlik — Pilot — staff 1 day ago — 23 active this week ↑ — 9 sessions, 8 with attendance".
2. The operator filters "Pilot" and sorts by the 7-day trend; one club shows ↓ and "staff 9 days ago".
3. They open it: the charts show sign-ins falling since the coach's last session two weeks ago; sessions are still planned but none has attendance.
4. Failure: the data of yesterday is missing for one club (job problem); the row shows "—" for yesterday and the date of the latest row.

### Journey J-US02 — A club goes quiet and comes back

1. On day 14 without any coach or administrator sign-in, the daily job flags KS Delfin "Gone quiet since 2027-03-02" and e-mails the operator: club name, slug, group, last staff sign-in, link to the club's usage page. No person's name.
2. Seven days later, still quiet, the operator gets reminder 1; seven days after that, reminder 2.
3. The operator calls the club; the coordinator signs in the next day. The next run clears the flag and sends one "back" e-mail.
4. If the club goes quiet again later, a new spell starts with its own start e-mail and reminders.
5. Unmarked not counted club (`victoria`): the same silence never sets the flag or sends an e-mail.

### Journey J-US03 — Pilot against paying clubs

1. The operator opens Operator › Usage › Compare, period "last 30 days".
2. The summary shows per group (statuses and "Staging pilot"): clubs, median weekly active accounts, median sessions held per week, median share with attendance recorded, median payments recorded per week.
3. They switch to "March 2027"; the medians are March's, each club grouped by its status today (the page says so).

### Journey J-US05 — First run on an instance

1. After the deploy the operator runs `yarn mercato pilot_register usage-backfill --days 90`. Each club gets 90 days of sessions, attendance, events, messages, charges and payments.
2. Sign-in metrics start with the first nightly run; the charts show no sign-in line before that day.

### Journey J-US06 — Marking the staging pilots

1. On the staging instance the operator opens Operator › Pilots, shows not counted rows and opens opatkowianka's register row.
2. They choose "Mark as staging pilot", enter the reason "pilot on staging since November, agreed by phone" and confirm. The row shows a "Staging pilot" badge; its register status, dates and reminders do not change.
3. The club appears in Operator › Usage under "Staging pilot", gets the quiet flag and e-mails, and is listed in Monday's summary. They repeat this for ks-ola, gwiazda, ks-kacper, olek and proswim; `victoria` stays unmarked in "Not counted".
4. Failure: the same action on production, or on a counted row, is refused with a message that the club is already counted or that marking is for non-production instances.
5. When a pilot moves to production, the operator removes the mark on staging with a reason; the staging row's quiet state clears without a "back" e-mail.

## UI and Interaction Contracts

References: `.ai/guides/backend-ui.md`; closest installed pages: the register list and detail (`pilot_register/components/PilotsTable.tsx`, `PilotDetailView.tsx` with its `end` action dialog) and the platform charts (`@open-mercato/ui/backend/charts`). Mockups are text only (no browser evidence for a design-only PR).

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| `/backend/operator/usage` | list watched clubs with group, last staff sign-in, 7-day active accounts + trend, sessions held / with attendance (7 days), quiet flag; filters: group, "Gone quiet", search; tab "Not counted" | `GET /api/pilot_register/usage/clubs` | `PilotsTable.tsx` | `Page`, `PageBody`, `DataTable`, `StatusBadge` (status variants, never `brand`), trend icon with a text label | loading, empty ("No usage yet: rows appear after the first night, or run usage-backfill"), error with retry, permission denied, configuration missing (503) | REQ-US03, REQ-US06, REQ-US07, REQ-US12 |
| `/backend/operator/usage/summary` | comparison per group; period chooser (7 days, 30 days, month) | `GET /api/pilot_register/usage/summary` | register list filters | `DataTable` (one row per group), period `Select` | loading, empty, error | REQ-US04 |
| `/backend/operator/usage/[pilotId]` | club detail: register summary (group, dates, tier, link to the register), quiet state, charts per metric group (sign-ins by role, sessions and attendance, club events and messages, charges and payments, active players monthly); granularity day / week / month; range 30 days, 90 days, 12 months | `GET /api/pilot_register/usage/clubs/{pilotId}` | `PilotDetailView.tsx` | `Page`, `LineChart`, `BarChart`, `SegmentedControl`/`Tabs` for granularity, a data table under each chart (accessible values) | loading skeleton, not found (404), error, no data yet, gaps shown as gaps | REQ-US05, REQ-US12 |
| Register detail `/backend/operator/pilots/[id]` | link "Usage"; action "Mark as staging pilot" / "Remove staging pilot mark" (only on a not counted row on a non-production instance) with a required reason; "Staging pilot" badge | `POST /api/pilot_register/pilots/{id}/staging-pilot` | the `end` action dialog | `Dialog` with a reason field (`RequiredMark`, `ErrorSummary`), `StatusBadge` | 409 refused with the reason shown at the dialog, 409 stale version (reload), error toast | REQ-US05, REQ-US06 |
| Register list `/backend/operator/pilots` | "Staging pilot" badge on marked rows | existing `GET /api/pilot_register/pilots` (gains `stagingPilot`, additive) | `PilotsTable.tsx` | `StatusBadge` | — | REQ-US06 |

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Operator | "Operator" → "Pilots", "Usage", "Size tiers" (all with `pilot_register.view`) | none | sign in → Operator › Usage → filter "Gone quiet" → club (3 taps) |

| Surface / widget | Empty state guidance and action | Responsive behavior | Keyboard / focus behavior |
|---|---|---|---|
| Usage list | explains when rows appear and names `usage-backfill`; on a non-production instance without staging pilots it says how to mark one | phone first: at 375 px club, group, quiet flag, 7-day active + trend; other columns in the row's detail | standard `DataTable`; the trend has a text alternative ("up 12 %") |
| Club detail | "No usage yet" with the date of the first expected row | desktop first; at 375 px charts full width, stacked; the granularity control wraps; no horizontal scroll | charts are not the only carrier: each has a table toggle; tab order follows the visual order |
| Staging pilot dialog | — | full-screen dialog at 375 px | focus on the reason; Esc closes; Enter confirms |

### `/backend/operator/usage` — Usage

```text
┌───────────────────────────────────────────────────────────────────────────────┐
│ Usage                                         [Compare] [Not counted]          │
│ [Search club…] [Group ▾] (Gone quiet)                                         │
├───────────────────────────────────────────────────────────────────────────────┤
│ Club          │ Group         │ Staff last │ Active 7 d │ Sessions 7 d │ Quiet │
│ UKS Orlik     │ Pilot         │ 1 day ago  │ 23 ↑ 12 %  │ 9 (8 att.)   │       │
│ KS Delfin     │ Paid          │ 15 days    │ 4 ↓ 40 %   │ 3 (0 att.)   │ 3/2   │
│ Opatkowianka  │ Staging pilot │ 2 days ago │ 31 → 2 %   │ 12 (11 att.) │       │
├───────────────────────────────────────────────────────────────────────────────┤
│ Data up to 2027-03-16 · 1–3 of 3                                               │
└───────────────────────────────────────────────────────────────────────────────┘
```

### `/backend/operator/usage/[pilotId]` — Club usage

```text
┌───────────────────────────────────────────────────────────────────────────────┐
│ UKS Orlik Zielonka (orlik-zielonka)                         [Register row →]   │
│ Pilot · ends 2027-04-14 · tier M · staff last signed in 2027-03-15             │
│ (Day) (Week) (Month)        Range: [90 days ▾]                                 │
├───────────────────────────────────────────────────────────────────────────────┤
│ Accounts signed in (7 d): ── admin ── coach ── guardian ── participant         │
│ Sessions: ▇ held  ▇ with attendance                                            │
│ Club events and messages: ▇ events ▇ staff msgs ▇ family msgs                  │
│ Charges and payments: ▇ issued ▇ recorded                                      │
│ Active players (monthly): ── 41 ── 47                                          │
└───────────────────────────────────────────────────────────────────────────────┘
```

### Weekly summary e-mail (text mockup)

```text
Subject: Vereino usage, week 11 (2027-03-08 – 2027-03-14)

Gone quiet
  KS Delfin · Paid · active 7 d: 4 ↓ 40 % · sessions 3, with attendance 0 · quiet since 2027-03-02
Clubs
  UKS Orlik · Pilot · active 7 d: 23 ↑ 12 % · sessions 9, with attendance 8
  Opatkowianka · Staging pilot · active 7 d: 31 → 2 % · sessions 12, with attendance 11
[Open Usage →]
```

- **Behavior:** read-only usage pages; every route paginates or bounds its range (max 400 days per request); the list's default sort is "Gone quiet" first, then club name; dates in the viewer's locale; the "Data up to" line names the latest stored day.
- **Localization:** `pilot_register/i18n/en.json` and `pl.json`; the quiet e-mails and the weekly summary in the language of the existing operator e-mails (en/pl templates).
- **Design-system and theming:** semantic tokens and shared primitives only; chart colours from the platform chart palette; light and dark, desktop and 375 px, en and pl.

## Data Models

### `pilot_register_usage_days` (new, operator scope)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `id` | UUID | PK | no | immutable |
| `tenant_id` / `organization_id` | UUID | operator scope; index (`organization_id`, `pilot_id`, `day`) | no | from env only |
| `pilot_id` | UUID, required | unique (`pilot_id`, `day`, `metric`) | no | the register row; scalar id, no relation |
| `day` | date, required | index (`organization_id`, `day`) for the list and the weekly summary | no | the club day |
| `metric` | text, required, one of the catalogue keys (≤ 64) | — | no | validated against the catalogue |
| `value` | integer ≥ 0, required | — | no | immutable |
| `created_at` | timestamptz | — | no | append-only; no `updated_at` (rows are never edited) |

Expected size: ~45 metrics × 365 days ≈ 16 000 rows per club per year, kept without pruning (DD-US13): 50 clubs over 5 years ≈ 4 million small rows, read only by (`organization_id`, `pilot_id`, `day`) and (`organization_id`, `day`) ranges.

### `pilot_register_pilots` (four new columns)

| Field | Type | Lifecycle |
|---|---|---|
| `staging_pilot` | boolean, not null, default false | set and cleared only by the staging pilot action (phase 1); refused on production and on a counted row |
| `staging_pilot_since` | date, null | the marking day; cleared with the mark |
| `quiet_since` | date, null | set by the usage step when a quiet spell starts; cleared when it ends (phase 2) |
| `quiet_last_notice` | integer, null | the last quiet e-mail of the spell: 0 = start, n = reminder n; cleared with `quiet_since` (phase 2) |

The register row keeps its `updated_at`; the staging pilot action sends it as the version (409 on a stale one), as the register's other actions do.

`pilot_register_usage_days` joins `PILOT_REGISTER_CLUB_TABLES` in `pilot_register/lib/club-tables.ts` in the same PR (its rows live in the operator tenant, so a club's export carries none and `delete-club` deletes none of them; DD-US13).

## API, Command, and Error Contracts

Every route resolves the operator scope from env, fails closed with 503 `configuration_missing`, refuses a session of another tenant with 403, and has per-method `metadata` + `openApi`. Lists use `{ items, total, page, pageSize, totalPages }`.

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| `GET` | `/api/pilot_register/usage/clubs` | `pilot_register.view` | `group` (a status or `staging_pilot`), `counted` (`watched` default, `not_counted`), `quiet` (bool), `q`, paging, sort | per register row: `pilotId`, club name and slug, status, `stagingPilot`, `group`, `quietSince`, `lastStaffSignInDay`, `latestDay`, `active7d`, `active7dTrend` (`up`/`down`/`flat`/null, percent), `sessionsHeld7d`, `sessionsAttendance7d` | 400, 401, 403, 503 | REQ-US03, REQ-US06, REQ-US07 |
| `GET` | `/api/pilot_register/usage/summary` | `pilot_register.view` | `period` (`7d`, `30d`, `month`), `month` (YYYY-MM) | per group: `clubs`, medians of `active7d`, sessions held per week, attendance share, payments per week, messages per week | 400, 403, 503 | REQ-US04 |
| `GET` | `/api/pilot_register/usage/clubs/{pilotId}` | `pilot_register.view` | `from`, `to` (≤ 400 days), `granularity` (`day`/`week`/`month`) | register summary + `series[metric] = [{ period, value | null }]` + monthly `activePlayers` | 400, 404 (unknown or not in the operator scope) | REQ-US05 |
| `POST` | `/api/pilot_register/pilots/{id}/staging-pilot` | `pilot_register.manage` | `{ stagingPilot: boolean, reason: string (1–500), updatedAt }` | the register row view; command `pilot_register.pilots.set_staging_pilot` logged in the operator scope with the reason | 400 (no reason), 404, 409 `staging_pilot_not_allowed` (production or counted row), 409 stale version, 403, 503 | REQ-US06 |
| `GET` (existing) | `/api/pilot_register/pilots`, `/api/pilot_register/pilots/{id}` | unchanged | unchanged | gains `stagingPilot`, `stagingPilotSince` (additive) | unchanged | REQ-US06 |
| command (internal) | `pilot_register.usage.record_day`, `.update_quiet` | job only | — | events `pilot_register.usage.quiet_started` / `.quiet_ended` (payload: pilot id, club org id, day) | idempotent on the unique key / spell date | REQ-US01, REQ-US07 |
| worker | `pilot_register:weekly-summary` | scheduled-job scope guard + operator scope equality | — | one e-mail | idempotent per ISO week | REQ-US13 |
| CLI | `pilot_register usage-backfill [--days N]` (1–365, default 90) | shell | — | one JSON line per club: days written, metrics absent | — | REQ-US09 |
| CLI | `pilot_register usage-status` | shell | — | one JSON line: watched clubs, clubs with yesterday's row, clubs quiet, latest day, last weekly summary week | — | REQ-US01, REQ-US07, REQ-US13 |

Error codes added to `pilot_register/lib/error-codes.ts`: `usage_range_too_long`, `staging_pilot_not_allowed`. Usage commands log in the operator scope with the system actor (the register's audit rule); recording rows is not undoable. The staging pilot command logs the operator as actor with the reason and the before/after mark; it is undoable like the register's other edits only by the opposite action (with its own reason).

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| daily `pilot_register:daily` (usage step) | `foundation` club jobs | `pilot_register` worker → contributors | usage rows, quiet state, quiet e-mails | step isolated: an error is the job's problem, the earlier steps stay; unique key makes reruns no-ops; catch-up 7 days |
| `clubUsageCounts.<module>.count` | `people`, `activities`, `communication`, `payments` | `pilot_register` | integers | read-only, club scope; absent token = absent metrics |
| quiet spell start, reminder n, back | `pilot_register` | operator e-mails `pilot_register.usage_quiet_started`, `.usage_quiet_reminder`, `.usage_quiet_back` (en/pl templates) | club name, slug, group, last staff sign-in day, days quiet, link | `idempotencyKey` `usage-quiet:<clubOrg>:<quietSince>:start|reminder:<n>|back`; (production ∧ counted) ∨ staging pilot; unset address skipped and logged |
| Monday 07:00 Europe/Warsaw | scheduler (operator organization, `registerModuleSchedule`) | `pilot_register:weekly-summary` worker | one e-mail `pilot_register.usage_weekly` (en/pl) | `idempotencyKey` `usage-weekly:<operatorOrg>:<ISO week>`; a missed Monday is not caught up later in the week |
| `club_core.club.deleted` | `club_core` | existing `pilot_register` subscriber | unchanged: ends the register row; usage rows stay | idempotent |
| `pilot_register.usage.quiet_started`, `.quiet_ended` | `pilot_register` | none yet | — | persistent; ids and day only |

The weekly schedule belongs to the operator organization, which has no club job state; it is not a club job key, so `SWEEP_SCHEDULES` and `CLUB_JOBS` in `ISSUE-629-retire-club-schedules` do not change. The build story checks that the `retire-club-schedules` and `restore-club-schedules` commands leave it alone (they act on clubs found through `foundation_club_jobs`).

## Security, Privacy, and Compliance

- **Authorization:** the read routes and pages require `pilot_register.view`, the staging pilot action `pilot_register.manage`, both held only by the `operator` role of the operator tenant; the routes refuse any other tenant's session with 403; club roles and superadmin hold no `pilot_register.*` feature (TEST-US03).
- **Tenant isolation (D-034):** a contributor runs only in the club scope handed to it by that club's job; its return type is a map of known metric keys to integers, validated by `pilot_register` (unknown keys, non-integers or negatives are dropped and logged). The weekly summary reads only the operator scope. `inventory/pilot_register.json` lists the new routes as `exempt` with the register's reason ("operator scope, no club role has the feature; TEST-US03 proves 403"). `ISSUE-628-cross-club-isolation` runs them.
- **Data minimisation:** the usage table has no column for a person, a name, a text or an amount. The contributors count rows; they never return ids. The quiet e-mails and the weekly summary name clubs only. A unit test of `lib/usage-metrics.ts` fixes the catalogue; a static check in the unit tests asserts that no file under `pilot_register/` imports another module's `data/entities`.
- **Small numbers:** a count of 1 in a small group could point at a person for someone who knows the club. Counts are per club, not per group or section, and the operator already holds the club's active-player count; accepted (Q-US14).
- **Retention:** usage rows hold no personal data and are kept as long as the register row, also after the club is deleted (DD-US13, owner decision on #1389 and PR #1390). The register's own retention stays in the owner's lawyer batch (Q-PR09); the staging pilot reason lives in the action log under the register's rules.
- **Audit:** the staging pilot action logs the operator, the reason and the change; usage commands log in the operator scope with the system actor; reads are not audited (no personal data).
- **Abuse and failure modes:** an unset operator scope fails closed (503, no-op); a contributor that throws costs only its own metrics that day; a staging copy of production data never e-mails (rows not counted there, and production refuses the staging pilot mark, so a copy carries none); a forged weekly-summary job payload is refused by the scope guard.

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-US01 | integration (job) | operator scope; a counted club with a club administrator, a coach, two guardians (one with two children), an adult participant with an own account; sessions yesterday (2 planned, 1 done, 1 cancelled), one club event, staff and family messages, 3 charges and 2 payments; runner allow flag | sign in some of the users; run the daily job with the clock on the next day; run it again | one row per catalogue key with the expected integers (a guardian of two counted once; a person with two roles counted in each and once in `.any`); rerun writes nothing; no row holds anything but key and integer | REQ-US01, REQ-US02 |
| TEST-US02 | integration (job) | two clubs A and B with different records | run both clubs' jobs | A's rows reflect only A's records and B's only B's; switching `communication` off (token absent) leaves its metrics absent, not 0 | REQ-US01, REQ-US11 |
| TEST-US03 | security | club A administrator, club B administrator, operator, superadmin | each calls every new route (including the staging pilot action) and opens every new page | operator 200; club roles and superadmin 403; inventory probes pass | REQ-US11 |
| TEST-US04 | integration (API + UI) | three counted clubs (pilot, paid, deciding) with seeded usage rows; one staging pilot; one unmarked not counted club | open the list, filter by group, search, open "Not counted", open the comparison for 30 days and for a month, open a club detail with day/week/month | list values, trends and medians as computed by the pure functions; the staging pilot in its own group in the list and the comparison; the unmarked club only in its tab; charts render with gaps for absent days; desktop and 375 px, en/pl, light/dark | REQ-US03, REQ-US04, REQ-US05, REQ-US06, REQ-US12 |
| TEST-US05 | integration (job + e-mail) | production instance flag; a counted `pilot` club whose staff last signed in 13 days ago; a staging pilot in the same state with the flag off; an unmarked not counted club in the same state | run the job on days 14, 15, 21, 28; sign in as the coach; run again; let it go quiet again; skip a week of runs once | start e-mail on day 14 and none on day 15; reminder 1 on day 21, reminder 2 on day 28; after the sign-in the flag clears and one "back" e-mail goes; a second spell sends its own start e-mail; after a skipped week only the latest due reminder goes; the staging pilot gets the same e-mails on a non-production instance; the unmarked club is never flagged or e-mailed; with `VEREINO_OPERATOR_EMAIL` unset the flag shows and the skip is logged | REQ-US07 |
| TEST-US07 | integration (CLI + subscriber) | two clubs with 120 days of records | `usage-backfill --days 90` twice; `usage-status`; delete one club with `club_core delete-club`; run the other club's job with the clock 25 months later | 90 days of event metrics, no sign-in metrics before the first run; second backfill writes nothing; the deleted club's usage rows, register row and snapshots kept, and its detail page still shows them under "Ended"; no row is pruned after 25 months | REQ-US09, REQ-US10 |
| TEST-US08 | integration (API + UI + job) | a non-production instance with a not counted club in `pilot` status and future reminder dates; a counted club; the same request on a production instance flag | mark the not counted row with a reason; try without a reason; try on the counted row; try with the production flag; run the daily job; remove the mark | the mark and its reason in the action log; 400 without a reason; 409 `staging_pilot_not_allowed` for the counted row and on production; after the job the row's `counted`, status, dates, reminder and lapse state are unchanged and no register reminder went out, while usage rows and the quiet flag work; removing the mark clears the quiet state without a "back" e-mail; stale `updatedAt` answers 409 | REQ-US06 |
| TEST-US09 | integration (worker + e-mail) | operator scope with seeded usage rows for two counted clubs (one quiet), one staging pilot, one unmarked not counted club; the weekly schedule registered by `init-operator-scope` | run the worker for a Monday with the production flag on, again for the same week, then for the next week with the flag off; send a forged payload with another organization | one e-mail listing the counted clubs and the staging pilot (quiet first) with group, active 7 d and trend, sessions and attendance, quiet since; no unmarked club; no person's name; the second run sends nothing; with the flag off only the staging pilot is listed; the forged payload is refused and logged | REQ-US13 |
| unit | `pilot_register/lib/usage-metrics.ts`, `usage-periods.ts`, `usage-trend.ts`, `usage-quiet.ts`, `usage-weekly.ts`, `staging-pilot.ts`; the contributors' pure helpers in their modules' `lib/` | 100 % lines/branches/functions: catalogue validation, week/month folding, trend thresholds, watched rows, quiet start/reminder/back decisions and keys, threshold parsing, weekly lines and ISO week key, mark guards; a static import check (no `pilot_register` file imports another module's entities) | — | — | REQ-US02, REQ-US04, REQ-US06, REQ-US07, REQ-US11, REQ-US13 |

Integration test ids for the runner: `ISSUE-<story>-usage-*` per build story, one id per run.

## Implementation Phases

Ask First is pre-approved on #1389 for this epic on two conditions: the tables live only in the operator scope and hold counts only. Q-US01 (the new table, the new columns and their migrations), Q-US03 (the `AGENTS.md` exception wording) and Q-US13 (platform charts, no new dependency) are approved explicitly on PR #1390; the staging pilot columns were asked for by the owner in the same review. Anything else — personal data, a new dependency, a read of a club's data other than a count returned by a module's DI service — goes back to the owner.

### Phase 1 — Daily counts, staging pilots and the usage list (story E45-S02)

- **Depends on:** this spec Ready
- **Outcome:** every club's daily counts are stored; the operator marks staging pilots and sees the list with trends, groups and the "Not counted" tab.
- **Why this order / value delivered:** the counts are everything else's input; the pilots that matter now run on staging, so the mark must exist from the first list.
- **Deliverables:** `pilot_register_usage_days` + `staging_pilot`, `staging_pilot_since` + one migration; the contract type in `@vereino/core`; the four contributors with their pure helpers and unit tests; the usage step in the daily job (counts only); `lib/usage-metrics.ts`, `usage-periods.ts`, `usage-trend.ts`, `staging-pilot.ts`; `GET /api/pilot_register/usage/clubs`; `POST …/pilots/{id}/staging-pilot` with its dialog and badge; page `/backend/operator/usage`; menu item; i18n; club tables list; isolation inventory + seed; `AGENTS.md` exception wording (daily job and backfill).
- **Independent slices / estimated commits:** (a) table + columns + contract + pure libs; (b) contributors (one commit per module); (c) job step; (d) staging pilot action; (e) route + page; (f) inventory + tests.
- **Requirements closed:** REQ-US01, REQ-US02, REQ-US03 (without the quiet flag), REQ-US06, REQ-US11, REQ-US12 (list)
- **Tests:** TEST-US01, TEST-US02, TEST-US03, TEST-US04 (list part), TEST-US08, unit
- **Validation:** `yarn generate`, `yarn db:generate` (reviewed, never applied to a real database), `yarn verify`, `yarn test:integration:vereino --filter <id>` per test
- **Exit gate:** after one nightly run every live club has a row per metric; on staging the six pilots are marked and listed under "Staging pilot" with their register rows unchanged; the list works at desktop and 375 px, en/pl; club roles get 403.

### Phase 2 — Club detail, comparison, quiet e-mails and the weekly summary (story E45-S03)

- **Depends on:** phase 1
- **Outcome:** charts per club, the comparison by group, the quiet flag with its start, reminder and back e-mails, and the Monday summary.
- **Deliverables:** `usage/clubs/{pilotId}` and `usage/summary` routes, the two pages with the platform charts, `quiet_since` / `quiet_last_notice` + migration, `lib/usage-quiet.ts`, `lib/usage-weekly.ts`, the e-mail templates en/pl, the quiet events, the `pilot_register:weekly-summary` worker and its schedule in `init-operator-scope`, the `AGENTS.md` wording for the weekly job, `usage-status` CLI, the link from the register detail.
- **Requirements closed:** REQ-US03 (quiet flag), REQ-US04, REQ-US05, REQ-US07, REQ-US12 (detail), REQ-US13
- **Tests:** TEST-US04 (rest), TEST-US05, TEST-US09, unit
- **Exit gate:** a seeded quiet club gets its start e-mail once, a reminder after 7 days and a back e-mail after a staff sign-in; the Monday summary lists counted clubs and staging pilots once per week; charts and comparison render with gaps, en/pl, light/dark, 375 px.

### Phase 3 — Backfill and retention (story E45-S04)

- **Depends on:** phase 1
- **Outcome:** existing clubs get 90 days of history; usage rows are kept as long as the register row, also after a club's deletion.
- **Deliverables:** `usage-backfill` CLI; the retention rule proven end to end (no pruning; the `club_core.club.deleted` subscriber left unchanged, with a code comment and a test that the usage rows stay); `docs/ops/clubs.md` section (backfill after a deploy, marking staging pilots, the weekly summary).
- **Requirements closed:** REQ-US09, REQ-US10
- **Tests:** TEST-US07, unit
- **Exit gate:** a second backfill writes nothing; a deleted club keeps its usage rows and they stay readable on its detail page.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-US01 | J-US01 | `pilot_register_usage_days`, daily job usage step, contributors | 1 | TEST-US01, TEST-US02 | US-AC-01 |
| REQ-US02 | — | metric catalogue, `lib/usage-metrics.ts` | 1 | TEST-US01, unit | US-AC-02 |
| REQ-US03 | `/backend/operator/usage` | `GET …/usage/clubs` | 1, 2 | TEST-US04, TEST-US05 | US-AC-03 |
| REQ-US04 | J-US03, `/backend/operator/usage/summary` | `GET …/usage/summary` | 2 | TEST-US04, unit | US-AC-04 |
| REQ-US05 | J-US01 step 3, `/backend/operator/usage/[pilotId]` | `GET …/usage/clubs/{pilotId}` | 2 | TEST-US04 | US-AC-05 |
| REQ-US06 | J-US06, register detail, "Staging pilot" group, "Not counted" tab | `POST …/pilots/{id}/staging-pilot`, `staging_pilot` | 1 | TEST-US04, TEST-US05, TEST-US08 | US-AC-06 |
| REQ-US07 | J-US02 | `quiet_since`, `quiet_last_notice`, e-mails, events | 2 | TEST-US05, unit | US-AC-07 |
| REQ-US09 | J-US05 | `usage-backfill` | 3 | TEST-US07 | US-AC-09 |
| REQ-US10 | — | no pruning; `club_core.club.deleted` unchanged | 3 | TEST-US07 | US-AC-10 |
| REQ-US11 | — | inventory, contributor contract, static import check | 1 | TEST-US02, TEST-US03, unit | US-AC-11 |
| REQ-US12 | list and detail at 375 px | — | 1, 2 | TEST-US04 | US-AC-12 |
| REQ-US13 | J-US01 step 1, weekly summary e-mail | `pilot_register:weekly-summary` worker, `lib/usage-weekly.ts` | 2 | TEST-US09, unit | US-AC-13 |

## Rollout, Migration, and Rollback

- Migrations: phase 1 adds `pilot_register_usage_days` and `staging_pilot`, `staging_pilot_since` on `pilot_register_pilots`; phase 2 adds `quiet_since`, `quiet_last_notice`. Generated with `yarn db:generate`, reviewed; additive; pre-approved on #1389 (operator scope, counts only) and on PR #1390.
- After each deploy of phase 1 on staging: the operator marks the staging pilots (today opatkowianka, ks-ola, gwiazda, ks-kacper, olek, proswim) with a reason. After the phase 2 deploy: rerun `pilot_register init-operator-scope` on each instance to register the weekly schedule. After the phase 3 deploy: `yarn mercato pilot_register usage-backfill --days 90` once per instance.
- Rollback: unregister the contributors or revert the step; unregister the weekly schedule; the table and columns stay unused; the earlier job steps are unaffected. No club data changes at any point.
- Observability: `pilot_register usage-status`; job problems in `foundation club-jobs status`; the weekly summary's dispatch log.

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| A contributor returns more than counts | isolation breach (D-034) | integer-only contract validated on write; no id column; code review; TEST-US02 | low |
| The usage step slows the daily job | reminders late | step last and bounded (one count query per metric group); fallback: a separate club job key (DD-US04) | low |
| Sign-in history cannot be rebuilt | gaps after a missed run or before launch | gaps shown as gaps; record-based metrics catch up 7 days | accepted |
| `last_login_at` counts a sign-in at another club for a linked guardian account (E39) | a guardian counted in two clubs | each club has its own user row (one tenant per club); the count is per club user | none |
| Metric definitions disputed | wrong conclusions | catalogue fixed in this spec and shown as tooltips; immutable rows | accepted |
| The staging pilot mark is mistaken for "counted" | a pilot believed to have started on staging | the mark never touches `counted`, dates or reminders (TEST-US08); a separate badge and group name | low |
| Quiet e-mails from staging | noise | only for staging pilots the operator marked; unmarked not counted clubs never e-mail; a staging copy of production carries no mark | low |
| E-mail fatigue from reminders | the operator ignores them | one reminder per 7 days per spell, a back e-mail ends it; the weekly summary groups the rest | accepted |
| Table growth without pruning | storage | ~16 000 small rows per club per year, index-backed ranges; revisit if a single instance passes 10 million rows | low |

## Acceptance Criteria

- [ ] **US-AC-01** — After a nightly run, every live club has one row per catalogue metric for the previous club day, computed in the club's scope; reruns write nothing.
- [ ] **US-AC-02** — No stored row or e-mail holds a person's id, name, free text or an amount of money.
- [ ] **US-AC-03** — The operator's list shows group, last staff sign-in, 7-day active accounts with trend, sessions held and with attendance, and the quiet flag, filtered by group and searchable.
- [ ] **US-AC-04** — The comparison shows, per group (register statuses and "Staging pilot"), the number of clubs and the medians of the headline metrics for 7 days, 30 days or a month.
- [ ] **US-AC-05** — The club detail shows charts per day, week and month for every metric, with gaps for absent data, and links to the register row.
- [ ] **US-AC-06** — The operator marks and unmarks a not counted row on a non-production instance as a staging pilot with a reason in the audit log; the mark is refused on production and on a counted row; a staging pilot gets the full statistics in its own group while its `counted`, dates, reminders and lapse rule stay unchanged; unmarked not counted clubs appear only in their own tab and never in the comparison, the summary or an e-mail.
- [ ] **US-AC-07** — A watched club without a coach or administrator sign-in for 14 days is flagged; the operator gets one start e-mail, a reminder every 7 days while it stays quiet and one back e-mail when staff sign in again, each once per spell and reminder number.
- [ ] **US-AC-09** — `usage-backfill` fills 90 days of record-based metrics for existing clubs, idempotently.
- [ ] **US-AC-10** — Usage rows are never pruned; a deleted club's usage rows stay with its register row.
- [ ] **US-AC-11** — Club roles and superadmin get 403 on every new route and page; club B's records never change club A's counts; the isolation inventory covers every route.
- [ ] **US-AC-12** — The list and the detail work at 375 px and on desktop, in en and pl, light and dark, with loading, empty, error and permission states.
- [ ] **US-AC-13** — Every Monday the operator receives one summary e-mail listing every counted club (on production) and every staging pilot with group, 7-day active accounts and trend, sessions held and with attendance, and the quiet flag; club names and numbers only.
- [ ] Every affected API and UI path has self-contained integration coverage and `yarn verify` passes.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md`, `.ai/guides/spec-delivery.md`, `om-spec-writing`, `SPEC-000-template.md`, the pilot register spec |
| Data models, APIs, events, UI, and tests are internally consistent | pass | traceability table |
| Every workflow completes end to end without a catch-all integration phase | pass | phases 1–3 are vertical slices |
| Platform-native reuse and extension points were chosen before custom code | pass | reuse map (club jobs, module schedule, optional DI, dispatch, `DataTable`, platform charts) |
| UI contracts identify references, canonical components, and theme/state coverage | pass | UI contracts table |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | phases |
| Owner answers and the owner review are applied | pass | *Resolved Questions*; #1389 comment of 2026-12-09 20:45Z; PR #1390 review of 2026-12-09 |

Verdict: `Ready for implementation`.

## Resolved Questions

Answered by the owner on #1389 (2026-12-09) and in the review on PR #1390 (2026-12-09).

| ID | Question | Answer |
|---|---|---|
| Q-US01 | Extend `pilot_register` with the new table and columns, plus their migrations? (Ask First) | **Yes, approved.** |
| Q-US02 | Reuse `pilot_register.view` or a new feature? | Reuse `pilot_register.view`. |
| Q-US03 | Widen the pilot register's `AGENTS.md` exception entries? (Ask First) | **Yes, approved**, with the wording in *Users, Permissions, and Scope* (plus the weekly summary). |
| Q-US04 | The first version's metric set? | The catalogue as listed; per-module adoption not in the first version. |
| Q-US05 | Last step of the daily job or a separate job? | Last step of the daily job. |
| Q-US06 | Daily or monthly storage? | Daily rows. |
| Q-US07 | Adult participant: own role or with guardians? | Its own role. |
| Q-US08 | Sign-ins from `last_login_at` or a new event? | `last_login_at`. |
| Q-US09 | The "gone quiet" threshold? | 14 days without a coach or administrator sign-in. |
| Q-US10 | The quiet e-mail? | One when a spell starts, a reminder every 7 days while quiet, one when the club comes back; idempotency keys per spell and reminder number. |
| Q-US11 | Retention? | As long as the club's register row; no 24-month pruning; deleting a club does not delete its usage rows. |
| Q-US12 | Billing basis CSV? | Out of this epic; it comes with invoicing. |
| Q-US13 | Platform `LineChart` / `BarChart`, no new dependency? (Ask First) | **Yes, approved.** |
| Q-US14 | Counts per club only? | Per club only. |

## Open Questions

None. Defaults the build may take without asking: the weekly summary at 07:00 Europe/Warsaw; `VEREINO_USAGE_QUIET_DAYS` exists only to change the 14-day default.

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-09-vereino-operator-usage-statistics/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row). Never add rows to this section.
