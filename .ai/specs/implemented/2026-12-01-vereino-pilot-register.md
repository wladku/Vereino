# Pilot register for the operator: start, end, decision and first paid month per club

**Date**: 2026-12-01
**Status**: Implemented — phases 1–4 landed (#993, #994, #995, #1027); Q-PR01…Q-PR08, Q-PR10 and Q-PR11 decided by default 2026-12-01 (`## Default applied` on #984), Q-PR09 decided by the owner on #983, 2026-12-02 (lapse rule behind an operator switch, off by default)

> Related: #984 (this story, E34-S01), epic #983, decision D-048 (`research/decisions/D-048-pilot-register-for-the-operator.md`, PR #982), D-034 (cross-club isolation, `ISSUE-628-cross-club-isolation`), D-047 and the VPS spec (`2026-11-29-vereino-own-vps.md`, DD-H08 `VEREINO_ENVIRONMENT`), D29 (the club administrator works in the panel), the many-clubs spec (`2026-11-22-vereino-many-clubs-one-instance.md`: one tenant per club, the operator, `foundation_club_jobs`, DD-M07), the training outlines spec (`2026-11-23-vereino-training-outlines-and-medical-expiry.md`, DD-O10: a configured library tenant outside every club). Code read: `club_core/services/club-onboarding.ts` (`createClub`, event `club_core.club.created`), `club_core/data/entities.ts` (`ClubSettings`: `default_locale`, `timezone`, `public_slug`, offboarding dates), `club_core/data/queries.ts` (`lookupClubForOffboarding`), `club_core/widgets/injection/offboarding-banner/*` (spot `backend:layout:top`), `club_core/backend/club/settings/page.tsx`, `groups/data/entities.ts` (`GroupMembership`: `role`, `valid_from`, `valid_to`), `groups/lib/groups-rules.ts` (`MEMBERSHIP_ROLES`), `foundation/services/club-jobs.ts`, `foundation/lib/club-job-due.ts` (`dailyAt` / `everyMinutes` only, `nextDueAt` capped at the next daily run), `foundation/services/dispatch.ts`, `foundation/services/localized.ts` (`localeForPerson`), `facilities/services/directory.ts` (`clubAdminPersonIds`), `foundation/services/accounts.ts` (`sendAccountInvitation`), `training/services/library.ts` (`VEREINO_LIBRARY_*`), `packages/app/scripts/vereino-boot-env.mjs` (`VEREINO_ENVIRONMENT`), the isolation probe kinds in `packages/app/.ai/qa/tests/_fixtures/isolation/probe.ts`. Identifiers: decisions `DD-PR01…`, requirements `REQ-PR01…`, journeys `J-PR01…`, tests `TEST-PR01…`, acceptance `PR-AC-01…`, questions `Q-PR01…`.

## TLDR

Every club joins Vereino through a free pilot of 3 months (6 for clubs promised earlier), then decides and pays a monthly fee by a size tier from the first day of the next full month (D-048). Nothing in the app records these dates today. This spec adds a **pilot register** kept by the operator in a scope outside every club: one row per club with the start date (captured at the club administrator's first sign-in on production), length, computed end date, status (pilot, deciding, paid, ended), first paid month, size tier, "price guaranteed until", a note and an audited history. A daily per-club job stores, once a month, the club's **count of active players** (one number, no personal data) and the tier that follows from operator-set thresholds, and sends **reminders** 30 and 7 days before the end to the club administrator (in the panel, by e-mail, in the club's language, with a "deciding" banner) and to the operator by e-mail. The operator works in an operator-only list and detail (a dedicated `operator` role in the operator tenant, not a superadmin); the club administrator sees the end date and first paid month read-only in the club settings. The **lapse rule** (phase 4, Q-PR09 decided on #983, 2026-12-02) — 14 days of grace, then read-only access for the administrator and none for guardians and coaches, 90 days in which the administrator can export the club's data, then the club is listed "do usunięcia" — is built **behind an operator switch that is off by default**; while it is off, `no_decision` stays a display status. **Deletion is never automatic:** only the operator deletes a club, per club, through the existing `club_core delete-club` command with a dry run first. The switch stays off until the owner's single lawyer consultation.

## Problem Statement

- The pilot dates and the first paid month are promises to each club (D-048). Today they live in the owner's memory and in chat; with several clubs on one instance (many-clubs spec) that does not scale and a promise can be missed.
- The operator has no web surface at all: every operator task is a shell command (many-clubs spec, *Users, Permissions*), and no command lists the clubs with their dates.
- The fee depends on the club's size, but nobody counts active players consistently, and the operator must not read club members' data to count them (D-034, data minimisation).
- The club administrator is not told when the free period ends or what happens next, so the decision comes late or not at all.
- Staging clubs with example data (VPS spec, DD-H08) must never start a pilot or receive a reminder.

## Overview and Success Measures

- **Primary outcome:** for every production club, the operator knows the end date, status and first paid month without asking anyone; no club reaches its pilot end without both reminders sent (target: 100 % of production clubs, measured from the register's reminder timestamps).
- **Leading indicators:** share of production clubs with a captured start date within 1 day of their administrator's first sign-in; share of clubs that reach `paid` or `ended` before their end date; monthly snapshots stored for every counted club on the first days of the month.
- **Baseline:** 0 — there is no register; dates are kept by hand.
- **Market / product reference:** SaaS trial management in billing tools (Stripe Billing trials, Chargebee trial reminders, Lemon Squeezy) — a trial end date, reminder e-mails a few days before, a "trial ends in N days" banner, and a manual or automatic conversion. Adopted: computed end date, two reminders, an in-app banner, the operator converts by hand. Rejected: automatic charging, card capture and dunning (no company and no payment gateway yet, D-048 §6); per-seat metering in real time (one monthly count is enough for a tier).

## Goals

- **REQ-PR01** — The register holds one row per club in the operator scope, created when the club is created, with start date, length (default 3 months), computed end date, status, first paid month, size tier, "price guaranteed until" and a note; no row lives inside a club's organization.
- **REQ-PR02** — The start date is recorded automatically at the club administrator's first sign-in on a production instance; the operator can change it with a reason.
- **REQ-PR03** — Clubs created on an instance that is not production (staging, local, integration runs) are in the register but marked **not counted**; they get no start date capture, no snapshot and no reminder unless the operator marks them counted with a reason.
- **REQ-PR04** — The operator sees a list of clubs with status, end date, days left, latest count and tier, filtered by "ending in 30 days" and "deciding", and a club detail with the history of changes.
- **REQ-PR05** — The operator can mark a club as paid from a month, extend the pilot with a reason, mark it as ended, and edit start date, length, first paid month and note with a reason; every change is in the audit log.
- **REQ-PR06** — On the first days of each month a job stores each counted club's number of active players of the previous month and the size tier that follows from the operator's thresholds; only the number leaves the club.
- **REQ-PR07** — The operator maintains the size tiers (label and minimum number of active players); prices are not stored.
- **REQ-PR08** — 30 and 7 days before the end, while no decision is recorded, the club administrators receive an in-app notification and an e-mail in the club's language saying when the pilot ends, what to decide and whom to contact; the operator receives an e-mail; each reminder is sent once per end date.
- **REQ-PR09** — While the club is deciding or past its end without a decision, the club administrator sees a banner in the panel with the end date and the contact.
- **REQ-PR10** — The club administrator sees the pilot end date and the first paid month read-only in the club settings.
- **REQ-PR11** — A club past its end date with no decision shows the placeholder status `no_decision` to the operator and the administrator; nothing is restricted, made read-only or deleted.
- **REQ-PR12** — The lapse rule (Q-PR09, phase 4; owner decision on #983, 2026-12-02) works only while the operator switch `VEREINO_PILOT_LAPSE_RULE=on` is set on a production instance (off by default; off = REQ-PR11 behaviour). With it on, a counted club with no decision after its end gets 14 days of grace (banner + e-mail), then 90 days in which the club administrator has read-only access and can export the club's data while guardians, participants and coaches have no access (a clear Polish message, phone first) except to their data-subject rights — their own data, consents (their own and their wards') and leaving or erasure requests (#1233) — and the club's sessionless public forms take no new person's data (403 `club_unavailable`, #1233), then it appears on the operator's "do usunięcia" list. Nothing is deleted automatically: deletion runs only through the explicit per-club operator command with a dry run first and a confirmation flag. The club administrators and the operator get one e-mail at the grace start, at the read-only start, and 30 and 7 days before the deletion date. Marking the club paid, moving it back to deciding or extending it at any point stops the rule and restores full access; every step is in the audit log.

## Non-goals

- Collecting money, payment gateways for the operator, issuing invoices, the KSeF integration (no company yet, D-048 §6).
- Prices or amounts in this repository: a tier is a label and a threshold.
- Any restriction, read-only mode, export deadline or deletion of a club's data **while the lapse switch is off** (the default), and any automatic deletion at all (REQ-PR12). Turning the switch on in any environment is the operator's act after the owner's lawyer consultation, not part of a build story.
- A self-service decision flow for the club administrator (choose a tier, accept terms, pay): the administrator contacts the operator; the operator records the decision.
- Creating or deleting clubs from the web: club creation and offboarding stay shell commands (many-clubs spec).
- Counting anything other than active players (no counts of coaches, guardians, sessions or money).

## Proposed Solution

1. **A new operator module** (proposed id `pilot_register`, Ask First, Q-PR01) owns the register, the tier thresholds and the monthly snapshots. Its rows live in a configured **operator scope** — a dedicated operator tenant and organization named by `VEREINO_OPERATOR_TENANT_ID` and `VEREINO_OPERATOR_ORGANIZATION_ID`, like the training library tenant (DD-O10) — never in a club's organization (Q-PR02). A shell command `pilot_register init-operator-scope` creates that tenant through the platform's tenant setup (so it has its own encryption key) and prints the ids to put in the environment; without them the module does nothing and its operator pages show a configuration error.
2. **Rows are created per club.** A subscriber of `club_core.club.created` creates the club's register row (status `awaiting_activation`, length 3 months, `counted` true only when `VEREINO_ENVIRONMENT=production`). A shell command `pilot_register backfill` creates the missing rows for clubs that existed before the module (through the clubs list of `foundation_club_jobs`, the DD-M07 key), idempotent.
3. **The start is captured at activation.** A subscriber of the platform event `auth.login.success` checks, in the signing-in user's own club scope, that the user holds `club_admin` and that the club's row is counted and still `awaiting_activation`; it then sets the start date to that day in the club's time zone and the status to `pilot`. The operator can set or change the start date with a reason, which covers a club whose agreement was signed later than its first sign-in (Q-PR04).
4. **Dates are pure functions** (`pilot_register/lib/pilot-dates.ts`, 100 % unit coverage): end = start + length months − 1 day (calendar months, clamped to the month's last day); first paid month = the first day of the month after the end's month, unless the operator sets another first day of a month; price guaranteed until = the last day of the 12th month counted from the first paid month.
5. **One daily club job** `pilot_register:daily` (`dailyAt 02:30`, club time zone; the club-jobs engine has no monthly kind, so the job is idempotent and catches up a missed day) does three things in order, for a counted club only:
   - if no snapshot exists for the previous calendar month, it asks the `groups` module for one number through the optional DI service `groupsActiveParticipantCount` and stores it with the tier that follows from the thresholds;
   - it moves `pilot` to `deciding` from 30 days before the end, and `pilot` or `deciding` to the placeholder `no_decision` from the day after the end;
   - it sends a due reminder (30 or 7 days before the end) once, recording the sent time on the row.
6. **Operator screens** under `/backend/operator/pilots` (list, detail with history, tier settings), behind features `pilot_register.view` and `pilot_register.manage`. They are granted only to a dedicated role `operator` that exists only in the operator tenant (created by `init-operator-scope`); the module declares no `defaultRoleFeatures` for any club role and sets `includeSuperadminRole: false`, so neither a club role nor a platform superadmin — who can switch into any club and read children's records — is the operator's working account (Q-PR03).
7. **The club administrator's view** is one read route in the club's own scope, `GET /api/pilot_register/club-status`, used by a read-only section in the club settings and by the banner on `backend:layout:top` (the offboarding banner's spot and pattern).
8. **Lapse rule (phase 4, Q-PR09 decided on #983, 2026-12-02).** Phases 1–3 ship only the display status `no_decision` and its banner. Phase 4 adds, behind the operator switch `VEREINO_PILOT_LAPSE_RULE` (env, `on` enables it; unset or anything else = off; acts only on a production instance or with the integration runner's allow flag, as every other register step), a **lapse stage** on the row, advanced by the daily job:
   - **grace** — starts on the first daily run with the switch on for a counted `no_decision` club, never before the day after the end (so turning the switch on never shortens a club's notice retroactively); 14 days; banner and e-mail; no restriction;
   - **read_only** — 90 days from grace start + 14 days. The job asks `club_core` for the existing offboarding notice through its command `club_core.clubs.offboard` with `noticeDays: 90` in the club's scope, which lets the club administrator export the club (`/api/club_core/offboarding/export`, the existing self-service export) and makes `delete-club` possible only after the 90 days. Two guards of `pilot_register`, registered through UMES and effective only while the switch is on and the stage is `read_only` or `due_for_deletion`: a global command interceptor refuses every write command in that club's scope with 403 `club_read_only` (allow-list: sign-in and session commands, `club_core.clubs.export_request`, and `pilot_register.*`); an access guard on the club's API routes and `/club` pages refuses every request of a user without the `club_admin` grant with 403 `club_access_lapsed` and a Polish message page ("Pilot klubu zakończył się…", contact), phone first. The build story confirms both seams against the installed interceptor contracts (`.ai/guides/extensions.md`) and stops and asks if a write or read path cannot be covered. **Data-subject rights stay open in every lapse stage** (#1233, security report M-1; GDPR art. 7(3), 16, 17): the interceptor never refuses consent withdrawal (own, a guardian's for a ward, the administrator's on a person's behalf, a photo removal), correction (`people.persons.update_self`, `people.persons.update`) or leaving and erasure (departure requests filed, withdrawn or recorded, `people.persons.depart`, `people.persons.anonymize`, erasing an applicant or an entrant) — `DATA_SUBJECT_RIGHTS_COMMANDS` in `lib/lapse.ts`; a user without `club_admin` keeps the member routes of those rights (`/api/people/me`, `/me/consents`, a ward's `/me/consents/{personId}/image-history`, `/me/departure-requests`, `/guardianships/{id}/consents`) and the pages `/club/profile`, `/club/wards/{personId}` (the guardian's consents for a ward: regulations, image, trips, medical) and `/club/profile/leave`, linked from the message page (the profile lists the wards). **Sessionless public intakes answer "club unavailable"** (#1233, security report M-2; the report's recommendation): section applications and their confirmation, open event entries and their confirmation, and facility rental requests and their verification call the optional service `pilotRegisterPublicIntake` (registered only while the switch is on) once they have narrowed to the club, and a club that is read-only or due for deletion answers 403 `club_unavailable` (the forms show their closed state, the confirmation links a "club unavailable" message) instead of taking a new person's data; the check is the foundation helper `assertClubTakesPublicData`, shared by the three modules. A personal invitation link still activates an account the administrator created before the lapse (no new person's data), and the activated user then sees the message page — **owner decision 2026-12-06 (#1255 review, "Zostawić i zapisać")**: invitation starts stay open in a lapsed club, because they serve accounts created before the lapse and add no new person. A payment order link (`/api/payments/order-links/{token}/orders` and its `/orders/{id}/cancel`) is refused the same way (#1282, default applied 2026-12-07): placing, changing or cancelling an order from a link calls `assertClubTakesPublicData` before its transaction and answers 403 `club_unavailable`, and the link page says the club takes no orders; the guardian's orders in the app are refused by the interceptor as any other write;
   - **due_for_deletion** — from the end of the 90 days; the club stays read-only and appears on the operator list filter "Do usunięcia" and in `pilot_register lapse-status`. Nothing is deleted: the operator runs `yarn mercato club_core delete-club --slug <slug> --dry-run` (lists what would be deleted per module), then the real run with `--confirm <slug>`; the existing `club_core.club.deleted` subscriber then ends the row.
   - **stop** — `mark-paid`, `extend` or the operator's status correction to `deciding` clears the lapse stage, cancels the offboarding notice (`club_core.clubs.offboard` with `cancel`) and restores full access at once; turning the switch off makes both guards inert at once and stops the job from advancing stages (stored stages stay for the record and resume when the switch is turned on again).

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| DD-PR01 A separate operator scope (configured tenant + organization) | D-048: the register is outside every club's data; a club role can never reach it through scope; same proven shape as the training library (DD-O10) | rows in each club's organization with an operator-only feature | a club administrator's scope would contain the row; an export or deletion of the club would carry or destroy the operator's record of what was promised |
| DD-PR02 New module `pilot_register` | one invariant (the pilot promise and its money-relevant dates) with its own lifecycle and operator-only surfaces; `club_core` is club-scoped | put it in `club_core` or `foundation` | `club_core` is the club's own data; `foundation` holds shared primitives, not a business register |
| DD-PR03 Start at the club administrator's first sign-in on production, editable with a reason | D-048 §2: the pilot starts at the administrator's production activation; the first sign-in is the earliest observable activation, needs no new flow | operator types every start date by hand | forgettable; the promise depends on someone remembering |
| DD-PR04 `counted` flag from `VEREINO_ENVIRONMENT=production` at row creation | the instance already knows it (DD-H08); staging and test clubs stay visible but inert | no rows outside production | integration tests and staging could not exercise the register at all |
| DD-PR05 One daily idempotent club job instead of a monthly schedule | the club-jobs engine supports only `dailyAt` and `everyMinutes`, and a daily catch-up survives a missed run; the sweep spreads clubs (DD-M07) | a monthly system-scope cron over all clubs | a new system-scope sweep and no per-club retry |
| DD-PR06 The count crosses through a DI service that returns one integer | only the number leaves the club; `groups` keeps its query and its index | the register reads `groups_memberships` itself | a cross-module ORM read and personal data in reach of operator code |
| DD-PR07 Reminder idempotency on the row (`reminder_30_sent_at`, `reminder_7_sent_at`) plus the dispatch `idempotencyKey` `pilot:<org>:<end>:<days>` | each reminder once per end date; an extension resets them | a reminders table | more schema for two timestamps |
| DD-PR08 The administrator decides by contacting the operator; the operator records the decision | no company, no terms of sale, no payment yet (D-048 §6) | a decision button for the administrator | would imply a contract the company cannot make yet |
| DD-PR10 The operator is a dedicated `operator` role in the operator tenant, not a superadmin | the operator's account then holds only the register and cannot open any club's data (data minimisation, D-034); the club management spec keeps Vereino features away from superadmin | a superadmin account | it has every feature and can switch into any club |
| DD-PR09 `no_decision` is a display status with no access effect while the lapse switch is off; the lapse rule is built behind that switch, off by default (owner decision on #983, 2026-12-02, supersedes the first draft's "build only after the lawyer") | the owner collects all legal questions and consults the lawyer once, at the end; the switch keeps every club untouched until then | build only after the lawyer approves (the first draft) | blocks a finished feature on one consultation; the switch gives the same protection |
| DD-PR11 Deletion is never automatic; the lapse rule reuses `club_core`'s offboarding notice, export and `delete-club` (dry run + `--confirm`) | one tested deletion path with key destruction and the table catalogue; the club administrator's export already exists | a deletion step in the daily job; a second export | an irreversible act without a human; two deletion paths to keep in step |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Operator scope | the tenant and organization named by `VEREINO_OPERATOR_TENANT_ID` / `VEREINO_OPERATOR_ORGANIZATION_ID`; holds every register row, tier and snapshot | env + `pilot_register` tables | unset or unknown ids: the module's subscribers and job log a `configuration_missing` problem and do nothing; operator pages show a configuration error |
| Production instance | `VEREINO_ENVIRONMENT` equals `production` (one helper `isProductionInstance()` in `pilot_register/lib`), read when the row is created **and again before every start capture, snapshot, status move and dispatch**; `VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION=1` (set only by the integration runner, refused by the boot check on staging and production hosts) lets counted rows act outside production | env (VPS spec DD-H08) | any other value or unset: new rows `counted = false`, and nothing acts even on a row marked counted (a staging copy of the production database e-mails nobody) |
| Counted | the row takes part in start capture, snapshots, status moves and reminders | `pilot_register_pilots.counted` | not counted rows are shown in the list only with the "Show not counted" filter |
| Status | `awaiting_activation` → `pilot` → `deciding` → `paid` or `ended`; `no_decision` (placeholder, REQ-PR11) after the end without a decision | `pilot_register_pilots.status` | invalid transition: 409 `invalid_transition` |
| Start date | local calendar date (club time zone) of the first sign-in of a `club_admin` of a counted club, or the operator's date | row | set once automatically; only the operator changes it later, with a reason |
| Length | whole months, 1–36, default 3; 6 for clubs promised earlier (set by the operator); extensions add to it | row | outside 1–36: 400 |
| End date | the day before the same day of the month `length` months after the start; when that day does not exist in the target month, the target month's last day; e.g. start 2027-01-15, 3 months → 2027-04-14; start 2027-01-28, 1 month → 2027-02-27; start 2027-01-29, 30 or 31, 1 month → 2027-02-28 | `lib/pilot-dates.ts` | no start date: no end date, no reminders |
| Deciding | from `end − 30 days` until a decision, while the status is `pilot` | daily job; the operator may also set it through Edit (status correction) | — |
| First paid month | the first day of the month after the end date's month (end 2027-04-14 → 2027-05-01; end 2027-03-31 → 2027-04-01), unless the operator sets another first day of a month on or after the start | row (`first_paid_month`, null until computed or set) | not a first day of a month: 400 |
| Price guaranteed until | last day of the 12th month counted from the first paid month (2027-05-01 → 2028-04-30) | computed, shown, not stored | — |
| Active players of a month | distinct people with at least one `participant` group membership whose `valid_from ≤ last day` and (`valid_to` null or `valid_to ≥ first day`) of the month, in groups not deleted; a person in several groups counts once; adults and children count alike; coaches and assistants do not count (Q-PR06) | `groups` via `groupsActiveParticipantCount` | `groups` absent or failing: no snapshot that day, a job problem is recorded, retried the next day |
| Snapshot | (club, month, count, tier label, taken at) — one per club and month, immutable | `pilot_register_snapshots` | unique (pilot, month); a second insert is a no-op |
| Size tier | the tier with the highest `min_active_players` ≤ the count; no tier defined → none | `pilot_register_tiers` | thresholds changed later do not rewrite stored snapshots; the list shows the snapshot's tier |
| Agreed tier | the tier label the club pays by, recorded by the operator when marking it paid (proposed: the latest snapshot's tier); the price guarantee applies to it for 12 months whatever later snapshots show | row `agreed_tier_label` | required by mark-paid; editable with a reason |
| Extension | adds whole months; when the end has already passed, the extension counts from today (`length` is recomputed so the new end is today + months − 1 day) | extend command | a resulting length above 36: 400 |
| Lapse switch | `VEREINO_PILOT_LAPSE_RULE=on` in the environment (helper `isLapseRuleEnabled()` in `pilot_register/lib`, read on every job run and every guard check); default off | env | off: no stage advances, both guards inert, `no_decision` is display only |
| Lapse stage | `grace` (14 days from `lapse_started_on`), `read_only` (the next 90 days), `due_for_deletion` (after them); dates are pure functions of `lapse_started_on` (`lib/lapse.ts`) | `pilot_register_pilots.lapse_stage`, `lapse_started_on` | only for a counted `no_decision` row; cleared by mark-paid, extend or a correction to `deciding` |
| Reminder | in-app + e-mail to every current `club_admin` of the club in the club's language (`ClubSettings.default_locale`), and an e-mail to `VEREINO_OPERATOR_EMAIL`, at `end − 30` and `end − 7` days, only while the status is `pilot` or `deciding` | daily job | sent at most once per end date; a late job (catch-up) sends the 30-day reminder only while more than 7 days remain, the 7-day one while the end is not passed; never after `paid` or `ended` |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Operator | list, read, edit the register; tiers; history | a user of the operator tenant with the `operator` role; the operator scope comes from env, never from the request; a session of any other tenant gets 403 even with the feature | `pilot_register.view`, `pilot_register.manage` (new; granted only to the `operator` role; no `defaultRoleFeatures` for club roles; `includeSuperadminRole: false`) |
| Club administrator | read the own club's end date, first paid month, status, lapse stage and its dates and contact; receive reminders and lapse notices; see the banner; while the club is read-only (phase 4, switch on): read and export only | the caller's own tenant + organization; the route narrows to the row whose `club_organization_id` equals it | `club_core.manage` (existing) |
| Any other club role | nothing in the register; while the club is read-only (phase 4, switch on): no access to the club, a message page instead | — | — |
| Operator in the shell | `init-operator-scope`, `backfill`, `status`, `lapse-status` (phase 4); deletion of a lapsed club through `club_core delete-club --dry-run` / `--confirm <slug>` | shell access is the gate (many-clubs spec) | none |

Trusted scope: the club side always comes from the authenticated session (club status route) or from the club job's own scope (daily job) or the event's scope (subscribers). The operator scope comes only from the environment. **System-scope / cross-scope operations, exhaustively** (each is a new entry of the `AGENTS.md` exception list, Ask First, Q-PR02):

1. `pilotRegister` service (`pilot_register/services/register.ts`) reads and writes rows in the operator scope only, from (a) the operator routes, (b) the two subscribers and the daily job running in one club's scope, which may touch only the row whose `club_organization_id` is that club, and (c) the club status route, the same narrowing.
2. `pilot_register backfill` (shell only) lists clubs through the existing DD-M07 key (`foundation_club_jobs` club ids and scope) and creates missing rows.

No operator code reads any club table other than `club_core_club_settings` (name, slug, time zone, default locale of the club itself, read in that club's scope when the row is created or the job runs) and the one integer from `groups`.

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Register, tiers, snapshots | app-own | new `pilot_register` (Q-PR01) | — | DD-PR02 |
| Operator scope tenant | reuse | `auth` `setupInitialTenant`, `kms` | platform command path | own DEK for the encrypted note |
| Club identity (name, slug, time zone, locale) | reuse | `club_core` `ClubSettings` | read in the club's scope; event `club_core.club.created` | source of truth stays in the club |
| Start capture | reuse | `auth` event `auth.login.success` | subscriber | DD-PR03 |
| Active player count | extend | `groups` (new DI service `groupsActiveParticipantCount`) | optional DI, one integer | DD-PR06 |
| Daily job | reuse | `foundation` club jobs (`declareClubJobs`, `clubJobWorker`) | job key `pilot_register:daily` | DD-PR05 |
| Reminders | reuse | `foundation` dispatch, `notifications` types, e-mail templates, `localeForPerson`; club administrators via `roleHolderIdsOn(scope, 'club_admin', date)` | DI | existing channels and languages |
| Banner | reuse | spot `backend:layout:top` (offboarding banner pattern) | injection widget | D29: the administrator works in the panel |
| Club settings section | extend | `club_core/backend/club/settings` | new injection spot `club_core:settings:after-form` on the settings page (the page has none today; an additive `club_core` contract, listed with Q-PR01) | read-only |
| History | reuse | action log (commands) | command ids `pilot_register.pilots.*` | audit of every change |
| Environment | reuse | `VEREINO_ENVIRONMENT` (DD-H08) | one helper | DD-PR04 |
| Lapse notice, export, deletion (phase 4) | reuse | `club_core` offboarding: command `club_core.clubs.offboard` (notice 90 days / cancel), `/api/club_core/offboarding/export`, `club_core delete-club` | command bus in the club's scope; existing CLI | DD-PR11 |
| Read-only and no-access guards (phase 4) | app-own | `pilot_register` command interceptor (global wildcard target) and API/page access guard | UMES interceptors | REQ-PR12 |

## Architecture and Data Flow

```text
create-club (shell) ── club_core.club.created {club scope}
   └─> pilot_register subscriber: read ClubSettings (name, slug, tz, locale) in club scope
        └─> pilotRegister.createForClub → operator scope row {awaiting_activation, counted = production}

club admin signs in ── auth.login.success {club scope, userId}
   └─> subscriber: user holds club_admin? row counted & awaiting_activation?
        └─> pilotRegister.capture start (club tz) → status pilot; event pilot_register.pilot.started

foundation sweep ── pilot_register-daily {club scope}  (daily 02:30, club tz)
   ├─ snapshot of previous month missing? → groupsActiveParticipantCount(scope, month) → integer
   │     └─> pilotRegister.recordSnapshot(count, tier from thresholds)
   ├─ status moves: pilot → deciding (end − 30); pilot|deciding → no_decision (after end)
   ├─ reminder due? → dispatch (in_app + email) to club_admin persons; e-mail to VEREINO_OPERATOR_EMAIL
   └─ phase 4, lapse switch on: no_decision → grace → read_only (club_core.clubs.offboard noticeDays 90) → due_for_deletion; lapse notices

club request while read_only/due_for_deletion (switch on) ── pilot_register guards: writes 403 club_read_only; non-admins 403 club_access_lapsed
operator shell ── club_core delete-club --slug … --dry-run → --confirm <slug> ── club_core.club.deleted → row ended

operator   ── /backend/operator/pilots[/id] ── /api/pilot_register/pilots… (operator scope from env)
club admin ── settings section + banner ── GET /api/pilot_register/club-status (own org only)
```

- **Module boundaries:** `pilot_register` owns all three tables. `groups` owns the count query. `club_core` stays unaware of the register (it only emits its existing event and hosts an injection spot).
- **Extension points:** events `club_core.club.created`, `auth.login.success`; optional DI `groupsActiveParticipantCount`; spot `backend:layout:top`; a settings-page spot; club jobs declaration.
- **Compatibility:** additive only. No existing route, event payload or table changes. A club created before the module gets its row from `backfill`.

## User Journeys

### Journey J-PR01 — A new club starts its pilot

1. The operator runs `club_core create-club …` on production. The register shows the club as **Awaiting activation**, 3 months.
2. The club administrator sets the password and signs in for the first time on 2027-01-15. The row becomes **Pilot**, start 2027-01-15, end 2027-04-14, first paid month 2027-05-01, price guaranteed until 2028-04-30.
3. The operator opens the club, changes the length to 6 with the reason "promised in October 2026"; the end becomes 2027-07-14, the first paid month 2027-08-01; the history shows both changes with who and why.
4. Failure: the administrator signed in before the agreement was signed. The operator sets the start date to the signing date with the reason; dates recompute.

### Journey J-PR02 — The pilot ends

1. On end − 30 days the job moves the club to **Deciding** and sends the administrators an in-app notification and an e-mail in Polish: "Your free pilot ends on 14 July 2027. To keep using Vereino, tell us by then … Contact: …". The operator gets an e-mail listing the club, end date, latest count and tier.
2. The administrator sees the banner in the panel and the dates in the club settings.
3. On end − 7 days the second reminder goes out.
4. The club agrees; the operator chooses **Mark as paid**, keeps the proposed first paid month 2027-08-01 and confirms. The banner disappears; the settings show "Paid from August 2027".
5. Other outcomes: **Extend** by 1 month with a reason (status back to **Pilot**, reminders reset); **Mark as ended** with a reason (the club has left; offboarding is a separate shell step); no answer by the end → **No decision** (nothing restricted while the lapse switch is off; with it on, J-PR05).

### Journey J-PR05 — A club lapses (phase 4, lapse switch on)

1. The pilot ended on 2027-07-14 with no decision. On 2027-07-15 the daily job starts the **grace**: the administrators see "Your pilot ended on 14 July 2027 — from 29 July the club becomes read-only" and get an e-mail in Polish; the operator gets an e-mail.
2. On 2027-07-29 the club becomes **read-only**: the administrator can open everything and export the club's data from the club settings (the existing export), but every save answers "Klub jest w trybie tylko do odczytu"; a coach or a parent who opens Vereino on the phone sees "Pilot klubu zakończył się — skontaktuj się z administratorem klubu" instead of the club. Both get an e-mail at the start.
3. 30 and 7 days before 2027-10-27 (the deletion date) the administrators and the operator get one e-mail each.
4. On 2027-10-27 the club appears on the operator's list under **Do usunięcia**. Nothing is deleted. The operator runs `yarn mercato club_core delete-club --slug … --dry-run`, reads the list of what would be deleted, then runs it with `--confirm <slug>`; the row becomes **Ended**.
5. Failure / reversal: at any step the club agrees to pay; the operator marks it paid — the stage is cleared, the offboarding notice cancelled, full access back at once. With the switch off, none of steps 1–4 happens.

### Journey J-PR03 — Monthly count

1. On 1 March 2027 at about 02:30 club time the job stores "February 2027: 47 active players, tier M".
2. The list shows 47 and M; the detail shows every month.
3. Failure: the job did not run on 1 March; it stores February on 2 March. `groups` fails: no snapshot, a job problem is recorded, the next day retries.

### Journey J-PR04 — A staging club

1. On staging, `create-club` creates a row marked **Not counted**. The administrator's sign-in captures nothing; no snapshot, no reminder.
2. The default list hides it; the "Show not counted" filter shows it with a tag.

## UI and Interaction Contracts

References: `.ai/guides/backend-ui.md`; the closest installed pages are the club contracts list (`club_core/backend/club/contracts/page.tsx`, `DataTable` with filters) and its edit page for detail + actions, and the offboarding banner (`club_core/widgets/injection/offboarding-banner/widget.client.tsx`, `Alert`). Mockups are text only in this spec (no browser evidence was produced for a design-only PR).

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| `/backend/operator/pilots` | list clubs; filters: status, "Ending in 30 days", "Deciding", "Show not counted"; search by club name or slug; row → detail | `GET /api/pilot_register/pilots` | `club_core/backend/club/contracts/page.tsx` | `Page`, `PageBody`, `DataTable`, `StatusBadge` (status variants, never `brand`) | loading, empty ("No clubs in the register yet"), error with retry, permission denied, configuration missing | REQ-PR04 |
| `/backend/operator/pilots/[id]` | detail: dates, status, count history, tier, note, history of changes; actions: Mark as paid, Extend, Mark as ended, Edit (start, length, first paid month, counted, note) | `GET /api/pilot_register/pilots/{id}`, `GET …/history`, `PUT …/{id}`, `POST …/{id}/mark-paid`, `…/extend`, `…/end` | contracts edit page; audit history panels | `Page`, `CrudForm` for Edit (dialog), `Dialog` for actions with a required reason, `DataTable` for snapshots and history | loading, not found (404), error, conflict (409 with reload), success toast, keyboard (dialog focus trap, Esc cancels, Enter confirms) | REQ-PR04, REQ-PR05 |
| `/backend/operator/pilots/tiers` | list, add, edit, delete tiers (label, min players) | `GET/POST/PUT/DELETE /api/pilot_register/tiers` | any `makeCrudRoute` list + `CrudForm` | `DataTable`, `CrudForm` | loading, empty ("No tiers yet: snapshots store the count only"), error, conflict | REQ-PR07 |
| `/club/**` and panel pages for a user without `club_admin` in a read-only club (phase 4, switch on) | message "Pilot klubu zakończył się" with the club administrator's contact; links to the profile (own data and consents, the wards' pages) and the leave page (#1233); sign-out | access guard | the platform access-denied page | member page Tailwind, phone first | 375 px, en/pl | REQ-PR12 |
| Operator list filter "Do usunięcia" and lapse columns (phase 4) | lapse stage, next date, deletion date; the detail shows the exact `delete-club` commands to run | `GET /api/pilot_register/pilots?lapseStage=` | the same list | `DataTable` filter, `StatusBadge` status variant | as the list | REQ-PR12 |
| Club settings, read-only section "Pilot" | end date, first paid month, status, operator contact | `GET /api/pilot_register/club-status` | `club_core/backend/club/settings/page.tsx` | injected section, definition list | loading renders a skeleton; none (no row, not counted, or 404) renders nothing; error renders nothing and logs | REQ-PR10 |
| Banner on `backend:layout:top` | while `deciding` or `no_decision`: "Your pilot ends on {date}" / "Your pilot ended on {date}"; with a lapse stage (phase 4): the stage, its next date and, while read-only, a link to the export; contact link | same route | offboarding banner | `Alert` (warning variant) | loading and none render nothing; no 403 toast (feature-gated by `club_core.manage`, read wrapped in `nullWhenForbidden`) | REQ-PR09, REQ-PR11 |

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Operator | new group "Operator" → "Pilots", "Size tiers" (visible only with `pilot_register.view`) | none | sign in → Operator › Pilots → filter "Ending in 30 days" → row → action (3 clicks) |
| Club administrator | unchanged; "Club › Settings" gains the section | banner on `backend:layout:top` | sign in → banner visible at once |

| Surface / widget | Empty state guidance and action | Responsive behavior | Keyboard / focus behavior |
|---|---|---|---|
| Pilots list | explains that rows appear when clubs are created and how to run `backfill` | at 375 px the table shows club, status, end date; other columns in the row's detail | standard `DataTable` |
| Detail actions | — | actions stack under the summary at 375 px | each dialog focuses the reason field; Esc closes |
| Banner | — | wraps, no horizontal scroll at 375 px | link is a real link, reachable by Tab |

### `/backend/operator/pilots` — Pilots

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ Pilots                                                     [Size tiers]      │
│ [Search club…] [Status ▾] (Ending in 30 days) (Deciding) (Show not counted)  │
├──────────────────────────────────────────────────────────────────────────────┤
│ Club            │ Status    │ Start      │ End        │ Days left │ Count │ Tier │
│ UKS Orlik …     │ Deciding  │ 2027-01-15 │ 2027-04-14 │ 12        │ 47    │ M    │
│ KS Delfin …     │ Pilot     │ 2027-02-01 │ 2027-07-31 │ 120       │ —     │ —    │
├──────────────────────────────────────────────────────────────────────────────┤
│ 1–2 of 2                                                                       │
└──────────────────────────────────────────────────────────────────────────────┘
```

### `/backend/operator/pilots/[id]` — Club pilot

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ UKS Orlik Zielonka (orlik-zielonka)          [Mark as paid] [Extend] [End] [Edit] │
│ Status: Deciding · Start 2027-01-15 · 6 months · End 2027-07-14 (12 days)     │
│ First paid month: Aug 2027 · Price guaranteed until 2028-07-31 · Latest tier M │
│ Note: …                                                                        │
├──────────────────────────────────────────────────────────────────────────────┤
│ Monthly count: Feb 2027 47 (M) · Jan 2027 41 (M)                               │
├──────────────────────────────────────────────────────────────────────────────┤
│ History: 2027-01-20 length 3 → 6 "promised in Oct 2026" — operator@…           │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **Behavior:** every action dialog requires a reason (1–500 characters) except Mark as paid (reason optional); Mark as paid proposes the computed first paid month and the latest snapshot's tier as the agreed tier, and accepts any first day of a month on or after the start; every write sends `updatedAt` and surfaces 409 with a reload.
- **Localization:** `pilot_register/i18n/en.json` and `pl.json`; dates through the shared date formatter in the viewer's locale; e-mails and in-app texts in the recipient's language.
- **Design-system and theming:** semantic tokens and shared primitives only; status colours through `StatusBadge` variants; checked in light and dark mode at desktop width and 375 px, en and pl.

## Data Models

All three tables are in the operator scope (`tenant_id`, `organization_id` = the operator's), extend `ScopedEntityBase`, and are new (migration: Ask First, Q-PR01).

### `pilot_register_pilots`

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `id` | UUID | PK | no | immutable |
| `tenant_id` / `organization_id` | UUID | operator scope | no | from env only |
| `club_tenant_id` / `club_organization_id` | UUID, required | unique (`club_organization_id`) | no | set at creation; scalar ids, no relation |
| `club_name` / `club_slug` | text | search | no (club identifiers, no personal data; Q-PR05) | snapshot refreshed by the daily job |
| `club_time_zone` / `club_locale` | text | — | no | snapshot, refreshed daily |
| `counted` | boolean | filter index | no | DD-PR04; operator may change with a reason |
| `status` | text enum | index (`status`, `end_date`) | no | see vocabulary |
| `start_date` | date, null | — | no | null until activation |
| `length_months` | int 1–24, default 3 | check | no | — |
| `end_date` | date, null | index | no | stored, recomputed on every change of start or length (for list filters) |
| `first_paid_month` | date, null | — | no | first day of a month |
| `first_paid_month_overridden` | boolean | — | no | true when the operator set it; otherwise recomputed |
| `decided_at` | timestamptz, null | — | no | set by mark-paid / end |
| `agreed_tier_label` | text, null | — | no | set by mark-paid; the tier the price guarantee applies to |
| `club_deleted_at` | timestamptz, null | — | no | set by the `club_core.club.deleted` subscriber; cleared by a restore |
| `reminder_30_sent_at`, `reminder_7_sent_at` | timestamptz, null | — | no | reset by extend and by any change of the end date |
| `lapse_stage` | text, null (`grace`, `read_only`, `due_for_deletion`) | index (`lapse_stage`) | no | phase 4; set by the daily job only while the switch is on; cleared by mark-paid, extend, correction to `deciding` |
| `lapse_started_on` | date, null | — | no | phase 4; the grace start (club time zone), ≥ end + 1 day |
| `lapse_grace_notice_sent_at`, `lapse_read_only_notice_sent_at`, `lapse_deletion_30_sent_at`, `lapse_deletion_7_sent_at` | timestamptz, null | — | no | phase 4; one notice per step; cleared with the stage |
| `note` | text, null, ≤ 2000 | — | **encrypted** (`pilot_register:pilot.note`; free text may name people) | — |
| `created_at`, `updated_at`, `deleted_at` | timestamps | optimistic lock on `updated_at` | no | never soft-deleted: a deleted club's row stays `ended` with `club_deleted_at` (the operator's business record, see Retention) |

### `pilot_register_snapshots`

| Field | Type | Index | Lifecycle |
|---|---|---|---|
| `id`, scope | as above | — | — |
| `pilot_id` | UUID | unique (`pilot_id`, `month`) | — |
| `month` | date (first day) | — | the counted month |
| `active_players` | int ≥ 0 | — | immutable |
| `tier_label` | text, null | — | tier at the time of the snapshot |
| `taken_at` | timestamptz | — | append-only |

### `pilot_register_tiers`

| Field | Type | Index | Lifecycle |
|---|---|---|---|
| `id`, scope, `updated_at`, `deleted_at` | as above | — | — |
| `label` | text 1–40 | unique (scope, label) where not deleted | — |
| `min_active_players` | int ≥ 0 | unique (scope, value) where not deleted | — |

Retention: the register is the operator's business record; rows are kept after a club is deleted (status `ended`, club ids kept, no club data). Its retention period goes into the owner's single lawyer consultation (Q-PR09); until then rows are kept.

Phase 4 adds the lapse columns above to `pilot_register_pilots` in one additive `pilot_register` migration (approved for the module's spec; Ask First covered by the owner decision on #983 and story #1027). No other module's table changes.

## API, Command, and Error Contracts

Every operator route resolves the operator scope from env (`pilotRegisterScope()`), fails closed with 503 `configuration_missing` when unset, and uses per-method `metadata` + `openApi`. List responses use `{ items, total, page, pageSize, totalPages }`.

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| `GET` | `/api/pilot_register/pilots` | `pilot_register.view` | `status`, `endingWithinDays` (30), `counted` (default true), `q`, paging, sort | list of rows with computed `daysLeft`, `priceGuaranteedUntil`, latest snapshot count + tier | 401/403/503 | REQ-PR04 |
| `GET` | `/api/pilot_register/pilots/{id}` | `pilot_register.view` | — | row + snapshots | 404 | REQ-PR04 |
| `GET` | `/api/pilot_register/pilots/{id}/history` | `pilot_register.view` | paging | action-log entries of the row (who, when, what, reason), read through the platform audit service filtered by resource kind `pilot_register.pilot` and the row id, in the operator scope (every `pilot_register.*` command logs in the operator scope, see Security) | 404 | REQ-PR05 |
| `PUT` / `pilot_register.pilots.update` | `/api/pilot_register/pilots/{id}` | `pilot_register.manage` | `{ updatedAt, reason, startDate?, lengthMonths?, firstPaidMonth?, agreedTierLabel?, counted?, status? (correction to `pilot`, `deciding`, `paid` or `ended`, e.g. after a club restore), note? }` | 200 + `pilot_register.pilot.updated` | 400, 404, 409 `version_conflict` | REQ-PR02, REQ-PR03, REQ-PR05 |
| `POST` / `pilot_register.pilots.mark_paid` | `/api/pilot_register/pilots/{id}/mark-paid` | `pilot_register.manage` | `{ updatedAt, firstPaidMonth, agreedTierLabel, reason? }` | 200 + `pilot_register.pilot.status_changed` | 409 `invalid_transition` (from `awaiting_activation`, `ended`) | REQ-PR05 |
| `POST` / `pilot_register.pilots.extend` | `/api/pilot_register/pilots/{id}/extend` | `pilot_register.manage` | `{ updatedAt, months (1–12), reason }` | 200; status back to `pilot`; reminders reset; from `no_decision` the extension counts from today | 409 from `paid`, `ended`, `awaiting_activation`; 400 `length_too_long` above 36 months | REQ-PR05 |
| `POST` / `pilot_register.pilots.end` | `/api/pilot_register/pilots/{id}/end` | `pilot_register.manage` | `{ updatedAt, reason }` | 200 + status event | 409 from `ended` | REQ-PR05 |
| `GET`/`POST`/`PUT`/`DELETE` | `/api/pilot_register/tiers` (`makeCrudRoute`) | view / manage | `{ label, minActivePlayers }` | CRUD | 400, 409 duplicate | REQ-PR07 |
| `GET` | `/api/pilot_register/club-status` | `club_core.manage` | — | `{ status, endDate, firstPaidMonth, priceGuaranteedUntil, contactEmail }` or 404 when no counted row; phase 4 adds `lapseStage`, `readOnlyFrom`, `deletionDate` (null while the switch is off) | 403, 404 | REQ-PR09, REQ-PR10, REQ-PR12 |
| `GET` | `/api/pilot_register/pilots` (phase 4 addition) | `pilot_register.view` | + `lapseStage` filter (`due_for_deletion` = "Do usunięcia") | + `lapseStage`, `lapseStartedOn`, `deletionDate` per row | as above | REQ-PR12 |
| guard (UMES) | `pilot_register.lapse-read-only` command interceptor (global target) and `pilot_register.lapse-access` request guard (phase 4) | applies to every caller of the lapsed club, switch on only | — | — | 403 `club_read_only` (write in a read-only club, except the data-subject rights commands, #1233); 403 `club_access_lapsed` (user without `club_admin`, except the member routes of the data-subject rights, #1233); 403 `club_unavailable` (a sessionless public intake of such a club through `pilotRegisterPublicIntake`, #1233) | REQ-PR12 |
| CLI | `pilot_register lapse-status` (phase 4) | shell | — | one JSON line: switch state, counts per stage, the clubs due for deletion with slug, deletion date and the `delete-club` commands | — | REQ-PR12 |
| command (internal) | `pilot_register.pilots.create_for_club`, `.capture_start`, `.record_snapshot`, `.advance_status`, `.mark_reminder_sent`; phase 4: `.advance_lapse`, `.clear_lapse`, `.mark_lapse_notice_sent` | subscriber / job / mark-paid, extend, update only | — | events below | idempotent by club org id / month / end date / lapse step | REQ-PR01, REQ-PR02, REQ-PR06, REQ-PR08, REQ-PR12 |

Error codes in `pilot_register/lib/error-codes.ts`: `configuration_missing`, `invalid_transition`, `invalid_first_paid_month`, `length_too_long`, `version_conflict`, `tier_duplicate`; phase 4: `club_read_only`, `club_access_lapsed`. Commands are undoable through the platform's undo where they only change row fields (update, extend); status commands record the previous state for undo.

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| `club_core.club.created` | `club_core` | `pilot_register` subscriber | create row | idempotent on `club_organization_id`; persistent event |
| `club_core.club.deleted` | `club_core` | `pilot_register` subscriber | status `ended` with reason "club deleted", `club_deleted_at` set; club snapshot fields kept; never soft-deleted | idempotent |
| club restore (`club_core restore-club`) | `club_core` | `pilot_register` (the restore path calls the register service, or a `club_core.club.restored` event if one exists when phase 1 is built) | `club_deleted_at` cleared; status stays `ended` until the operator corrects it with a reason | idempotent |
| `auth.login.success` | `auth` | `pilot_register` subscriber | capture start | only `awaiting_activation` + counted + `club_admin`; idempotent |
| daily `pilot_register:daily` | `foundation` club jobs | `pilot_register` worker | snapshot, status moves, reminders | each step idempotent; failure recorded as the job's `problem`, retried by the engine |
| `pilot_register.pilot.started`, `.updated`, `.status_changed`, `.snapshot_recorded`, `.reminder_sent` | `pilot_register` | none yet (future invoicing) | — | persistent; payload ids, dates, status, count only |
| notification `pilot_register.pilot_ending` | `pilot_register` | club administrators (in_app + email) | template with end date, days left, what to decide, contact | dispatch `idempotencyKey` `pilot:<org>:<endDate>:<30|7>` |
| e-mail to the operator | `pilot_register` | `VEREINO_OPERATOR_EMAIL` | club name, slug, end date, latest count and tier | same key with suffix `:operator`; unset address → skipped and logged |
| daily job, lapse step (phase 4, switch on) | `pilot_register` | `club_core` command `club_core.clubs.offboard` (at `read_only`: `noticeDays: 90`; at stop: `cancel`) | stage moves, offboarding notice set or cancelled | each step once (`lapse_stage` + the notice timestamps); the club_core command is called in the club's scope with the system actor and is idempotent (`changed: false`) |
| notification `pilot_register.pilot_lapse` (phase 4) | `pilot_register` | club administrators (in_app + email), operator (e-mail) | grace start, read-only start, 30 and 7 days before the deletion date | `idempotencyKey` `pilot-lapse:<org>:<lapseStartedOn>:<grace|read_only|del30|del7>`, `:operator` suffix for the operator |

## Security, Privacy, and Compliance

- **Authorization:** operator routes and pages require `pilot_register.view` / `.manage`, held only by the `operator` role of the operator tenant, and the route additionally refuses (403) any session whose tenant is not the operator tenant; club roles (including the platform `admin` role the club administrator holds) and superadmin do not get the features (verified by TEST-PR02). The `operator` role holds no club feature, so the operator's account cannot open a club. The club status route requires `club_core.manage` and narrows to the caller's own organization.
- **Tenant isolation:** the operator scope comes only from env; a club id in a path is the register row's own id, never a club scope. `inventory/pilot_register.json` lists every route: operator routes as `exempt` with the reason "operator scope, no club role has the feature; TEST-PR02 proves 403 for a club administrator", the club status route as `read` (club B's administrator never sees club A's row). `ISSUE-628-cross-club-isolation` runs them.
- **Data minimisation:** the operator reads no person, membership, payment or finance record. Only the integer count crosses from `groups`; club name, slug, time zone and locale are club identifiers (Q-PR05).
- **Sensitive data:** `note` is encrypted; no other personal data is stored. E-mails to the operator contain no person's name.
- **Audit:** every operator change is a command in the action log with actor and reason; automatic changes (start capture, status moves, snapshots, reminders) are logged with the system actor. Every `pilot_register.*` command, including those started by a subscriber or the job in a club's scope, logs with the **operator** tenant and organization as its audit scope, so the club's own audit log never shows a register entry and the operator's history is complete.
- **Lapse rule (phase 4):** the switch is off by default and acts only on a production instance; turning it on is the operator's act after the owner's lawyer consultation. No step deletes data; deletion is the operator's per-club `delete-club` with a dry run and `--confirm`. The guards narrow to the request's own club from the trusted session scope and never grant access, only refuse it; they fail open to the platform's normal checks only when the switch is off.
- **Abuse and failure modes:** a forged `auth.login.success` is not reachable from a request; start capture is set once and only the operator rewrites it; an unset operator scope fails closed (503 / no-op), never into a club's scope.

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-PR01 | integration (API) | operator scope env set; runner sets `VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION=1`; create a club through the onboarding service and mark it counted via the operator `PUT` | first sign-in of the club administrator | row `pilot`, start = today in club tz, end, first paid month and guarantee computed; event emitted; second sign-in changes nothing; the operator's history shows the capture and the club's audit log has no `pilot_register.*` entry | REQ-PR01, REQ-PR02 |
| TEST-PR02 | security | club A administrator, club B administrator, operator user, superadmin | club roles and superadmin call every operator route and page; the operator calls them and club routes | 403 for club roles and superadmin; 200 for the operator on operator routes and 403/404 on every club route; no club role has a `pilot_register.*` feature; club status of A never returns B's row; inventory probes pass | REQ-PR04, REQ-PR10 |
| TEST-PR03 | integration (API) | runner without `VEREINO_ENVIRONMENT` and without the allow flag; one new row and one row marked counted | administrator signs in; daily job runs | the new row is not counted; neither row gets a start, snapshot or reminder; the list hides not counted rows unless `counted=false` | REQ-PR03 |
| TEST-PR04 | integration (API + UI) | counted row in `pilot` | operator: edit length with reason, extend, mark paid, end; stale `updatedAt` | dates recompute; history lists actor + reason; 409 on stale version; invalid transitions 409; UI dialogs at desktop and 375 px, en/pl, light/dark | REQ-PR04, REQ-PR05 |
| TEST-PR05 | integration (job) | counted club with participants: one child in two groups, one adult, one coach, one membership ended in the previous month, one starting next month; tiers S(0), M(30) | run the daily job with a clock on the 1st, then again | one snapshot with the expected count and tier; second run adds nothing; changing a threshold does not rewrite it | REQ-PR06, REQ-PR07 |
| TEST-PR06 | integration (job + UI) | counted row ending in 30 days, then 7 days; Polish club | run the daily job | status `deciding`; one in-app notification and e-mail per administrator in Polish; operator e-mail; rerun sends nothing; extend resets; a row marked paid before the 7-day date gets no second reminder; with `VEREINO_OPERATOR_EMAIL` unset the club reminders still go and the skip is logged; banner and settings section visible to the administrator at 375 px, light/dark, en/pl | REQ-PR08, REQ-PR09, REQ-PR10 |
| TEST-PR07 | integration (job) | counted row past its end, status `deciding` | run the daily job | status `no_decision`; banner text for ended; every club route still works (no restriction); extend from `no_decision` sets the end to today + months − 1 day | REQ-PR11, REQ-PR05 |
| TEST-PR08 | integration (API + UI) | tiers routes and page | add, edit, delete a tier through the API and the page; duplicate | CRUD works, duplicate 409; club roles 403 | REQ-PR07 |
| TEST-PR10 | integration (CLI + subscriber) | empty operator scope; two clubs created before the module's rows exist | `init-operator-scope`, `backfill` twice, `status`; delete one club with `club_core delete-club` | operator tenant, role and user created once; one row per club, second backfill adds nothing; `status` prints counts; deleted club's row `ended` with `club_deleted_at`, still listed | REQ-PR01, REQ-PR04 |
| TEST-PR09 | integration (job + API + browser, phase 4) | counted `no_decision` row ended yesterday; club administrator, coach, guardian; runner sets the allow flag; job clock moved per step | (a) switch off: run the daily job on end + 1, + 20 and + 200 days; (b) switch on: run on end + 1 (grace), + 15 (read-only), 30 and 7 days before the deletion date, + 105 (due); at read-only the administrator saves a club setting and starts an export, the coach and the guardian open `/club` and an API route; the guardian corrects their data, files a departure request and, at 375 px, goes from the message page through the profile to the ward page and withdraws a ward's consent; the administrator corrects a person, records a departure request, erases a person and records a departure; the public intakes are called: a section application and its confirmation, an open event entry and its confirmation, a rental request and its verification; at due a write, a right and an application again; rerun each step; `club_core delete-club --dry-run`; then mark paid | (a) status `no_decision` only, no stage, no notice, every route works; (b) stage per date; one notice per step to the administrators and the operator, none on rerun; administrator writes → 403 `club_read_only`, reads and the export work; coach and guardian → 403 `club_access_lapsed` and the message page at 375 px, pl; every data-subject right answers 2xx and every public intake 403 `club_unavailable` at read-only and at due (accepted during the grace and again once paid); `club_core` offboarding notice set with `deleteAfter` = read-only start + 90 days; at due the row is listed under `lapseStage=due_for_deletion` and nothing is deleted; the dry run lists rows and deletes nothing; mark paid clears the stage, cancels the notice and every role works again; club B unaffected | REQ-PR12 |
| unit | `pilot_register/lib/pilot-dates.ts`, `lib/tiers.ts`, `lib/status.ts`, `lib/reminders.ts`, `lib/lapse.ts` (phase 4) | 100 % lines/branches/functions: month clamping, leap years, end on a month's last day, catch-up windows, transitions; lapse stage dates, notice windows, switch parsing, guard allow-list | — | — | REQ-PR01, REQ-PR06, REQ-PR08, REQ-PR12 |

Integration test ids for the runner: `ISSUE-<story>-pilot-register-*` per build story, one id per run.

## Implementation Phases

Ask First before phase 1: the new module, the three tables (one migration per phase where tables appear), the operator scope env and the `AGENTS.md` exception entries (Q-PR01, Q-PR02) — approved by default on 2026-12-01 (`## Default applied` on #984); the phase 1 PR adds the two `AGENTS.md` exception entries.

### Phase 1 — Register, start capture and the operator list

- **Depends on:** answers to Q-PR01…Q-PR05, Q-PR10
- **Outcome:** every new club appears in the register; production clubs start their pilot at the administrator's first sign-in; the operator lists, reads and changes rows with an audited history.
- **Why this order / value delivered:** the dates are the promise; everything else hangs on them.
- **Deliverables:** module `pilot_register` (registered in `src/modules.ts` and `vereino-modules.json`), `pilot_register_pilots` + migration, `init-operator-scope` (operator tenant, `operator` role, operator user invitation), `backfill`, `status` CLI, the two `club_core` subscribers and the `auth.login.success` subscriber, `lib/pilot-dates.ts`, operator routes and commands (list, detail, history, update, mark-paid, extend, end), pages `/backend/operator/pilots` and `[id]`, features + ACL, encryption map, i18n en/pl, `inventory/pilot_register.json` + seed, `.env.example` entries, `docs/ops/clubs.md` section.
- **Independent slices / estimated commits:** (a) module + entity + migration + pure dates; (b) subscribers + CLI; (c) routes + commands; (d) pages; (e) isolation inventory + tests.
- **Requirements closed:** REQ-PR01, REQ-PR02, REQ-PR03, REQ-PR04, REQ-PR05
- **Tests:** TEST-PR01, TEST-PR02, TEST-PR03, TEST-PR04, TEST-PR10, unit
- **Validation:** `yarn generate`, `yarn db:generate` (reviewed, applied only after approval), `yarn verify`, `yarn test:integration:vereino --filter <id>` for each test
- **Exit gate:** the operator sees a new club, its captured start and computed dates, edits them with reasons and sees the history, in en/pl, light/dark, desktop and 375 px; a club administrator gets 403 on every operator route.

### Phase 2 — Monthly snapshot and size tier

- **Depends on:** Phase 1 exit gate; Q-PR06, Q-PR11
- **Outcome:** each counted club's active players of the previous month and its tier appear in the list and the detail.
- **Why this order / value delivered:** the tier decides the fee; it needs a few months of counts before the first pilot ends.
- **Deliverables:** `groupsActiveParticipantCount` in `groups` (DI, one integer), `pilot_register_snapshots` + `pilot_register_tiers` + migration, `lib/tiers.ts`, the daily club job (snapshot step only), tiers routes and page, list/detail columns.
- **Independent slices / estimated commits:** (a) groups count service + its test; (b) tables + tiers CRUD + page; (c) job + snapshot.
- **Requirements closed:** REQ-PR06, REQ-PR07
- **Tests:** TEST-PR05, TEST-PR08, unit
- **Validation:** as phase 1
- **Exit gate:** a run on the 1st stores one snapshot per counted club with the expected count and tier; reruns add nothing; the operator edits tiers.

### Phase 3 — Reminders, deciding status and the club administrator's view

- **Depends on:** Phase 1 exit gate (phase 2 for the count in the operator e-mail; it shows "—" without it); Q-PR07, Q-PR08
- **Outcome:** administrators and the operator are reminded 30 and 7 days before the end; the administrator sees the banner and the dates in the club settings; the placeholder `no_decision` appears after the end.
- **Why this order / value delivered:** the first real pilots end three months after phase 1 ships.
- **Deliverables:** status and reminder steps of the daily job, notification type + e-mail templates (en/pl), operator e-mail, `club-status` route, banner widget, the spot `club_core:settings:after-form` and the settings section, `lib/status.ts`, `lib/reminders.ts`.
- **Independent slices / estimated commits:** (a) status moves; (b) reminders; (c) club status route + banner + settings section.
- **Requirements closed:** REQ-PR08, REQ-PR09, REQ-PR10, REQ-PR11
- **Tests:** TEST-PR06, TEST-PR07, unit
- **Validation:** as phase 1
- **Exit gate:** a club 30 and 7 days before its end receives each reminder once in its language; the banner and settings section show the right dates at 375 px and desktop, en/pl, light/dark; nothing is restricted after the end.

### Phase 4 — Lapse rule behind an operator switch (story #1027)

- **Depends on:** Phase 3 exit gate; Q-PR09 decided by the owner on #983 (2026-12-02): build now, switch off by default, no automatic deletion, legal review later in the owner's single lawyer consultation
- **Outcome:** with the operator switch on, a counted club with no decision after its end goes through 14 days of grace, 90 days of read-only access with export for its administrator and no access for its other users, and then onto the operator's "Do usunięcia" list; the operator deletes it only by hand with a dry run first. With the switch off (the default) nothing changes from phase 3.
- **Why this order / value delivered:** it closes D-048 §4 so the rule is ready the day the lawyer approves it, without affecting any club before then (it touches children's data and the contract).
- **Deliverables:** additive `pilot_register` migration (lapse columns); `lib/lapse.ts` (switch, stage dates, notice windows, guard allow-list); the lapse step of the daily job calling `club_core.clubs.offboard` (notice 90 days / cancel) through the command bus; the read-only command interceptor and the access guard (UMES) with the Polish message page; clearing in mark-paid, extend and the `deciding` correction; notification type `pilot_register.pilot_lapse` + e-mail templates en/pl for the administrators and the operator; banner and club-status fields; list filter "Do usunięcia" and detail with the `delete-club` commands; `pilot_register lapse-status` CLI; `.env.example` entry `VEREINO_PILOT_LAPSE_RULE` (commented, off); `docs/ops/clubs.md` section (turning the switch on, the deletion steps); isolation inventory for the changed routes; i18n.
- **Independent slices / estimated commits:** (a) migration + pure `lib/lapse.ts`; (b) job step + notices; (c) guards + message page; (d) operator list, banner, CLI, docs. ~5 commits.
- **Requirements closed:** REQ-PR12
- **Tests:** TEST-PR09, unit (`lib/lapse.ts`); rerun TEST-PR06, TEST-PR07 (switch off keeps phase 3 behaviour)
- **Validation:** `yarn generate`, `yarn db:generate` (reviewed, never applied to a real database), `yarn verify`, `yarn test:integration:vereino --filter <TEST-PR09 id>`, `ISSUE-628-cross-club-isolation`
- **Exit gate:** TEST-PR09 green with the switch on and off; with the switch off on a seeded `no_decision` club nothing differs from phase 3; no code path deletes a club except the operator's `delete-club`; the switch is off in every environment when the PR merges.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-PR01 | J-PR01 | `pilot_register_pilots`, `club_core.club.created` / `.deleted` subscribers, `backfill` | 1 | TEST-PR01, TEST-PR10, unit | PR-AC-01 |
| REQ-PR02 | J-PR01 | `auth.login.success` subscriber, `PUT …/pilots/{id}` | 1 | TEST-PR01, TEST-PR04 | PR-AC-02 |
| REQ-PR03 | J-PR04 | `counted`, `isProductionInstance()` | 1 | TEST-PR03 | PR-AC-03 |
| REQ-PR04 | `/backend/operator/pilots`, `[id]` | `GET …/pilots`, `…/{id}`, `…/history` | 1 | TEST-PR02, TEST-PR04 | PR-AC-04 |
| REQ-PR05 | J-PR02 step 4–5, detail actions | update, mark-paid, extend, end commands | 1 | TEST-PR04 | PR-AC-05 |
| REQ-PR06 | J-PR03 | `pilot_register_snapshots`, `groupsActiveParticipantCount`, daily job | 2 | TEST-PR05, unit | PR-AC-06 |
| REQ-PR07 | `/backend/operator/pilots/tiers` | `pilot_register_tiers`, tiers CRUD | 2 | TEST-PR05, TEST-PR08 | PR-AC-07 |
| REQ-PR08 | J-PR02 steps 1, 3 | notification type, e-mail templates, daily job | 3 | TEST-PR06, unit | PR-AC-08 |
| REQ-PR09 | banner | `GET /api/pilot_register/club-status` | 3 | TEST-PR06 | PR-AC-09 |
| REQ-PR10 | settings section | same route | 3 | TEST-PR06, TEST-PR02 | PR-AC-10 |
| REQ-PR11 | J-PR02 step 5 | status `no_decision` | 3 | TEST-PR07 | PR-AC-11 |
| REQ-PR12 | J-PR05, banner, message page, list filter "Do usunięcia" | lapse columns, daily job lapse step, `club_core.clubs.offboard`, guards, `pilot_register.pilot_lapse`, `lapse-status` | 4 | TEST-PR09, unit | PR-AC-12 |

## Rollout, Migration, and Rollback

- Migrations: phase 1 adds `pilot_register_pilots`; phase 2 adds `pilot_register_snapshots` and `pilot_register_tiers`; phase 4 adds the lapse columns to `pilot_register_pilots`. Generated with `yarn db:generate`, reviewed, applied only after the owner approves each (Ask First). All additive.
- Setup on production: `yarn mercato pilot_register init-operator-scope` once, put the printed ids and `VEREINO_OPERATOR_EMAIL` / `VEREINO_OPERATOR_CONTACT_EMAIL` in the environment, restart, `yarn mercato pilot_register backfill`, then the operator sets start dates and 6-month lengths of the existing clubs with reasons. Staging runs the same steps; its rows are not counted.
- Lapse switch (phase 4): ships off; the operator sets `VEREINO_PILOT_LAPSE_RULE=on` and restarts only after the owner's lawyer consultation; unsetting it restores full access at once (rollback of the rule without a deploy).
- Rollback: remove the module from `src/modules.ts` (pages and routes disappear, the job and subscribers stop); tables stay unused; dropping them is a later migration. No club data changes at any point, so nothing in a club needs restoring.
- Observability: the job's problems appear in `foundation club-jobs status`; `pilot_register status` prints counts by status and the clubs ending in 30 days.

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| Superadmin used as the operator's account | the operator could open children's records | dedicated `operator` role, superadmin excluded from the features (DD-PR10, TEST-PR02) | low |
| The first sign-in happens before the agreement is signed | start date too early, pilot shorter than promised | the operator corrects it with a reason (J-PR01 step 4); the operator e-mail at 30 days is a second check | low |
| `VEREINO_ENVIRONMENT` missing on production | no club counted, no reminders | `pilot_register status` warns when every row is not counted on an instance with clubs; boot check of the VPS spec already requires it on the hosts | low |
| Operator scope ids wrong | writes fail | fail closed (503, no-op); `status` command reports it | low |
| Count definition disputed by a club | tier dispute | definition fixed in this spec (Q-PR06) and shown in the detail; snapshots are immutable and auditable | accepted |
| Reminder sent twice (job retried, worker crash after dispatch) | duplicate e-mail | dispatch idempotency key + row timestamp | very low |
| Reminders on staging reach real people | confusion | not counted rows never remind, and nothing acts outside production even on a row copied as counted (runtime check) | none |
| The operator reads more than one number from a club | isolation breach (D-034) | the only cross-module call returns an integer; code review and the inventory; no club tables in the module except club settings identifiers | low |
| A `no_decision` club keeps full access indefinitely | lost revenue | operator list filter and e-mails; the lapse rule of phase 4 once the switch is on | accepted while the switch is off (until the lawyer consultation) |
| The lapse rule restricts a club wrongly (rule not yet checked by the lawyer) | a club loses access to children's records it needs | switch off by default; acts only on production; any decision or extension restores access at once; unsetting the switch restores every club | accepted: the switch stays off until the lawyer consultation |
| A lapsed club deleted by mistake | children's data lost | never automatic; `delete-club` needs the dry run and `--confirm <slug>`; the administrator had 90 days of export; the `restore-club` archive path of the many-clubs spec | low |
| A guard misses a write path | a read-only club still changes data | global command interceptor rather than per-route checks; TEST-PR09 saves through the panel and the API; the build story stops and asks if a seam cannot cover a path | low |

## Acceptance Criteria

- [x] **PR-AC-01** — A club created on any instance appears in the register with status Awaiting activation and length 3 months; `backfill` adds every older club once. — PR #996, `pilot_register/TEST-PR01-start-capture.spec.ts`, `pilot_register/TEST-PR10-cli-backfill-deletion.spec.ts` (close-out VI #1030)
- [x] **PR-AC-02** — On production, the club administrator's first sign-in sets the start date (club time zone) and status Pilot with the computed end date, first paid month and price guarantee; the operator can change the start with a reason. — PR #996, `pilot_register/TEST-PR01-start-capture.spec.ts`, `pilot_register/TEST-PR04-operator-changes.spec.ts` (close-out VI #1030)
- [x] **PR-AC-03** — A club created outside production is marked Not counted and gets no start capture, snapshot or reminder. — PR #996, PR #1001, PR #1002, `pilot_register/TEST-PR03-not-counted.spec.ts`, `pilot_register/lib/__tests__/status-scope.test.ts` (close-out VI #1030)
- [x] **PR-AC-04** — The operator lists clubs with status, end date, days left, latest count and tier, filters "Ending in 30 days" and "Deciding", and opens a detail with history; a club administrator and a platform superadmin get 403 on every operator route and page, and the operator cannot open any club's data. — PR #996, PR #1001, PR #1013, `pilot_register/TEST-PR02-operator-only.spec.ts`, `pilot_register/TEST-PR04-operator-changes.spec.ts`, `pilot_register/TEST-PR05-monthly-snapshot.spec.ts`, `pilot_register/lib/__tests__/pilot-view.test.ts` (close-out VI #1030)
- [x] **PR-AC-05** — Mark as paid from a month with the agreed tier, extend with a reason and mark as ended work, reject invalid transitions with 409, surface stale versions as 409, and each appears in the history with actor and reason. — PR #996, PR #1013, `pilot_register/TEST-PR04-operator-changes.spec.ts` (close-out VI #1030)
- [x] **PR-AC-06** — On the first days of each month one snapshot per counted club stores the previous month's active players (a person in several groups once, adults and children alike, coaches not counted) and the tier; reruns add nothing. — PR #1001, `pilot_register/TEST-PR05-monthly-snapshot.spec.ts`, `pilot_register/lib/__tests__/tiers.test.ts` (close-out VI #1030)
- [x] **PR-AC-07** — The operator manages tier labels and thresholds; no price is stored anywhere. — PR #1001, `pilot_register/TEST-PR08-size-tiers.spec.ts` (close-out VI #1030)
- [x] **PR-AC-08** — 30 and 7 days before the end each club administrator of a club without a recorded decision gets one in-app notification and one e-mail in the club's language with the end date, what to decide and the contact; the operator gets one e-mail each time. — PR #1002, `pilot_register/TEST-PR06-reminders.spec.ts`, `pilot_register/lib/__tests__/reminders.test.ts` (close-out VI #1030)
- [x] **PR-AC-09** — While deciding or after the end without a decision, the club administrator sees the banner in the panel. — PR #1002, `pilot_register/TEST-PR06-reminders.spec.ts`, `pilot_register/TEST-PR07-no-decision.spec.ts` (close-out VI #1030)
- [x] **PR-AC-10** — The club settings show the end date and first paid month read-only; club B's administrator never sees club A's data. — PR #1002, `pilot_register/TEST-PR06-reminders.spec.ts` (close-out VI #1030)
- [x] **PR-AC-11** — After the end without a decision the status is No decision and no access is restricted and no data is deleted. — PR #1002, `pilot_register/TEST-PR07-no-decision.spec.ts` (close-out VI #1030)
- [x] **PR-AC-12** — With the lapse switch off (the default) a club past its end without a decision behaves exactly as in PR-AC-11. With it on, the club goes through 14 days of grace, then 90 days in which its administrator can read and export but not change anything except carrying out the data-subject rights, its other users get a clear Polish no-access message but keep their own data, consents (their own and their wards') and leaving or erasure requests, and its public forms take no new person's data (#1233), then it is listed "Do usunięcia"; each step sends one e-mail to the administrators and the operator (and 30 and 7 days before the deletion date); nothing is ever deleted except by the operator's `delete-club` with a dry run first and `--confirm`; marking it paid, extending it or moving it back to deciding restores full access at once (TEST-PR09). — PR #1068, `pilot_register/TEST-PR09-lapse-rule.spec.ts`, `pilot_register/lib/__tests__/lapse.test.ts`
- [x] Every listed surface uses the canonical shell/components, shared API helpers, semantic tokens, and complete loading, empty, error, conflict, keyboard, accessibility, responsive (desktop and 375 px), light-mode and dark-mode states, in en and pl. — PR #1068, `pilot_register/TEST-PR09-lapse-rule.spec.ts`, `pilot_register/lib/__tests__/lapse.test.ts`
- [x] Every affected API and UI path has self-contained integration coverage and `yarn verify` passes. — PR #1068, `pilot_register/TEST-PR09-lapse-rule.spec.ts`, `pilot_register/lib/__tests__/lapse.test.ts`

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md`, `.ai/guides/spec-delivery.md`, `om-auto-write-spec`, `om-spec-writing`, `SPEC-000-template.md` |
| Data models, APIs, events, UI, and tests are internally consistent | pass | traceability table |
| Every workflow completes end to end without a catch-all integration phase | pass | phases 1–4 are vertical slices; phase 4 is behind an operator switch, not a catch-all |
| Platform-native reuse and extension points were chosen before custom code | pass | reuse map (club jobs, dispatch, notifications, action log, `backend:layout:top`, `makeCrudRoute`, `DataTable`, `CrudForm`) |
| UI contracts identify references, canonical components, and theme/state coverage | pass | UI contracts table |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | phases |

Verdict: `Ready for phases 1–4` — Q-PR01…Q-PR08, Q-PR10 and Q-PR11 were decided by default on 2026-12-01 (below); Q-PR09 was decided by the owner on #983 (2026-12-02): phase 4 is built now behind an operator switch that is off by default, and the lawyer reviews the rule later in the owner's single consultation.

## Resolved assumptions (autonomous defaults)

The spec PR (#987) left every choice open, as the story asked. The owner did not answer within 2 hours, so on 2026-12-01 Cezar applied the recommended answers the design above is written against (`## Default applied` on #984, owner's rule of 2026-11-26): Q-PR01…Q-PR08, Q-PR10 and Q-PR11, as recorded in the table below. The owner may override any of them with a `## Owner decision` comment on #984 (or on a build story before it merges); an override is a spec change.

Excluded from the defaults (law): Q-PR09 — the lapse rule (grace, read-only access, export, deletion) and the register's own retention. The owner decided it on #983 (2026-12-02, `## Owner decision`): build phase 4 now behind an operator switch that is off by default, deletion only through an explicit operator command with a dry run, and the lawyer consulted later together with every other legal question; nothing restricts, makes read-only or deletes club data while the switch is off (REQ-PR11, REQ-PR12).

## Open Questions

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-PR01 | Approve the new module `pilot_register` (name?), its three additive tables (`pilot_register_pilots` in phase 1; `pilot_register_snapshots`, `pilot_register_tiers` in phase 2) and the new `club_core` injection spot `club_core:settings:after-form` (phase 3)? Alternatives: put it in `club_core` (club-scoped, DD-PR02 rejects it). | Władek Kuć | phases 1, 2, 3 | decided by default 2026-12-01 (`## Default applied` on #984; the owner may override with `## Owner decision`): approve `pilot_register` and the three tables |
| Q-PR02 | Approve the operator scope as a dedicated tenant + organization from `VEREINO_OPERATOR_TENANT_ID` / `_ORGANIZATION_ID` (created by `init-operator-scope`) and the two new `AGENTS.md` exception entries (register service narrowed to one club's row from subscribers, job and club status route; shell-only `backfill` over the DD-M07 club list)? | Władek Kuć | phases 1, 2, 3 | decided by default 2026-12-01 (`## Default applied` on #984; the owner may override with `## Owner decision`): approve, same shape as the training library (DD-O10) |
| Q-PR03 | How does the operator sign in on production? Options: (a) a user with the dedicated `operator` role in the operator tenant (DD-PR10), signing in on `APP_URL`'s host; (b) the platform superadmin (has every feature and can open any club); (c) shell only, no web screens yet. | Władek Kuć | phase 1 | decided by default 2026-12-01 (`## Default applied` on #984; the owner may override with `## Owner decision`): (a), created by `init-operator-scope` with an invitation to the operator's e-mail |
| Q-PR04 | Start trigger: the club administrator's first sign-in on production, editable by the operator with a reason (DD-PR03)? Or the operator always sets it by hand after the agreement is signed? | Władek Kuć | phase 1 | decided by default 2026-12-01 (`## Default applied` on #984; the owner may override with `## Owner decision`): first sign-in + operator correction |
| Q-PR05 | May the register keep the club's name and public slug (club identifiers, no person's name) so the operator can tell clubs apart? The story forbids reading "names"; this spec reads that as people's names. | Władek Kuć | phase 1 | decided by default 2026-12-01 (`## Default applied` on #984; the owner may override with `## Owner decision`): yes, name and slug only |
| Q-PR06 | Active players: distinct people with a `participant` membership active on any day of the month; a person in several groups counts once; adults and children count alike; coaches and assistants do not count. Agree? | Władek Kuć | phase 2 | decided by default 2026-12-01 (`## Default applied` on #984; the owner may override with `## Owner decision`): as written |
| Q-PR07 | Does the status move to Deciding automatically 30 days before the end (with the first reminder), or only when the operator sets it? | Władek Kuć | phase 3 | decided by default 2026-12-01 (`## Default applied` on #984; the owner may override with `## Owner decision`): automatically at end − 30 days |
| Q-PR08 | Which addresses: `VEREINO_OPERATOR_EMAIL` (operator reminders) and `VEREINO_OPERATOR_CONTACT_EMAIL` (shown to clubs as the contact), set in the environment? | Władek Kuć | phase 3 | decided by default 2026-12-01 (`## Default applied` on #984; the owner may override with `## Owner decision`): two env values, no UI to edit them |
| Q-PR09 | ⚠ Lapse rule (D-048 §4): after the end with no decision — 14 days of grace, then read-only for the administrator and no access for guardians and coaches, 90 days with export, then deletion under the agreement. Approve, change or reject, with the lawyer, together with the data processing agreement; also the register's own retention after a club leaves. | Władek Kuć + lawyer | no | **decided by the owner 2026-12-02 (#983, story #1027):** the rule as proposed is built now (phase 4) behind the operator switch `VEREINO_PILOT_LAPSE_RULE`, off by default (off = `no_decision` stays a display status); deletion is never automatic — the club is listed "Do usunięcia" and deleted only by the operator's per-club command with a dry run first; e-mails to the administrators and the operator at grace start, read-only start, 30 and 7 days before deletion. The rule and the register's retention go into the owner's single lawyer consultation; the switch stays off until then |
| Q-PR10 | Staging: rows created but marked Not counted outside `VEREINO_ENVIRONMENT=production`, with an operator toggle (DD-PR04)? Or no rows at all outside production? | Władek Kuć | phase 1 | decided by default 2026-12-01 (`## Default applied` on #984; the owner may override with `## Owner decision`): rows marked Not counted |
| Q-PR11 | Tiers as operator-edited rows (label + minimum active players) in the operator scope, no prices? Or fixed in configuration? | Władek Kuć | phase 2 | decided by default 2026-12-01 (`## Default applied` on #984; the owner may override with `## Owner decision`): operator-edited rows |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-01-vereino-pilot-register/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row). Never add rows to this section.
