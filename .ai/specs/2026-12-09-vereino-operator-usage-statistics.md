# Operator usage statistics: how every club uses Vereino, next to the pilot register

**Date**: 2026-12-09
**Status**: Draft — Open Questions Q-US01…Q-US14 wait for the owner's answers or the default pass on this spec's PR (#1389); Ask First items Q-US01, Q-US02, Q-US03 and Q-US13 need the owner's explicit yes

> Related: #1389 (this story, E45-S01), epic #1388, decision D-060 (`research/decisions/D-060-operator-usage-statistics.md`), D-048 and the pilot register spec (`implemented/2026-12-01-vereino-pilot-register.md`: DD-PR01 operator scope, DD-PR05 one daily idempotent club job, DD-PR06 one integer through a DI service, DD-PR10 the `operator` role, REQ-PR03 not counted clubs), D-034 (cross-club isolation, `ISSUE-628-cross-club-isolation`), the many-clubs spec (`2026-11-22-vereino-many-clubs-one-instance.md`, DD-M07 club job sweep), E27-S03 (#820, the pilot's leading indicators inside one club), the stop criterion proposed on PR #1363 (weekly attendance and payments per club, 3 months after the pilot starts). Code read: `pilot_register/lib/club-jobs.ts` (`pilot_register:daily`, `dailyAt 02:30`), `pilot_register/services/daily.ts`, `pilot_register/services/snapshots.ts` (`GROUPS_ACTIVE_PARTICIPANT_COUNT`, `hasRegistration`), `pilot_register/lib/operator-scope.ts`, `pilot_register/lib/club-tables.ts`, `pilot_register/subscribers/club-deleted.ts`, `pilot_register/acl.ts`, `pilot_register/components/PilotsTable.tsx`, `groups/services/active-participant-count.ts`, `activities/services/pilot-indicators.ts` and `payments/services/paid-on-time.ts` (counts through optional DI), `people/services/person-directory.ts` (`roleHolderIdsOn`), `foundation/services/accounts.ts` (`activeAccountUserIds`), the platform `User.lastLoginAt` (`users.last_login_at`), `activities/data/entities.ts` (`activities_occurrences.status` `planned`/`done`/`cancelled`, `activities_club_events`, `activities_attendances`), `communication/data/entities.ts` (`communication_thread_messages.kind`), `payments/data/entities.ts` (`payments_charges`, `payments_payments`), `facilities/api/reports/billing/route.ts` (CSV answer), `@open-mercato/ui/backend/charts` (`LineChart`, `BarChart`, installed with the platform). Identifiers: decisions `DD-US01…`, requirements `REQ-US01…`, journeys `J-US01…`, tests `TEST-US01…`, acceptance `US-AC-01…`, questions `Q-US01…`.

## TLDR

The operator runs one Vereino instance for many clubs and already keeps a pilot register per club (D-048). The register says when a pilot ends, not whether the club uses Vereino. This spec adds **usage statistics** to the operator panel, next to the register, for the same `operator` role in the same operator scope (DD-PR01, DD-PR10). Once a day each club's own job asks the club's modules for **counts only** — accounts signed in during the last 7 and 30 days by role, sessions held and with attendance recorded, club events, messages, charges issued and payments recorded — and stores them as daily rows in the operator scope, keyed by the club's register row. The operator sees a **list of clubs with a trend**, filtered and compared by register status, a **club detail with charts**, a **"gone quiet" flag** (default: 14 days without a sign-in by a coach or administrator) with one e-mail per quiet spell, and a **monthly CSV of the billing basis** (club, status, first paid month, tier, active players) read from the register. Staging clubs (not counted) are shown apart. Nothing about a person, and no amount of money, ever leaves a club. The smallest coherent outcome is phase 1: the daily counts and the list with trends.

## Problem Statement

- The pilot register shows status, dates, the monthly count of active players and the tier (REQ-PR04). It cannot tell a club that runs its week in Vereino from one that signed in once and stopped.
- A pilot that goes quiet is only noticed at its end (the 30-day reminder), when it is too late to help the club.
- The owner wants to compare pilot clubs with paying clubs to learn what "healthy" looks like; no view shows usage across clubs.
- The only usage view, the pilot report of E27-S03 (#820), is inside one club and visible only to that club's administrator; the operator cannot and must not open it (D-034).
- The billing basis (who pays, from when, which tier, how many active players) is in the register but can only be read row by row; invoicing by hand needs one monthly file.
- The stop criterion proposed on PR #1363 (at least 2 clubs recording attendance and payments every week) has no source today.

## Overview and Success Measures

- **Primary outcome:** the operator learns that a counted club has gone quiet within 1 day of the threshold being reached (target: 100 % of quiet spells of counted clubs produce one e-mail, measured from the stored flag and e-mail timestamps).
- **Leading indicators:** share of counted clubs with a complete row for each of the last 7 days; the operator opens the list at least weekly (platform access log, not measured by this module); weekly counts of attendance and payments per club available for the stop criterion.
- **Baseline:** 0 — no cross-club usage view exists; the operator learns about a club's use only by asking it.
- **Market / product reference:** SaaS customer-health dashboards (ChurnZero, Vitally, Stripe's and Intercom's account activity views, Plausible-style daily aggregates): daily active accounts, key actions per account, a health flag and a trend arrow per customer, a drill-down with time-series charts. Adopted: daily aggregates per customer, a simple threshold flag with an alert e-mail, trend against the previous period, filter by lifecycle stage. Rejected: per-user activity timelines and event-level tracking (personal data in the operator scope; D-034), composite health scores with weights (opaque with a handful of clubs; the raw counts are readable), in-app product analytics scripts (a third party on children's data).

## Goals

- **REQ-US01** — Once a day, for every club with a live register row, the club's own job stores one row per metric of the previous club day in the operator scope; each value is a non-negative integer computed by the module that owns the records, in the club's scope.
- **REQ-US02** — The stored metrics are exactly those of the metric catalogue (*Domain Vocabulary*); no row holds a person id, a name, a free text or an amount of money.
- **REQ-US03** — The operator sees a list of clubs with, per club: register status, the club's last staff sign-in date, accounts signed in during the last 7 days and the trend against the 7 days before, sessions held and the share with attendance recorded during the last 7 days, and the "gone quiet" flag; filtered by register status and searchable by club name or slug.
- **REQ-US04** — The operator compares register statuses: a summary per status group (pilot, deciding, paid, ended, no decision) shows the number of clubs and the median of each headline metric over the chosen period (last 7 days, last 30 days, a calendar month).
- **REQ-US05** — The operator opens a club detail with charts over time (per day, week or month) for every metric, the register summary and a link to the register row.
- **REQ-US06** — Clubs that are not counted (staging, REQ-PR03) are collected like the others but shown apart: never in the default list and never in the status summary.
- **REQ-US07** — A counted club whose pilot has started is flagged "gone quiet" when no coach and no club administrator has signed in for the threshold number of days; the operator receives one e-mail when a quiet spell starts; the flag clears when a coach or administrator signs in again.
- **REQ-US08** — The operator downloads, for a chosen calendar month, a CSV of the billing basis: one line per counted club with club name, slug, register status, first paid month, agreed tier, snapshot tier and active players of that month, all read from the register.
- **REQ-US09** — When the module ships, the record-based metrics of the last 90 days are filled in for existing clubs by a shell command; sign-in metrics start on the first daily run.
- **REQ-US10** — Daily rows are kept for 24 months and pruned by the club's job; when a club is deleted its usage rows are deleted at once, and only the register row and its monthly snapshots stay.
- **REQ-US11** — No operator code reads a club's personal data, and no club role, platform superadmin or club B session can read club A's statistics; every route is in the isolation inventory.
- **REQ-US12** — The list and the club detail work on a phone (375 px): the list shows club, status, quiet flag and the 7-day trend; the charts stack and stay readable.

## Non-goals

- Code, migrations or tables in this PR (design only).
- Prices, amounts of club money (fees, charges, payments, cash), invoicing, KSeF (E34; no company yet, D-048 §6).
- Any operator access to a club's personal data, records or screens; per-person activity, per-user timelines or "who signed in" lists.
- Superadmin features; a superadmin keeps no access to the statistics (DD-PR10).
- Showing the statistics to the club (the club has the E27-S03 report).
- A composite health score, predictions or automatic actions on a quiet club (no access change, no e-mail to the club).
- Real-time counters; the freshest data is yesterday's.
- Tracking of page views, clicks or devices.

## Proposed Solution

1. **Extend `pilot_register`, not a new module** (Q-US01). The statistics share the register's operator scope (`pilotRegisterScope()`, DD-PR01), its `operator` role and `pilot_register.view` feature (DD-PR10), its daily club job (DD-PR05), its operator e-mail address (`VEREINO_OPERATOR_EMAIL`) and its "Operator" menu group. Each usage row points at the register row (`pilot_id`), so status filters and not counted clubs come from the register without a copy.
2. **Counts cross through optional DI contributors, one per owning module** (DD-US02), the pattern of `groupsActiveParticipantCount` (DD-PR06) and `payments.paidOnTime` (#820). `pilot_register` resolves the token `pilotRegisterUsage.<module>` with `hasRegistration`; each contributor has one method `count(em, clubScope, day)` that returns `{ [metricKey]: integer }` for the keys it owns, and nothing else. A missing module (switched off) means its metrics are absent (stored as no row, shown as "—"), not 0.
   - `people`: sign-ins by role (it owns persons, guardianships and `roleHolderIdsOn`, and reads the platform user's `last_login_at` through the foundation's account helpers) and the staff last sign-in date (an integer day count, see the vocabulary);
   - `activities`: sessions held, sessions with attendance recorded, sessions cancelled, club events, attendance declarations by families;
   - `communication`: messages sent, by staff and by families;
   - `payments`: charges issued, payments recorded.
   `pilot_register` never queries another module's table.
3. **A usage step in the existing daily club job** (`pilot_register:daily`, 02:30 club time; Q-US05). As its last step, isolated so a failure is recorded as the job's problem without undoing the earlier steps, it:
   - computes the previous club day's metrics (and, catching up, any of the last 7 days that has no row for a record-based metric);
   - writes one row per metric to `pilot_register_usage_days` in the operator scope with the register service (insert or no-op on the unique key);
   - updates the quiet state on the register row and sends the operator e-mail when a quiet spell starts;
   - prunes the club's rows older than 24 months.
   No new job key, so `SWEEP_SCHEDULES` in `ISSUE-629-retire-club-schedules` does not change. It runs for every live register row, counted or not (not counted clubs are collected and shown apart, REQ-US06), but sends e-mails only for counted rows on a production instance (`isProductionInstance()`, REQ-PR03).
4. **Sign-ins come from an existing source** (Q-US08): the platform user's `last_login_at`. Because the last sign-in time only moves forward, "users whose `last_login_at` is within the last N days" is exactly "users who signed in during the last N days". No new event, no new table in a club, no history of sign-ins. The window ends at the job's run time.
5. **Operator screens** (`/backend/operator/usage`, `/backend/operator/usage/[pilotId]`), read through new `GET` routes under `/api/pilot_register/usage/…`, behind `pilot_register.view`, built with `DataTable`, `StatusBadge` and the platform's `LineChart`/`BarChart` from `@open-mercato/ui/backend/charts` (no new dependency, Q-US13). The register's club detail links to the club's usage, and the usage detail links back.
6. **Billing basis CSV** (`GET /api/pilot_register/billing-basis?month=YYYY-MM&format=csv`, JSON without `format`), computed from `pilot_register_pilots` and `pilot_register_snapshots` only; the button sits on the register list (`/backend/operator/pilots`).
7. **Backfill** (`yarn mercato pilot_register usage-backfill [--days 90]`, shell only): for each club of the DD-M07 club list, in that club's scope, the record-based metrics of the last N days (max 365) are computed and stored; idempotent.
8. **Deletion and retention**: the existing `club_core.club.deleted` subscriber also deletes the club's usage rows (in the operator scope, by `pilot_id`); the daily job prunes rows older than 24 months.

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| DD-US01 Extend `pilot_register` (one new table, new routes and pages) | same scope, role, feature, job, e-mail and menu; the usage row needs the register's status and `counted` flag; no new module to register, configure and secure | a new module `operator_usage` | it would need its own copy of the operator scope helpers and either import `pilot_register` internals (not allowed between business modules) or duplicate the register's status; more Ask First for no gain |
| DD-US02 One optional DI contributor per owning module, returning integers keyed by metric | each module keeps its query and index; only numbers leave; a switched-off module drops its metrics cleanly; the pattern exists twice (DD-PR06, #820) | `pilot_register` reads the source tables itself | cross-module reads and personal data in reach of operator code (D-034) |
| DD-US03 Daily rows, in a long shape (one row per club, day and metric) | daily rows give weekly and monthly views and catch a quiet week; the long shape adds a metric without a migration and stores "absent" as no row | monthly rows | a quiet club is seen a month late; trends need weekly points |
| | | a wide row with one column per metric | every new metric is a migration; absent and 0 are hard to tell apart |
| DD-US04 The usage step joins the existing daily job | one schedule, one sweep per club, no change to the club-job inventory or `SWEEP_SCHEDULES` | a separate job key `pilot_register:usage` | a second schedule per club and an ISSUE-629 change for the same run time; kept as the fallback if the step slows the job (Q-US05) |
| DD-US05 Sign-ins from `users.last_login_at` | exact for "signed in during the last N days", already maintained by the platform, no new data | a new sign-in event log in each club | a per-user sign-in history (personal data) and a migration in every club for one count |
| DD-US06 Rolling sign-in metrics are measured once, at the run | the platform keeps only the last sign-in, so a missed day cannot be measured later; the chart shows a gap | recompute later from an audit log | the audit log holds no sign-ins of every user; reading it per user is personal data |
| DD-US07 "Gone quiet" = no coach or administrator sign-in for N days | staff run the club's week (sessions, attendance, fees); a club with only guardians signing in is drifting; one readable rule | a weighted health score | opaque with a few clubs; can be added later from the same rows |
| DD-US08 Medians in the status comparison | a single large club does not dominate a group of three | averages or sums | skewed by one club |
| DD-US09 Billing basis read only from the register | D-060 §4: one record of who pays; no club data is read for it | compute active players again for the export | a second count that could disagree with the snapshot the tier was based on |
| DD-US10 The platform's `LineChart` / `BarChart` | installed with `@open-mercato/ui` (recharts already its dependency); no new dependency | a chart library added to `@vereino/app` | a dependency (Ask First) for what the platform already ships |

## Domain Vocabulary and Business Rules

### Metric catalogue (first version, Q-US04)

Every metric is an integer ≥ 0 of one **club day** (00:00–24:00 in the club's time zone, `ClubSettings.timezone`), computed in the club's scope by the named contributor. "Staff" means a club administrator (`club_admin` grant), a coach or an assistant (a `coach` or `assistant` group membership valid on the day). "Family" means a guardian or a participant acting for themselves.

| Key | Meaning (exact) | Source module / records | Kind |
|---|---|---|---|
| `signins_7d.club_admin` | distinct active users with the `club_admin` grant on the day (`roleHolderIdsOn`) whose `last_login_at` ≥ run time − 7 days | `people` (+ platform `users.last_login_at` through the foundation's account helpers) | rolling, measured at the run |
| `signins_7d.coach` | the same for users of persons with a `coach` or `assistant` membership valid on the day | `people` via `groups` directory | rolling |
| `signins_7d.guardian` | the same for users of persons who are a guardian of at least one person on the day | `people` | rolling |
| `signins_7d.participant` | the same for users of persons with a `participant` membership valid on the day who have their own account (adult or above the club's own-account age) | `people` via `groups` directory | rolling |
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

A person with several roles counts once in each role and once in `.any`. The build story confirms each definition against the installed records and stops and asks if one cannot be computed as written (for example, if "created that day" needs a column that does not exist).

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
| Gone quiet | a counted row with status `pilot`, `deciding`, `paid` or `no_decision` is quiet when its latest `staff_days_since_signin` ≥ the threshold (`VEREINO_USAGE_QUIET_DAYS`, default 14, 1–90) or absent while the pilot started at least that many days ago | `lib/usage-quiet.ts` (pure); state on the register row (`quiet_since`) | not counted, `awaiting_activation` and `ended` rows are never quiet |
| Quiet spell | starts on the first run that finds the club quiet (`quiet_since` set to that day) and ends on the first run that does not (`quiet_since` cleared); one operator e-mail per spell | register row `quiet_since`, `quiet_notified_at` | dispatch `idempotencyKey` `usage-quiet:<clubOrg>:<quietSince>`; unset `VEREINO_OPERATOR_EMAIL`: skipped and logged, the flag still shows |
| Status group | the register status of the row today, also when a past month is compared (the register keeps no status timeline; its history is the action log); `no_decision` is its own group | `pilot_register_pilots.status` | a club that changed status since then is grouped by today's status; the page says so |
| Not counted | `counted = false` on the register row (REQ-PR03); collected, shown only in the "Not counted" view, never in summaries, never e-mailed about | register | — |
| Billing basis of month M | for each counted, non-deleted register row: club name, slug, status today, first paid month, agreed tier, the snapshot of M (active players and its tier, or empty), and `billable` = status `paid` and first paid month ≤ M | register + snapshots | a month without a snapshot: empty columns, the line stays |
| Retention | daily rows older than 24 months (by `day`) are deleted by the club's job; all rows of a club are deleted when the club is deleted | daily job; `club_core.club.deleted` subscriber | the register row and snapshots stay (D-048 retention) |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Operator | read the usage list, comparison and club detail; download the billing basis; receive the quiet e-mail | a user of the operator tenant with the `operator` role; the operator scope comes from env, never from the request; a session of any other tenant gets 403 even with the feature (the register's rule) | `pilot_register.view` (existing; Q-US02 asks whether a separate `pilot_register.usage.view` is wanted) |
| Club administrator, coach, guardian, participant | nothing in the statistics | — | — |
| Platform superadmin | nothing (`includeSuperadminRole: false`, DD-PR10) | — | — |
| Operator in the shell | `usage-backfill`, `usage-status` | shell access is the gate (many-clubs spec) | none |

Trusted scope: a contributor always runs in the club scope of the club's own job (or of the backfill's per-club step); it receives `tenantId` and `organizationId` from the job, never from a request, and returns integers only. Usage rows are written and read only in the operator scope from env.

**System-scope / cross-scope operations** (Ask First, Q-US03): no new kind. Two existing `AGENTS.md` exception entries of the pilot register gain words:

1. the `pilot_register` service entry: the daily job "touch[es] only the row whose `club_organization_id` is that club (and its snapshots)" becomes "(and its snapshots and usage rows)"; the `club_core.club.deleted` subscriber deletes that club's usage rows;
2. the shell-only `pilot_register backfill` entry gains `pilot_register usage-backfill`, which lists clubs the same way (`clubsWithJobState`, DD-M07) and computes each club's metrics in that club's scope.

No operator code reads any club table. The register keeps reading only `club_core_club_settings` identifiers as today (pilot register spec, *Users, Permissions, and Scope*).

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Operator scope, role, feature, menu group | reuse | `pilot_register` (DD-PR01, DD-PR10) | `pilotRegisterScope()`, `pilot_register.view` | DD-US01 |
| Usage rows, quiet state, billing basis | app-own (extend) | `pilot_register` | new table, two columns on `pilot_register_pilots` | DD-US01, DD-US03 |
| Daily run per club | reuse | `foundation` club jobs, job `pilot_register:daily` | new last step | DD-US04 |
| Sign-in counts | extend | `people` (new contributor `pilotRegisterUsage.people`) | optional DI, integers | DD-US02, DD-US05 |
| Session, attendance, club event counts | extend | `activities` (`pilotRegisterUsage.activities`) | optional DI | DD-US02 |
| Message counts | extend | `communication` (`pilotRegisterUsage.communication`) | optional DI | DD-US02 |
| Charge and payment counts | extend | `payments` (`pilotRegisterUsage.payments`) | optional DI | DD-US02 |
| Active players | reuse | `pilot_register_snapshots` | — | DD-US09 |
| Operator e-mail | reuse | `foundation` dispatch, the register's operator e-mail path | `VEREINO_OPERATOR_EMAIL` | — |
| Charts | reuse | `@open-mercato/ui/backend/charts` | components | DD-US10 |
| CSV answer | reuse | the pattern of `facilities/api/reports/billing` (`format=csv`, UTF-8) | route | — |
| Club list for backfill | reuse | `pilot_register/data/queries.ts` `clubsWithJobState` (DD-M07 key) | shell only | — |

The contributor contract type (`PilotRegisterUsageContributor`) lives in `@vereino/core` (framework-free types; DD-US02) so the four modules do not import `pilot_register`.

## Architecture and Data Flow

```text
foundation sweep ── pilot_register:daily {club scope} (02:30 club tz)
   ├─ (existing) snapshot, status moves, reminders, lapse
   └─ usage step (last, isolated)
        ├─ for each registered pilotRegisterUsage.<module>:
        │     count(em, clubScope, day) → { metricKey: integer }      (club scope, module's own query)
        ├─ pilotRegister.recordUsage(pilotId, day, values)              (operator scope, insert or no-op)
        ├─ quiet rule → set/clear quiet_since; spell start → e-mail VEREINO_OPERATOR_EMAIL (counted + production)
        └─ prune rows of this pilot older than 24 months

club_core.club.deleted ── (existing subscriber) row ended + delete the club's usage rows

operator ── /backend/operator/usage            ── GET /api/pilot_register/usage/clubs
         ── /backend/operator/usage/summary    ── GET /api/pilot_register/usage/summary
         ── /backend/operator/usage/[pilotId]  ── GET /api/pilot_register/usage/clubs/{pilotId}
         ── /backend/operator/pilots [Billing basis CSV] ── GET /api/pilot_register/billing-basis
shell    ── pilot_register usage-backfill [--days 90] | usage-status
```

- **Module boundaries:** `pilot_register` owns the usage table and the quiet state; each source module owns its count query; nothing else changes in those modules.
- **Extension points:** optional DI tokens `pilotRegisterUsage.people|activities|communication|payments`; the existing club job; the existing `club_core.club.deleted` subscriber; a link from the register's club detail.
- **Alternatives considered:** a read-time query across clubs (rejected: system-scope reads of club tables on every page view); a platform analytics module (none installed for cross-tenant aggregates).
- **Compatibility:** additive. No existing route, payload, event or column changes; the daily job's earlier steps behave as today.

## User Journeys

### Journey J-US01 — The weekly look on the phone

1. Monday morning the operator opens Operator › Usage on the phone. The list shows counted clubs: "UKS Orlik — Pilot — staff 1 day ago — 23 active this week ↑ — 9 sessions, 8 with attendance".
2. The operator filters "Pilot" and sorts by the 7-day trend; one club shows ↓ and "staff 9 days ago".
3. They open it: the charts show sign-ins falling since the coach's last session two weeks ago; sessions are still planned but none has attendance.
4. Failure: the data of yesterday is missing for one club (job problem); the row shows "—" for yesterday and the date of the latest row.

### Journey J-US02 — A club goes quiet

1. On day 14 without any coach or administrator sign-in, the daily job flags KS Delfin "Gone quiet since 2027-03-02" and e-mails the operator: club name, slug, register status, last staff sign-in, link to the club's usage page. No person's name.
2. The operator calls the club; the coordinator signs in the next day. The next run clears the flag; no e-mail.
3. If the club goes quiet again later, a new spell starts and one new e-mail goes out.
4. Staging club: the same silence never sets the flag or sends an e-mail (not counted).

### Journey J-US03 — Pilot against paying clubs

1. The operator opens Operator › Usage › Compare, period "last 30 days".
2. The summary shows per status: clubs, median weekly active accounts, median sessions held per week, median share with attendance recorded, median payments recorded per week.
3. They switch to "March 2027"; the medians are March's, each club grouped by its status today (the page says so).

### Journey J-US04 — The monthly billing basis

1. On 1 May the operator opens Operator › Pilots, chooses "Billing basis", month April 2027, and downloads `billing-basis-2027-04.csv`.
2. Each counted club has one line; paid clubs with a first paid month on or before April are `billable = yes`, with the agreed tier and April's active players.
3. They open it in a spreadsheet and invoice by hand. Failure: April's snapshot is missing for one club (job failed on 1 May); the line shows empty count columns and the operator downloads again the next day.

### Journey J-US05 — First run on production

1. After the deploy the operator runs `yarn mercato pilot_register usage-backfill --days 90`. Each club gets 90 days of sessions, attendance, events, messages, charges and payments.
2. Sign-in metrics start with the first nightly run; the charts show no sign-in line before that day.

## UI and Interaction Contracts

References: `.ai/guides/backend-ui.md`; closest installed pages: the register list and detail (`pilot_register/components/PilotsTable.tsx`, `PilotDetailView.tsx`), the facilities billing report with its CSV button (`facilities/api/reports/billing`), and the platform charts (`@open-mercato/ui/backend/charts`). Mockups are text only (no browser evidence for a design-only PR).

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| `/backend/operator/usage` | list counted clubs with status, last staff sign-in, 7-day active accounts + trend, sessions held / with attendance (7 days), quiet flag; filters: status, "Gone quiet", search; tab "Not counted" | `GET /api/pilot_register/usage/clubs` | `PilotsTable.tsx` | `Page`, `PageBody`, `DataTable`, `StatusBadge` (status variants, never `brand`), trend icon with a text label | loading, empty ("No usage yet: rows appear after the first night, or run usage-backfill"), error with retry, permission denied, configuration missing (503) | REQ-US03, REQ-US06, REQ-US07, REQ-US12 |
| `/backend/operator/usage/summary` | comparison per status group; period chooser (7 days, 30 days, month) | `GET /api/pilot_register/usage/summary` | register list filters | `DataTable` (one row per status), period `Select` | loading, empty, error | REQ-US04 |
| `/backend/operator/usage/[pilotId]` | club detail: register summary (status, dates, tier, link to the register), quiet state, charts per metric group (sign-ins by role, sessions and attendance, club events and messages, charges and payments, active players monthly); granularity day / week / month; range 30 days, 90 days, 12 months | `GET /api/pilot_register/usage/clubs/{pilotId}` | `PilotDetailView.tsx` | `Page`, `LineChart`, `BarChart`, `SegmentedControl`/`Tabs` for granularity, a data table under each chart (accessible values) | loading skeleton, not found (404), error, no data yet, gaps shown as gaps | REQ-US05, REQ-US12 |
| Register list `/backend/operator/pilots`, button "Billing basis" | month chooser, download CSV | `GET /api/pilot_register/billing-basis?month=&format=csv` | facilities billing CSV | `Dialog` with a month field, a real download link | error toast on failure; a month in the future refused (400) | REQ-US08 |
| Register detail `/backend/operator/pilots/[id]` | link "Usage" | — | — | link | — | REQ-US05 |

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Operator | "Operator" → "Pilots", "Usage", "Size tiers" (all with `pilot_register.view`) | none | sign in → Operator › Usage → filter "Gone quiet" → club (3 taps) |

| Surface / widget | Empty state guidance and action | Responsive behavior | Keyboard / focus behavior |
|---|---|---|---|
| Usage list | explains when rows appear and names `usage-backfill` | at 375 px: club, status, quiet flag, 7-day active + trend; other columns in the row's detail | standard `DataTable`; the trend has a text alternative ("up 12 %") |
| Club detail | "No usage yet" with the date of the first expected row | charts full width, stacked; the granularity control wraps; no horizontal scroll | charts are not the only carrier: each has a table toggle; tab order follows the visual order |
| Billing basis dialog | — | full-screen dialog at 375 px | focus on the month; Esc closes; Enter downloads |

### `/backend/operator/usage` — Usage

```text
┌───────────────────────────────────────────────────────────────────────────────┐
│ Usage                                         [Compare] [Not counted]          │
│ [Search club…] [Status ▾] (Gone quiet)                                        │
├───────────────────────────────────────────────────────────────────────────────┤
│ Club          │ Status   │ Staff last │ Active 7 d │ Sessions 7 d │ Quiet     │
│ UKS Orlik     │ Pilot    │ 1 day ago  │ 23 ↑ 12 %  │ 9 (8 att.)   │           │
│ KS Delfin     │ Paid     │ 15 days    │ 4 ↓ 40 %   │ 3 (0 att.)   │ since 3/2 │
├───────────────────────────────────────────────────────────────────────────────┤
│ Data up to 2027-03-16 · 1–2 of 2                                               │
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

- **Behavior:** read-only pages; every route paginates or bounds its range (max 400 days per request); the list's default sort is "Gone quiet" first, then club name; dates in the viewer's locale; the "Data up to" line names the latest stored day.
- **Localization:** `pilot_register/i18n/en.json` and `pl.json`; the quiet e-mail in the language of the existing operator e-mails; CSV headers are fixed English keys (machine-readable) — Q-US12.
- **Design-system and theming:** semantic tokens and shared primitives only; chart colours from the platform chart palette; light and dark, desktop and 375 px, en and pl.

## Data Models

### `pilot_register_usage_days` (new, operator scope)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `id` | UUID | PK | no | immutable |
| `tenant_id` / `organization_id` | UUID | operator scope; index (`organization_id`, `pilot_id`, `day`) | no | from env only |
| `pilot_id` | UUID, required | unique (`pilot_id`, `day`, `metric`) | no | the register row; scalar id, no relation |
| `day` | date, required | index (`organization_id`, `day`) for the list and pruning | no | the club day |
| `metric` | text, required, one of the catalogue keys (≤ 64) | — | no | validated against the catalogue |
| `value` | integer ≥ 0, required | — | no | immutable |
| `created_at` | timestamptz | — | no | append-only; no `updated_at` (rows are never edited) |

Expected size: ~45 metrics × 365 days × clubs ≈ 16 000 rows per club per year; 24 months for 50 clubs ≈ 1.6 million small rows.

### `pilot_register_pilots` (two new columns)

| Field | Type | Lifecycle |
|---|---|---|
| `quiet_since` | date, null | set by the usage step when a quiet spell starts; cleared when it ends |
| `quiet_notified_at` | timestamptz, null | set when the spell's e-mail was sent; cleared with `quiet_since` |

`pilot_register_usage_days` joins `PILOT_REGISTER_CLUB_TABLES` in `pilot_register/lib/club-tables.ts` in the same PR (its rows live in the operator tenant, so a club's export carries none and `delete-club` deletes none of them directly; the subscriber does, by `pilot_id`).

## API, Command, and Error Contracts

Every route resolves the operator scope from env, fails closed with 503 `configuration_missing`, refuses a session of another tenant with 403, and has per-method `metadata` + `openApi`. Lists use `{ items, total, page, pageSize, totalPages }`.

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| `GET` | `/api/pilot_register/usage/clubs` | `pilot_register.view` | `status`, `counted` (default true), `quiet` (bool), `q`, paging, sort | per register row: `pilotId`, club name and slug, status, `quietSince`, `lastStaffSignInDay`, `latestDay`, `active7d`, `active7dTrend` (`up`/`down`/`flat`/null, percent), `sessionsHeld7d`, `sessionsAttendance7d` | 400, 401, 403, 503 | REQ-US03, REQ-US06, REQ-US07 |
| `GET` | `/api/pilot_register/usage/summary` | `pilot_register.view` | `period` (`7d`, `30d`, `month`), `month` (YYYY-MM) | per status group: `clubs`, medians of `active7d`, sessions held per week, attendance share, payments per week, messages per week | 400, 403, 503 | REQ-US04 |
| `GET` | `/api/pilot_register/usage/clubs/{pilotId}` | `pilot_register.view` | `from`, `to` (≤ 400 days), `granularity` (`day`/`week`/`month`) | register summary + `series[metric] = [{ period, value | null }]` + monthly `activePlayers` | 400, 404 (unknown or not in the operator scope) | REQ-US05 |
| `GET` | `/api/pilot_register/billing-basis` | `pilot_register.view` | `month` (YYYY-MM, not in the future), `format=csv` optional | JSON `{ month, items: [...] }` or `text/csv; charset=utf-8` with `attachment; filename="billing-basis-YYYY-MM.csv"`; columns `club_name, club_slug, status, first_paid_month, agreed_tier, snapshot_tier, active_players, billable` | 400 | REQ-US08 |
| command (internal) | `pilot_register.usage.record_day`, `.update_quiet`, `.prune`, `.delete_for_club` | job, subscriber, CLI only | — | event `pilot_register.usage.quiet_started` / `.quiet_ended` (payload: pilot id, club org id, day) | idempotent on the unique key / spell date | REQ-US01, REQ-US07, REQ-US10 |
| CLI | `pilot_register usage-backfill [--days N]` (1–365, default 90) | shell | — | one JSON line per club: days written, metrics absent | — | REQ-US09 |
| CLI | `pilot_register usage-status` | shell | — | one JSON line: counted clubs, clubs with yesterday's row, clubs quiet, latest day | — | REQ-US01, REQ-US07 |

No mutation route. Error codes added to `pilot_register/lib/error-codes.ts`: `usage_range_too_long`, `billing_month_in_future`. Usage commands log in the operator scope with the system actor (the register's audit rule); recording rows is not undoable.

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| daily `pilot_register:daily` (usage step) | `foundation` club jobs | `pilot_register` worker → contributors | usage rows, quiet state, pruning | step isolated: an error is the job's problem, the earlier steps stay; unique key makes reruns no-ops; catch-up 7 days |
| `pilotRegisterUsage.<module>.count` | `people`, `activities`, `communication`, `payments` | `pilot_register` | integers | read-only, club scope; absent token = absent metrics |
| quiet spell start | `pilot_register` | operator e-mail `pilot_register.usage_quiet` (en/pl template) | club name, slug, status, last staff sign-in day, link | `idempotencyKey` `usage-quiet:<clubOrg>:<quietSince>`; counted + production only; unset address skipped and logged |
| `club_core.club.deleted` | `club_core` | existing `pilot_register` subscriber | also deletes the club's usage rows | idempotent |
| `pilot_register.usage.quiet_started`, `.quiet_ended` | `pilot_register` | none yet | — | persistent; ids and day only |

## Security, Privacy, and Compliance

- **Authorization:** the routes and pages require `pilot_register.view`, held only by the `operator` role of the operator tenant; the routes refuse any other tenant's session with 403; club roles and superadmin hold no `pilot_register.*` feature (TEST-US03).
- **Tenant isolation (D-034):** a contributor runs only in the club scope handed to it by that club's job; its return type is a map of known metric keys to integers, validated by `pilot_register` (unknown keys, non-integers or negatives are dropped and logged). `inventory/pilot_register.json` lists the new routes as `exempt` with the register's reason ("operator scope, no club role has the feature; TEST-US03 proves 403"). `ISSUE-628-cross-club-isolation` runs them.
- **Data minimisation:** the usage table has no column for a person, a name, a text or an amount. The contributors count rows; they never return ids. The operator e-mail names the club only. A unit test of `lib/usage-metrics.ts` fixes the catalogue; a static check in the unit tests asserts that no file under `pilot_register/` imports another module's `data/entities` (TEST-US06).
- **Small numbers:** a count of 1 in a small group could point at a person for someone who knows the club. Counts are per club, not per group or section, and the operator already holds the club's active-player count; accepted (Q-US14).
- **Sensitive data:** none stored. Retention per REQ-US10; the register's own retention stays in the owner's lawyer batch (Q-PR09).
- **Audit:** usage commands log in the operator scope with the system actor; reads are not audited (no personal data).
- **Abuse and failure modes:** an unset operator scope fails closed (503, no-op); a contributor that throws costs only its own metrics that day; a staging copy of production data never e-mails (production check).

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-US01 | integration (job) | operator scope; a counted club with a club administrator, a coach, two guardians (one with two children), an adult participant with an own account; sessions yesterday (2 planned, 1 done, 1 cancelled), one club event, staff and family messages, 3 charges and 2 payments; runner allow flag | sign in some of the users; run the daily job with the clock on the next day; run it again | one row per catalogue key with the expected integers (a guardian of two counted once; a person with two roles counted in each and once in `.any`); rerun writes nothing; no row holds anything but key and integer | REQ-US01, REQ-US02 |
| TEST-US02 | integration (job) | two clubs A and B with different records | run both clubs' jobs | A's rows reflect only A's records and B's only B's; switching `communication` off (token absent) leaves its metrics absent, not 0 | REQ-US01, REQ-US11 |
| TEST-US03 | security | club A administrator, club B administrator, operator, superadmin | each calls every new route and opens every new page | operator 200; club roles and superadmin 403; inventory probes pass | REQ-US11 |
| TEST-US04 | integration (API + UI) | three counted clubs (pilot, paid, deciding) with seeded usage rows; one not counted club | open the list, filter by status, search, open "Not counted", open the comparison for 30 days and for a month, open a club detail with day/week/month | list values, trends and medians as computed by the pure functions; the not counted club only in its tab; charts render with gaps for absent days; desktop and 375 px, en/pl, light/dark | REQ-US03, REQ-US04, REQ-US05, REQ-US06, REQ-US12 |
| TEST-US05 | integration (job + e-mail) | counted `pilot` club whose staff last signed in 13 days ago; a not counted club in the same state | run the job on days 14, 15; sign in as the coach; run again; let it go quiet again | flag set on day 14, one e-mail, none on day 15; flag cleared after the sign-in; a second spell sends one new e-mail; the not counted club never flagged or e-mailed; with `VEREINO_OPERATOR_EMAIL` unset the flag shows and the skip is logged | REQ-US07 |
| TEST-US06 | integration (CSV) + unit | register rows: paid from March, paid from May, pilot, not counted; snapshots for April | download April as CSV and JSON; ask for next month | one line per counted club, `billable` yes only for the March club, snapshot columns filled, not counted club absent; future month 400 | REQ-US08 |
| TEST-US07 | integration (CLI + subscriber) | two clubs with 120 days of records | `usage-backfill --days 90` twice; `usage-status`; delete one club with `club_core delete-club`; run the job with the clock 25 months later | 90 days of event metrics, no sign-in metrics before the first run; second backfill writes nothing; deleted club's usage rows gone, register row and snapshots kept; rows older than 24 months pruned | REQ-US09, REQ-US10 |
| unit | `pilot_register/lib/usage-metrics.ts`, `usage-periods.ts`, `usage-trend.ts`, `usage-quiet.ts`, `billing-basis.ts`; the contributors' pure helpers in their modules' `lib/` | 100 % lines/branches/functions: catalogue validation, week/month folding, trend thresholds, quiet start/end, threshold parsing, CSV escaping, `billable`; a static import check (no `pilot_register` file imports another module's entities) | — | — | REQ-US02, REQ-US04, REQ-US07, REQ-US08, REQ-US11 |

Integration test ids for the runner: `ISSUE-<story>-usage-*` per build story, one id per run.

## Implementation Phases

Ask First before phase 1 (Q-US01, Q-US02, Q-US03, Q-US13): the new table and the two columns (one additive `pilot_register` migration per phase where they appear), the wording of the two `AGENTS.md` exception entries, the feature choice and confirming that no chart dependency is added.

### Phase 1 — Daily counts and the usage list (story E45-S02)

- **Depends on:** this spec Ready; Q-US01…Q-US08 answered
- **Outcome:** every club's daily counts are stored; the operator sees the list with trends and the "Not counted" tab.
- **Why this order / value delivered:** the counts are everything else's input; the list alone already shows a quiet club.
- **Deliverables:** `pilot_register_usage_days` + migration; the contract type in `@vereino/core`; the four contributors with their pure helpers and unit tests; the usage step in the daily job; `lib/usage-metrics.ts`, `usage-periods.ts`, `usage-trend.ts`; `GET /api/pilot_register/usage/clubs`; page `/backend/operator/usage`; menu item; i18n; club tables list; isolation inventory + seed; `AGENTS.md` exception wording.
- **Independent slices / estimated commits:** (a) table + contract + pure libs; (b) contributors (one commit per module); (c) job step; (d) route + page; (e) inventory + tests.
- **Requirements closed:** REQ-US01, REQ-US02, REQ-US03 (without the quiet flag), REQ-US06, REQ-US11, REQ-US12 (list)
- **Tests:** TEST-US01, TEST-US02, TEST-US03, TEST-US04 (list part), unit
- **Validation:** `yarn generate`, `yarn db:generate` (reviewed, never applied to a real database), `yarn verify`, `yarn test:integration:vereino --filter <id>` per test
- **Exit gate:** after one nightly run every live club has a row per metric; the list shows them at desktop and 375 px, en/pl; club roles get 403.

### Phase 2 — Club detail, comparison and the quiet flag (story E45-S03)

- **Depends on:** phase 1; Q-US09, Q-US10
- **Outcome:** charts per club, the comparison by status, the quiet flag and its e-mail.
- **Deliverables:** `usage/clubs/{pilotId}` and `usage/summary` routes, the two pages with the platform charts, `quiet_since` / `quiet_notified_at` + migration, `lib/usage-quiet.ts`, the e-mail template en/pl, the quiet events, `usage-status` CLI, the link from the register detail.
- **Requirements closed:** REQ-US03 (quiet flag), REQ-US04, REQ-US05, REQ-US07, REQ-US12 (detail)
- **Tests:** TEST-US04 (rest), TEST-US05, unit
- **Exit gate:** a seeded quiet club is flagged once and e-mailed once; charts and comparison render with gaps, en/pl, light/dark, 375 px.

### Phase 3 — Billing basis CSV, backfill and retention (story E45-S04)

- **Depends on:** phase 1; Q-US11, Q-US12
- **Outcome:** the monthly CSV; existing clubs get 90 days of history; rows are pruned and deleted with a club.
- **Deliverables:** `billing-basis` route + dialog on the register list, `lib/billing-basis.ts`, `usage-backfill` CLI, pruning in the job, deletion in the `club_core.club.deleted` subscriber, `docs/ops/clubs.md` section (backfill after deploy, the CSV).
- **Requirements closed:** REQ-US08, REQ-US09, REQ-US10
- **Tests:** TEST-US06, TEST-US07, unit
- **Exit gate:** the April CSV matches the register; a second backfill writes nothing; a deleted club leaves no usage rows.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-US01 | J-US01 | `pilot_register_usage_days`, daily job usage step, contributors | 1 | TEST-US01, TEST-US02 | US-AC-01 |
| REQ-US02 | — | metric catalogue, `lib/usage-metrics.ts` | 1 | TEST-US01, unit | US-AC-02 |
| REQ-US03 | `/backend/operator/usage` | `GET …/usage/clubs` | 1, 2 | TEST-US04, TEST-US05 | US-AC-03 |
| REQ-US04 | J-US03, `/backend/operator/usage/summary` | `GET …/usage/summary` | 2 | TEST-US04, unit | US-AC-04 |
| REQ-US05 | J-US01 step 3, `/backend/operator/usage/[pilotId]` | `GET …/usage/clubs/{pilotId}` | 2 | TEST-US04 | US-AC-05 |
| REQ-US06 | "Not counted" tab | `counted` filter | 1 | TEST-US04, TEST-US05 | US-AC-06 |
| REQ-US07 | J-US02 | `quiet_since`, e-mail, events | 2 | TEST-US05, unit | US-AC-07 |
| REQ-US08 | J-US04, register list dialog | `GET …/billing-basis` | 3 | TEST-US06, unit | US-AC-08 |
| REQ-US09 | J-US05 | `usage-backfill` | 3 | TEST-US07 | US-AC-09 |
| REQ-US10 | — | pruning, `club_core.club.deleted` | 3 | TEST-US07 | US-AC-10 |
| REQ-US11 | — | inventory, contributor contract, static import check | 1 | TEST-US02, TEST-US03, unit | US-AC-11 |
| REQ-US12 | list and detail at 375 px | — | 1, 2 | TEST-US04 | US-AC-12 |

## Rollout, Migration, and Rollback

- Migrations: phase 1 adds `pilot_register_usage_days`; phase 2 adds `quiet_since`, `quiet_notified_at` to `pilot_register_pilots`. Generated with `yarn db:generate`, reviewed, applied only after the owner's yes (Ask First). Additive.
- After the phase 3 deploy: `yarn mercato pilot_register usage-backfill --days 90` once per instance; set `VEREINO_USAGE_QUIET_DAYS` only to change the default 14.
- Rollback: unregister the contributors or revert the step; the table stays unused; the earlier job steps are unaffected. No club data changes at any point.
- Observability: `pilot_register usage-status`; job problems in `foundation club-jobs status`.

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| A contributor returns more than counts | isolation breach (D-034) | integer-only contract validated on write; no id column; code review; TEST-US02 | low |
| The usage step slows the daily job | reminders late | step last and bounded (one count query per metric group); fallback: a separate job key (DD-US04) | low |
| Sign-in history cannot be rebuilt | gaps after a missed run or before launch | gaps shown as gaps; record-based metrics catch up 7 days | accepted |
| `last_login_at` counts a sign-in at another club for a linked guardian account (E39) | a guardian counted in two clubs | each club has its own user row (one tenant per club); the count is per club user | none |
| Metric definitions disputed | wrong conclusions | catalogue fixed in this spec and shown as tooltips; immutable rows | accepted |
| Quiet e-mail on staging | noise | counted + production only | none |
| Table growth | storage | ~16 000 rows per club per year, 24-month pruning | low |

## Acceptance Criteria

- [ ] **US-AC-01** — After a nightly run, every live club has one row per catalogue metric for the previous club day, computed in the club's scope; reruns write nothing.
- [ ] **US-AC-02** — No stored row or e-mail holds a person's id, name, free text or an amount of money.
- [ ] **US-AC-03** — The operator's list shows status, last staff sign-in, 7-day active accounts with trend, sessions held and with attendance, and the quiet flag, filtered by status and searchable.
- [ ] **US-AC-04** — The comparison shows, per register status, the number of clubs and the medians of the headline metrics for 7 days, 30 days or a month.
- [ ] **US-AC-05** — The club detail shows charts per day, week and month for every metric, with gaps for absent data, and links to the register row.
- [ ] **US-AC-06** — Not counted clubs appear only in their own tab and never in the comparison or an e-mail.
- [ ] **US-AC-07** — A counted club without a coach or administrator sign-in for 14 days (or the configured threshold) is flagged, the operator gets one e-mail per quiet spell, and the flag clears at the next staff sign-in.
- [ ] **US-AC-08** — The billing basis CSV of a month lists every counted club with status, first paid month, agreed tier, snapshot tier, active players and `billable`, read only from the register.
- [ ] **US-AC-09** — `usage-backfill` fills 90 days of record-based metrics for existing clubs, idempotently.
- [ ] **US-AC-10** — Rows older than 24 months are pruned; a deleted club's usage rows are deleted with it.
- [ ] **US-AC-11** — Club roles and superadmin get 403 on every new route and page; club B's records never change club A's counts; the isolation inventory covers every route.
- [ ] **US-AC-12** — The list and the detail work at 375 px and on desktop, in en and pl, light and dark, with loading, empty, error and permission states.
- [ ] Every affected API and UI path has self-contained integration coverage and `yarn verify` passes.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md`, `.ai/guides/spec-delivery.md`, `om-spec-writing`, `SPEC-000-template.md`, the pilot register spec |
| Data models, APIs, events, UI, and tests are internally consistent | pass | traceability table |
| Every workflow completes end to end without a catch-all integration phase | pass | phases 1–3 are vertical slices |
| Platform-native reuse and extension points were chosen before custom code | pass | reuse map (club jobs, optional DI, dispatch, `DataTable`, platform charts, CSV pattern) |
| UI contracts identify references, canonical components, and theme/state coverage | pass | UI contracts table |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | phases |

Verdict: `Draft` — waiting for the answers to Q-US01…Q-US14 and the owner's yes on the Ask First items.

## Open Questions

Every question carries a recommended default. Items marked **Ask First** need the owner's explicit yes on the PR; the others may be decided by the default pass.

| ID | Question | Owner | Blocking? | Recommended default |
|---|---|---|---|---|
| Q-US01 | **Ask First (new table, migration).** Build the statistics inside the existing `pilot_register` module with one new table `pilot_register_usage_days` (phase 1) and two new columns on `pilot_register_pilots` (phase 2)? The alternative is a new module, which would need its own copy of the operator scope and register status. | Władek Kuć | phases 1, 2 | Yes: extend `pilot_register` (DD-US01); no new module |
| Q-US02 | Who may see the statistics: the existing `pilot_register.view` feature (every operator user), or a new feature `pilot_register.usage.view`? | Władek Kuć | phase 1 | Reuse `pilot_register.view`: there is one operator role and the statistics hold nothing more sensitive than the register |
| Q-US03 | **Ask First (`AGENTS.md` exception list).** Widen the two existing pilot register exception entries: the daily job also writes the club's usage rows in the operator scope, and the shell-only backfill gains `usage-backfill` over the same club list? No new kind of cross-scope read. | Władek Kuć | phase 1 | Yes, with the wording in *Users, Permissions, and Scope* |
| Q-US04 | The first version's metric set: the catalogue above (sign-ins 7/30 days by role and the account totals, sessions held / with attendance / cancelled, family attendance declarations, club events, staff and family messages, charges issued, payments recorded, plus the register's active players). Add, drop or rename any? | Władek Kuć | phase 1 | As listed. Left out on purpose: money amounts, per-section or per-group counts, page views |
| Q-US05 | Run the counts as the last step of the existing daily club job, or as a separate job? | Władek Kuć | phase 1 | Last step of `pilot_register:daily`, isolated (DD-US04); a separate job only if it slows the job |
| Q-US06 | Daily or monthly storage? | Władek Kuć | phase 1 | Daily rows, shown per day, week and month (DD-US03): monthly rows would show a quiet club a month late |
| Q-US07 | Should an adult participant with an own account count as its own role or together with guardians? | Władek Kuć | phase 1 | Its own role (`participant`), so "do parents use it" (A01) stays readable; `.any` counts everyone once |
| Q-US08 | Sign-ins from the platform's existing last sign-in time (`users.last_login_at`), or a new sign-in event recorded in each club? | Władek Kuć | phase 1 | The existing last sign-in time (DD-US05): exact for "signed in during the last N days", no new data; missed days cannot be rebuilt and show as gaps |
| Q-US09 | The "gone quiet" threshold and rule: no sign-in by a coach or club administrator for N days, for counted clubs whose pilot has started? | Władek Kuć | phase 2 | 14 days, configurable with `VEREINO_USAGE_QUIET_DAYS` (1–90) |
| Q-US10 | The quiet e-mail: one per quiet spell to `VEREINO_OPERATOR_EMAIL`, nothing to the club? Or a weekly digest of all quiet clubs? | Władek Kuć | phase 2 | One e-mail per spell, the operator only; never an e-mail to the club |
| Q-US11 | How long are usage rows kept, and what happens when a club leaves? | Władek Kuć | phase 3 | 24 months rolling; deleted at once when the club is deleted (the register row and its monthly snapshots stay as the billing record) |
| Q-US12 | Billing basis CSV: which clubs and columns, and the file format? | Władek Kuć | phase 3 | Every counted, live club; columns `club_name, club_slug, status, first_paid_month, agreed_tier, snapshot_tier, active_players, billable`; UTF-8 with comma separators and fixed English headers, as the facilities billing CSV |
| Q-US13 | **Ask First (dependency).** Draw the charts with the platform's `LineChart` / `BarChart` (`@open-mercato/ui/backend/charts`, already installed), with no new chart dependency? If the build finds them unusable, it stops and asks before adding one. | Władek Kuć | phase 2 | Yes: platform charts, no new dependency |
| Q-US14 | Counts are per club only (no per-group or per-section breakdown), so a very small club's numbers stay coarse. Is that enough for the operator, or does he want sections? | Władek Kuć | no | Per club only: a section breakdown narrows counts towards single people |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-09-vereino-operator-usage-statistics/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row). Never add rows to this section.
