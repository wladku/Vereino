# Pilot club refresh: `seed-pilot --refresh` rolls a pilot club's living history forward to today

**Date**: 2026-12-14
**Status**: Draft (Open Questions answered by autonomous defaults on #1608, 2026-12-14; Q-PF07 needs the owner's yes before phase 3)

> Related: #1608 (this story). Extends: the pilot club seed (`.ai/specs/implemented/2026-11-30-vereino-pilot-club-seed.md`, #968; its command `club_core seed-pilot`, guards, ledger `club_core_pilot_seed_items`, contributors `club_core.pilotSeed.<module>` and their approvals Q-PL01…Q-PL09). Reused: the environment allow-list (#1050), the shell-only slug lookup `lookupClubForOffboarding` (Q-PL03), the session generator `activities.occurrences.generate`, the outline copy `training.outlines.sync_sessions`, `writeGeneration` (`payments/services/generation.ts`), the attendance and text generators of `club_core/lib/pilot-seed/`. Code read: `club_core/services/pilot-seed.ts`, `club_core/cli.ts`, `foundation/lib/pilot-seed.ts`, `foundation/services/pilot-seed.ts`, the seven contributors (`*/services/pilot-seed-contributor.ts`), `activities/lib/activities-rules.ts` (`generationWindow`, `HORIZON_WEEKS`), `activities/lib/substitutions.ts` (`UNSETTLED_AFTER_HOURS`, no lower bound on the reminder), `activities/api/occurrences/route.ts` (`unsettled=1`), `groups/data/entities.ts` (`Group.isActive`, `kind`), the integration fixtures `_fixtures/pilot-seed.ts` and TEST-PL01…PL07, `docs/ops/clubs.md` "Pilot club on staging". Identifiers: requirements `PF-REQ-01…`, decisions `PF-D01…`, questions `Q-PF01…`, tests `TEST-PF01…`, acceptance `PF-AC-01…`.

## TLDR

`yarn mercato club_core seed-pilot --refresh --slug <slug> [--dry-run]` (or `--slugs a,b,c`) rolls a pilot club's living history forward to **today** (the club's time zone): the unmarked sessions of the last 28 days are closed with attendance, group 1 keeps exactly one open session for the **Obecność** reminder, and the next sessions, a cancellation, the matches, a session today or tomorrow, the outlines, this month's fees and a fresh thread per group are added — each only when missing. It is additive (it never deletes or edits what people entered), announces nothing, works on clubs seeded before #968 (no ledger) by finding its actors in the club, and a second run on the same day prints `unchanged`. A later phase runs it every night on staging for the slugs in `VEREINO_PILOT_REFRESH_SLUGS`.

## Problem Statement

- `seed-pilot` anchors the history at its first run (PL-D07, Q-PL06). Two weeks later the test coach signs in to a club where the last two weeks of sessions are open and unmarked (many Obecność reminders), the declared absences, the cancelled session and the upcoming matches lie in the past, and no thread is new.
- Staging runs no scheduler service, so the daily session generator does not run there either: after the generator's horizon (`HORIZON_WEEKS`) the calendar simply ends.
- The pilot clubs seeded before #968 by the maintainers' scripts have no seed ledger and the same problem; today the only fix is SQL by hand.

## Overview and Success Measures

- **Primary outcome:** a maintainer brings any pilot club on staging up to date with one command, without cookie or SQL; a coach who signs in after a refresh sees exactly one attendance reminder, upcoming items ahead and a thread from today.
- **Leading indicators:** refreshes per week; refreshes refused by a guard; `incomplete` refreshes.
- **Baseline:** stale pilots fixed by hand (SQL) or not at all (#1608).
- **Market / product reference:** demo environments of SaaS tools that "roll" sample data to the current date (HubSpot and Pipedrive demo accounts move deal dates; Stripe test clocks advance time explicitly). Adopted: rolling relative to today, additive and idempotent per day. Rejected: shifting existing rows' dates (it would edit what pilot coaches entered) and a test-clock column on every table.

## Goals

- **PF-REQ-01** — `seed-pilot --refresh --slug <slug>` (or `--slugs <slug>,<slug>,…`, at most 20) refreshes each named club and no other tenant; the guards of `seed-pilot` apply per club (staging allow-list before anything is read, a live club by the shell-only slug lookup, the 30-minute lease); `--profile` is refused with `--refresh`.
- **PF-REQ-02** — The anchor is today in the club's time zone. Every step writes only what is missing; a second refresh on the same day writes nothing and prints `unchanged`.
- **PF-REQ-03** — A refresh never deletes or edits a row a person entered: it skips any session where a person entered attendance or a declaration, cancelled and closed sessions, and threads people wrote. Rows the seed or an earlier refresh wrote (listed in the ledger) do not count as entered by a person.
- **PF-REQ-04** — Works without the ledger: groups are the active groups with a weekly training series (groups 1 and 2 the two oldest); the test coach is the coach of those groups whose last name ends with "(test)", else the series' coach; the opponent is the club's oldest live opponent; the test parent is the guardian with a platform account.
- **PF-REQ-05** — Past sessions (step 1): in the 28 days before the anchor, a series date of a found group without a session gets one (as the generator writes it), and every planned session no person touched is closed with each participant's attendance (about 80 % present, 8 % late, 12 % absent) marked by the session's coach; about half of the absences are declared by the guardian, by link, the evening before. Group 1's latest session two or more days back stays open.
- **PF-REQ-06** — Upcoming (steps 2–5): the generator fills the series from the anchor; two absences declared by guardians on the next session (starting at least one hour after the run) of each found group; one session of group 1 in the second week ahead cancelled with a reason unless a session in the next 14 days is already cancelled; an upcoming match of each team group about 12 days ahead with the deadline two days before unless the group has a match in the next 21 days; a past match of group 1 in the last 14 days with score and attendance unless one exists; a session today or tomorrow for the test coach (a one-off training of group 1 tomorrow when neither group trains on either day).
- **PF-REQ-07** — Outlines (step 6): a session outline on group 2's next session when it has none; group 1's series outline copied into its upcoming sessions.
- **PF-REQ-08** — Fees (step 7, phase 2): the current month's charges generated when the month is not; when the previous month is still fully open (no payment on any of its charges), it is paid in its first ten days except three children, never the test parent's.
- **PF-REQ-09** — Messages (step 8, phase 2): one new thread per found group by the test coach, dated the anchor day, unless the group has a thread from the last 7 days.
- **PF-REQ-10** — Nothing is announced: no notification, e-mail, push or in-app message; no domain event from a direct write.
- **PF-REQ-11** — Output: one JSON line per club with `status` (`refreshed`, `unchanged`, `dry-run`, `refused`, `invalid`, `incomplete`), counts per step and the dates the pilot guide refers to: the open session, the next sessions with declared absences, the cancelled session, the upcoming matches. Exit code 1 when any club ends `refused`, `invalid` or `incomplete`.
- **PF-REQ-12** — Phase 3: on staging the worker refreshes the slugs listed in `VEREINO_PILOT_REFRESH_SLUGS` every night at 04:00 Europe/Warsaw; an empty or unset variable turns the job off.

## Non-goals

- Shifting or rewriting dates of existing rows (a coach's own sessions, attendance, payments, threads stay as entered).
- Refreshing people, groups, accounts, consents or memberships: a refresh adds no person and changes no roster.
- Running anywhere but on the staging allow-list of `seed-pilot` (production never, no override flag).
- Removing seeded or refreshed data, or a "reset" of a pilot club.
- Notifications of any kind, also for the test accounts.

## Proposed Solution

1. **The command** — `seed-pilot` gets `--refresh` and `--slugs`. `--refresh` needs exactly one of `--slug` and `--slugs`, refuses `--profile` (`invalid`), and allows `--dry-run`. The environment allow-list runs first, once (`pilotSeedEnvironment`, #1050); clubs then run one after the other, each printing its JSON line; a refused or failed club does not stop the next one (Q-PF06).
2. **Guards per club** — the slug lookup (`lookupClubForOffboarding` + live check: `club_not_found`, `club_deleted`), the lease of `seed-pilot` (same ledger row `lease`, `seed_running`), and the discovery result: no active group with a weekly training series → `refused` `no_groups` (Q-PF03). A refresh does not need the ledger's `anchor` row and never writes one: a club without a ledger is refreshed like a seeded one (PF-REQ-04).
3. **Three stages per club** (`club_core/services/pilot-refresh.ts`):
   1. **Fill** — step `activities.refresh_fill`: the session generator (`activities.occurrences.generate`, job command, `today` = anchor) fills every series from the anchor, as the daily job would; then a found series date in the 28 days before the anchor with no session (staging has no daily generator) gets one written as the generator writes it (`occurrence_date`, instants from the series' times in the club zone, the series' place and coach). Missing found groups are not known yet here, so this step works on every active weekly training series of the club; the next stage narrows.
   2. **Facts** — each contributor's optional `refreshFacts(em, scope, facts)` reads **its own tables only** and adds to one `PilotRefreshFacts` object, in module order: `groups` (active groups oldest first: id, name, kind, created at, current participant ids, coach ids; the oldest live opponent), `people` (persons among those coaches whose last name ends with "(test)"; the guardian of each participant, main payer first; the guardians with a platform account and their wards), `activities` (per group its weekly training series and, from the oldest planned session of the group to 28 days after the anchor, its sessions: id, activity, type, date, instants, status, coach, score, "touched by a person", "has a match"), `training` (sessions and series with an outline), `payments` (fees per group, generated periods, previous month's charges with paid flags), `communication` (the newest thread date per group). "Touched by a person" means at least one live attendance row whose id the ledger does not list (`PilotSeedLedger.seededIds('Attendance')`); a session the seed or a refresh wrote declarations on stays untouched.
   3. **Plan and write** — a pure planner `buildRefreshPlan(facts, anchor, now)` in `club_core/lib/pilot-seed/refresh.ts` picks groups 1 and 2 (the two oldest found groups with a weekly training series), the test coach (the "(test)" coach, else group 1's series coach; PF-REQ-04), and every write with a natural key `refresh:<anchor>:<step>:<…>` (for example `refresh:2026-12-14:close:<occurrence id>`, `refresh:2026-12-14:absence:<occurrence id>:<person id>`, `refresh:2026-12-14:match:next:<group id>`). The contributors then run their refresh steps in a fixed order, one transaction each, asking the ledger for each key as in the seed (`ensure`). Because every step also checks the club's state ("only when missing"), a second refresh on the same day writes nothing (its keys are in the ledger and the state is complete), and a refresh on the next day writes only that day's gap.
4. **Step rules** (anchor = today in the club zone, `now` = the run's instant):
   1. **Close** (`activities.refresh_history`): each planned, untouched session of a found group dated before the anchor is closed (`done`) with each current participant's attendance — `actual` from the seeded generator of the seed (80/8/12, seeded by the session id), marked by the session's coach as `coach`; about half of the absences carry the guardian's declaration `no`, source `link`, 18 hours before the start. The 28-day window bounds the sessions the refresh **creates**; it closes untouched planned sessions of any age (Q-PF01), so an earlier refresh's held session or a past one-off does not leave a second reminder.
   2. **Held session**: group 1's latest series session dated two or more days before the anchor that is planned and untouched stays open. Group 1's sessions dated the day before the anchor stay open too when they ended less than 24 hours before `now` (not a reminder yet; the next refresh holds or closes them), and are closed otherwise. So right after a refresh exactly one session of the found groups is an Obecność reminder (Q-PF02). A held session a person has since touched is left alone and no other is held.
   3. **Next sessions** (`activities.refresh_upcoming`): the first planned session of each found group starting at least one hour after `now` gets two guardian declarations `no` (source `link`, declared at `now`) for two participants without a live attendance row; a session that already has two or more declarations `no` gets none.
   4. **Cancellation**: unless a session of a found group in the next 14 days is cancelled, group 1's first planned untouched series session in days 8–14 after the anchor is cancelled with a reason from the seed's list.
   5. **Matches**: each found group of kind `team` with no match (one-off activity of type `match`) in the 21 days after the anchor gets one about 12 days ahead (the first day from 12 on that is not a series day of the group, at the series' start time; deadline 2880 minutes) against the opponent; group 1 gets a past match in the last 14 days (score and attendance, closed) unless it has a match in that window. No opponent → the step adds the opponent `Rywal (test)` in `groups` first (`groups.refresh_structure`), recorded in the ledger.
   6. **Today or tomorrow**: when neither group 1 nor group 2 has a session on the anchor day or the next day, a one-off training of group 1 tomorrow at group 1's series times, with the test coach.
   7. **Outlines** (`training.refresh_outlines`): group 2's next session without an outline gets a session outline by the test coach (texts from the seed's outline list, rotated by the anchor date); group 1's series outline, when the series has one, is copied into its upcoming planned sessions without an outline by `training.outlines.sync_sessions` (a separate step after the activities steps, because the job runs in its own transaction).
   8. **Fees** (`payments.refresh_fees`, phase 2): the current month is generated through `writeGeneration` under the generation lock unless a live generation of the month exists; when no charge of the previous month's live generation has a payment, the charges are paid as the seed pays them (`pay`), in the month's first ten days, except three children chosen by the seeded generator from the anchor month, never a ward of the test parent. A club without fees writes nothing.
   9. **Messages** (`communication.refresh_messages`, phase 2): each found group whose newest thread is older than 7 days gets one thread by the test coach dated the anchor day at 09:00 (subject and body from the seed's thread list, rotated by the anchor date), participants as the seed computes them from the facts, the author's read marker; no dispatch, no event.
5. **Contributors extended, not new** (PF-D02) — `PilotSeedContributor` gets two optional members: `refreshFacts?(em, scope, facts, ledger)` and `refreshSteps?: { name, apply(em, ctx, plan, ledger) }[]` with names from a new fixed list `PILOT_REFRESH_STEPS` (`groups.refresh_structure`, `activities.refresh_fill`, `activities.refresh_history`, `activities.refresh_upcoming`, `training.refresh_outlines`, `training.refresh_outline_copies`, `payments.refresh_fees`, `communication.refresh_messages`), checked at registration like the seed's. The types `PilotRefreshFacts` and `PilotRefreshPlan` live in `foundation/lib/pilot-seed.ts`. A contributor writes only its own module's tables and reads other modules' ids only from the facts and the plan. `PilotSeedLedger` gets `seededIds(entity)` (the record ids of the ledger rows of an entity).
6. **Direct writes, no events** — as in the seed (PL-D05, Q-PL04): check-off, declarations, cancellation, matches, one-offs, outlines, payments and threads are written through each module's own code and entities, emitting nothing; the generator, the outline copy and the charge generation run through their job paths, which send nothing at write time (the seed already relies on this). Later scheduled jobs (reminders, overdue fees) follow their normal rules, as for any club.
7. **Ledger** — refresh rows go to `club_core_pilot_seed_items` under `refresh:<anchor>:…` keys; no schema change. The run itself is recorded as `refresh:<anchor>` (value = the counts JSON of the first refresh of the day that wrote something).
8. **Output** — per club one JSON line: `{ status, slug, tenantId, organizationId, anchorDate, counts: { <step>: { created, existing } }, groups: [{ id, name }], testCoach: { personId }, openSession, nextSessions: [{ group, date, start, absent }], cancelledSession, upcomingMatches: [{ group, date, start, confirmByHoursBefore }], pastMatch, todayOrTomorrow, warnings }`; `dry-run` prints the planned counts and dates without writing (the fill stage is planned, not run).
9. **Nightly job** (phase 3, Q-PF07) — the worker registers, at start, one repeatable queue job `club_core:pilot-refresh` (cron `0 4 * * *`, Europe/Warsaw) only when `VEREINO_PILOT_REFRESH_SLUGS` is non-empty and the environment allow-list passes; the handler runs the same refresh for each listed slug and logs one line per club. No scheduler service is needed. `VEREINO_PILOT_REFRESH_SLUGS` joins the boot check (refused on production) and `packages/app/.env.example`.
10. **Docs** — `docs/ops/clubs.md`, "Pilot club on staging": the refresh command, the nightly job (phase 3) and what the coach sees after a refresh.

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| PF-D01 A mode of `seed-pilot`, not a new command | same guards, lease, ledger and output style; the approved slug lookup caller (Q-PL03) stays one command | `club_core refresh-pilot` | a second caller of the shell-only lookup to approve and document, duplicate guards |
| PF-D02 Extend the contributors with optional refresh members | module ownership as in PL-D04: each module reads and writes only its tables | one `club_core` service that reads every module's tables | breaks the "no cross-module ORM" rule |
| PF-D03 Find actors in the club (facts), not in the ledger | the clubs seeded by scripts have no ledger; seeded clubs may have been edited by their coaches | require the ledger, refuse otherwise | leaves the older pilots stale, the problem the issue names |
| PF-D04 Additive, "only when missing", keyed by the anchor date | never edits a pilot coach's entries; idempotent per day; a day later fills only the new gap | re-anchor the seed (shift rows) | edits people's data and payment dates |
| PF-D05 Close untouched planned sessions of any age, create only in 28 days | one reminder after every refresh, however stale the club was | close only within 28 days (issue text) | an older open session (an earlier held one, a past one-off) stays a reminder for ever |
| PF-D06 One open session: group 1's latest ≥ 2 days back, yesterday's left only while < 24 h ended | the reminder stays fresh as the days pass; exactly one at run time | keep the first held session until a person marks it | the reminder ages; the guide's "two days back" no longer holds |
| PF-D07 Nightly run as a worker-registered repeatable job (phase 3) | staging has no scheduler service; the worker already runs there | add the scheduler service on staging; a host cron calling the CLI | an extra service for one job; a cron outside the deploy config |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Anchor (refresh) | today's date in the club's time zone at the run | `ClubSettings.timezone` | — |
| Found group | an active group (`is_active`) with an open weekly training series (`type = training`, weekly rule, not ended before the anchor); ordered by the group's creation, oldest first; groups 1 and 2 are the first two | groups, activities | none → `refused no_groups` |
| Test coach | among the found groups' coaches, the person whose last name ends with "(test)" (case-insensitive, trimmed); else group 1's series default coach | people, groups, activities | — |
| Test parent | a guardian of a found group's participant who has a platform account | people | none → no exclusion needed |
| Touched session | a session with a live attendance row the ledger does not list (a person's check-off or declaration, by any source) | activities + ledger | skipped by every step |
| Held session | the one session left open on purpose (PF-D06) | plan | — |
| Match in a window | a session of a one-off activity of type `match` of the group, not cancelled, dated in the window | activities | — |
| Fully open month | a live generation of the month whose charges carry no payment | payments | otherwise the month is left as it is |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Operator (shell on a staging host) | `seed-pilot --refresh` | each club found by its slug; shell only, never a request | none (shell access, as `seed-pilot`) |
| Worker (phase 3) | the nightly refresh of the listed slugs | the same slug lookup, run by the worker process, never from a request (Q-PF07) | none |

Scope: `tenantId` and `organizationId` come only from the slug lookup's row of each club; every contributor gets that scope object. The refresh adds no caller to the lookup in phases 1–2 (it is `seed-pilot`, Q-PL03); phase 3 adds the worker as a caller and needs the owner's approval and an `AGENTS.md` line (Q-PF07).

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Module | Seam | Why |
|---|---|---|---|---|
| Guards, lease, ledger, CLI | reuse + extend | `club_core` | function | same command |
| Refresh plan (pure) | app-own | `club_core/lib/pilot-seed/refresh.ts` | — | deterministic, unit-tested |
| Refresh members of contributors | extend | `foundation` types; `groups`, `people`, `activities`, `training`, `payments`, `communication` | optional DI token `club_core.pilotSeed.<module>` | ownership |
| Session generation | reuse | `activities.occurrences.generate` | job command | as the daily job |
| Outline copy | reuse | `training.outlines.sync_sessions` | job command | copy rules stay in training |
| Charge generation, payments | reuse | `writeGeneration`, the seed's `pay` | function | invariants stay clean |
| Attendance, names, texts | reuse | `club_core/lib/pilot-seed/{calendar,messages}.ts` | function | one source of fictional data |

## Architecture and Data Flow

```text
operator shell -> yarn mercato club_core seed-pilot --refresh --slugs a,b
  -> environment allow-list (once)
  -> for each slug:
       slug lookup -> lease
       -> activities.refresh_fill (generator to the horizon, missing series dates of the 28 days)
       -> facts: groups -> people -> activities -> training -> payments -> communication   (each its own tables)
       -> plan = buildRefreshPlan(facts, anchor, now)                                      (pure)
       -> dry run? print plan, stop
       -> refresh steps in PILOT_REFRESH_STEPS order, one transaction each, ledger keys refresh:<anchor>:…
       -> print the club's JSON line; release the lease
```

- **Transactions:** one per step, as in the seed; a failure ends the club `incomplete` with the step and code; a re-run continues (keys and state).
- **Compatibility:** additive CLI options; optional contributor members; no route, event payload or schema change.

## User Journeys

### Journey J-PF01 — Operator refreshes the pilots

1. `seed-pilot --refresh --slugs orly-testowo,sokoly-probne --dry-run` prints per club the planned counts and dates.
2. Without `--dry-run`: `refreshed` per club with counts and the dates; a second run the same day prints `unchanged`.
3. Failure: an unknown slug → that club `refused club_not_found`, the next club still runs, exit 1; on production → `environment_refused`, nothing read.

### Journey J-PF02 — The coach after a refresh

1. Today shows a session today or tomorrow and one Obecność reminder (group 1's session two or more days back).
2. The calendar shows the last four weeks closed with attendance, the next sessions with two declared absences, a cancelled session in the second week, an upcoming match per team group, a past match of group 1 in the last two weeks.
3. Phase 2: this month's fees exist; each group has a thread from today.
4. A session the coach marked themselves, and their own thread, are as they left them.

## UI and Interaction Contracts

N/A — no new or changed page.

## Data Models

No schema change. New ledger keys in `club_core_pilot_seed_items`: `refresh:<anchor>` and `refresh:<anchor>:<step>:<id or index>` (`item_key` pattern and length unchanged: ids are UUIDs, total ≤ 200 characters). No personal data in keys.

## API, Command, and Error Contracts

| Method / command | Path / ID | Auth | Input | Success | Errors | Requirements |
|---|---|---|---|---|---|---|
| CLI | `yarn mercato club_core seed-pilot --refresh` | shell | `--slug` or `--slugs` (≤ 20, comma-separated), `--dry-run` | one JSON line per club: `refreshed`, `unchanged`, `dry-run` | `invalid` (arguments; `--profile` with `--refresh`), `refused` (`environment_refused`, `club_not_found`, `club_deleted`, `seed_running`, `no_groups`), `incomplete` (step, code); exit 1 if any | PF-REQ-01…11 |
| type | `PilotSeedContributor.refreshFacts?`, `.refreshSteps?` | internal | facts / plan / ledger | — | a thrown module error → `incomplete` | PF-REQ-04…09 |
| type | `PilotSeedLedger.seededIds(entity)` | internal | entity name | set of ids | — | PF-REQ-03 |
| env (phase 3) | `VEREINO_PILOT_REFRESH_SLUGS` | worker | comma-separated slugs | nightly job on | boot check refuses it on production | PF-REQ-12 |

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Idempotency |
|---|---|---|---|---|
| refresh | `club_core` CLI | contributors | rows + ledger | per anchor key and club state |
| fill | `activities` contributor | `activities.occurrences.generate` | sessions to the horizon | unique (activity, date) |
| outline copy | `training` contributor | `training.outlines.sync_sessions` | outlines on upcoming sessions | the job keeps existing outlines |
| nightly (phase 3) | worker repeatable job | the refresh | as above | as above |

No domain events and no notifications from direct writes (PF-REQ-10).

## Security, Privacy, and Compliance

- Shell only in phases 1–2; staging allow-list first; scope only from the slug lookup; each module reads its own tables.
- Additive: no deletion, no edit of rows a person entered (TEST-PF01 checks a coach's check-off, a guardian's declaration and a thread stay byte-for-byte equal).
- All written people data are references to existing fictional persons; thread texts and reasons are fixed Polish texts.
- Phase 3: a worker-side caller of the slug lookup, staging only, listed slugs only (Q-PF07, Ask First).

## Integration Coverage

| Test ID | Level | Setup | Actions | Assertions | Requirements |
|---|---|---|---|---|---|
| TEST-PF01 | integration (CLI) | a club seeded by `seed-pilot`, then its dated rows moved back 28 days (sessions, attendance, activities' first days, threads, the ledger anchor: "four weeks later"); a coach's check-off on one planned past session and a guardian's declaration on the next session, written as the routes write them | `seed-pilot --refresh --slug`, then again | first `refreshed`; every session of the last 28 days closed or held; exactly one reminder (`GET /api/activities/occurrences?unsettled=1` as the test coach); next sessions with two declared absences ahead of now; a cancelled session in the next 14 days; an upcoming match per team group; a session today or tomorrow; the coach's and the guardian's rows unchanged; no captured e-mail; the second run `unchanged` with equal row counts | PF-REQ-01…07, 10, 11 |
| TEST-PF02 | integration (CLI) | a seeded club whose ledger rows are deleted (a club "of the older scripts") and dated rows moved back 28 days | `--refresh` | `refreshed`; the same assertions on history and upcoming items; a second run `unchanged` | PF-REQ-04 |
| TEST-PF03 | security | two clubs; environment variants | `--refresh --slugs <unknown>,<club A>`; `VEREINO_ENVIRONMENT=production`; `--profile` with `--refresh`; a club without groups | unknown → `refused` and A still refreshed, exit 1; production → `environment_refused`; `invalid`; `no_groups`; club B's rows unchanged | PF-REQ-01 |
| TEST-PF04 | integration | as TEST-PF01 (phase 2) | `--refresh` | current month generated once; previous month paid except three when it was fully open; one thread per group dated today, none for a group with a thread from the last 7 days; `payments.invariants.verify` clean | PF-REQ-08, 09 |
| TEST-PF05 | integration (worker) | phase 3 | run the job handler with `VEREINO_PILOT_REFRESH_SLUGS` | the listed club refreshed; unset variable → no job registered | PF-REQ-12 |

Unit tests (100 % lines, branches, functions): `club_core/lib/pilot-seed/refresh.ts` (group choice, test coach fallback, held session across the 24-hour edge, close set, next-session absences, cancellation guard, match day choice and 21-day guard, past match guard, today-or-tomorrow, outline choice, unpaid three, thread guard, keys unique and ≤ 200 characters, DST and month ends), the CLI argument parser, `checkPilotRefreshSteps`.

## Implementation Phases

### Phase 1 — Refresh command: calendar and outlines

- **Depends on:** none (no blocking question).
- **Outcome:** `seed-pilot --refresh` with `--slug`/`--slugs`, guards, fill, facts, plan, steps 1–6 (history, held session, next sessions, cancellation, matches, today or tomorrow, outlines), output, dry run.
- **Deliverables:** `club_core/lib/pilot-seed/refresh.ts` + tests; `club_core/services/pilot-refresh.ts`; CLI options; `foundation/lib/pilot-seed.ts` refresh types, `PILOT_REFRESH_STEPS`, `checkPilotRefreshSteps`; `seededIds` on the ledger; refresh members in `groups`, `people`, `activities`, `training`; `docs/ops/clubs.md` (refresh, what the coach sees); `BACKWARD_COMPATIBILITY.md` row update for the `seed-pilot` CLI.
- **Tests:** TEST-PF01, TEST-PF02, TEST-PF03.
- **Validation:** `yarn generate`, `yarn verify`, `yarn test:integration:vereino --filter TEST-PF01` (each id in turn).
- **Exit gate:** TEST-PF01/02/03 green.

### Phase 2 — Fees and messages

- **Depends on:** phase 1 merged.
- **Outcome:** steps 7 and 8; output counts for them; docs.
- **Deliverables:** refresh members in `payments` and `communication`; planner extension; docs.
- **Tests:** TEST-PF04, TEST-PF01 extended (second run `unchanged` with fees and threads).
- **Exit gate:** TEST-PF04 green.

### Phase 3 — Nightly refresh on staging

- **Depends on:** phase 1 merged; Q-PF07 answered by the owner (Ask First: a new worker-side caller of the slug lookup, a new environment variable).
- **Outcome:** the repeatable worker job, the boot check and `.env.example` entry, `AGENTS.md` exception line, docs (the nightly job).
- **Tests:** TEST-PF05.
- **Exit gate:** TEST-PF05 green; on staging the job log shows the listed clubs refreshed at 04:00.

## Requirement Traceability

| Requirement | Journey | Contracts | Phase | Tests | Acceptance |
|---|---|---|---|---|---|
| PF-REQ-01 | J-PF01 | CLI, slug lookup | 1 | TEST-PF01, 03 | PF-AC-01 |
| PF-REQ-02 | J-PF01 | ledger keys, state checks | 1 | TEST-PF01, 02 | PF-AC-02 |
| PF-REQ-03 | J-PF02 | touched session, `seededIds` | 1 | TEST-PF01 | PF-AC-03 |
| PF-REQ-04 | J-PF01 | facts | 1 | TEST-PF02 | PF-AC-04 |
| PF-REQ-05 | J-PF02 | activities refresh steps | 1 | TEST-PF01, 02 | PF-AC-05 |
| PF-REQ-06 | J-PF02 | activities refresh steps | 1 | TEST-PF01, 02 | PF-AC-05 |
| PF-REQ-07 | J-PF02 | training refresh steps | 1 | TEST-PF01 | PF-AC-05 |
| PF-REQ-08 | J-PF02 | payments refresh step | 2 | TEST-PF04 | PF-AC-06 |
| PF-REQ-09 | J-PF02 | communication refresh step | 2 | TEST-PF04 | PF-AC-06 |
| PF-REQ-10 | J-PF02 | direct writes | 1, 2 | TEST-PF01, 04 | PF-AC-03 |
| PF-REQ-11 | J-PF01 | output | 1, 2 | TEST-PF01, 03 | PF-AC-01 |
| PF-REQ-12 | — | worker job, env | 3 | TEST-PF05 | PF-AC-07 |

## Rollout, Migration, and Rollback

- No migration. The command does nothing until an operator runs it; production refuses it.
- Rollback: drop the `--refresh` option; ledger rows under `refresh:` keys are inert.
- Phase 3 is off until `VEREINO_PILOT_REFRESH_SLUGS` is set on staging.

## Risks and Tradeoffs

| Risk | Impact | Mitigation | Residual |
|---|---|---|---|
| A pilot coach's own planned session (one-off they created) gets closed with fictional attendance | their plan looks marked | only untouched sessions of found groups; a refresh closes sessions dated before today only; docs tell the operator to refresh only pilot clubs | a coach who planned a session and never marked it sees it closed |
| Scheduled jobs mail the test accounts after a refresh (declaration reminders for new upcoming matches) | e-mails reach test addresses | refresh sends nothing; the seed's guidance on test addresses holds | expected |
| Direct writes drift from command invariants | screen breaks | reuse of module `lib/` rules; TEST-PF01 reads through the real routes | as in the seed |
| A club with odd data (no series coach, a group without participants) | thinner refresh | the planner skips what it cannot place and adds a warning per skipped item | low |

## Acceptance Criteria

- [ ] **PF-AC-01** — `--refresh` writes only into the named clubs; unknown slugs are refused per club with exit 1, the others still refreshed; the JSON line carries the counts and the dates of PF-REQ-11. Evidence: TEST-PF01, TEST-PF03.
- [ ] **PF-AC-02** — A second refresh on the same day prints `unchanged` and row counts are equal. Evidence: TEST-PF01, TEST-PF02.
- [ ] **PF-AC-03** — Nothing a person entered changed, and no e-mail was captured. Evidence: TEST-PF01.
- [ ] **PF-AC-04** — A club without a ledger is refreshed. Evidence: TEST-PF02.
- [ ] **PF-AC-05** — After a refresh the last 28 days are closed except exactly one reminder; next sessions with two declared absences, a cancellation, matches, a session today or tomorrow and the outlines lie ahead. Evidence: TEST-PF01, TEST-PF02.
- [ ] **PF-AC-06** — Current month generated; a fully open previous month paid except three; one thread per stale group dated today. Evidence: TEST-PF04.
- [ ] **PF-AC-07** — The nightly job refreshes the listed slugs on staging and is off without the variable. Evidence: TEST-PF05.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| `AGENTS.md`, `BACKWARD_COMPATIBILITY.md`, the seed spec's approvals reviewed | pass | Q-PL01…Q-PL09 cover the guards, the slug lookup, direct writes and silence for phases 1–2 |
| Data, CLI, jobs and tests consistent | pass | traceability table |
| Each phase ships a working command | pass | phases 1–3 |
| Platform reuse first | pass | generator, outline copy, `writeGeneration` |
| UI contracts | pass | N/A |

Verdict: `Draft — phases 1 and 2 have no blocking question; phase 3 waits for the owner's answer to Q-PF07`.

## Open Questions

Every question has an autonomous default (applied in the design above, posted on #1608). ⚠ marks an Ask First item.

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-PF01 | Close untouched planned sessions of the found groups of any age (recommended: one reminder however stale the club), or only those of the last 28 days, as the issue says? | Władek Kuć | no | 2026-12-14 — autonomous default: any age; the refresh creates missing sessions only in the 28 days |
| Q-PF02 | Which session stays open: group 1's latest session two or more days back, with yesterday's sessions of group 1 left open while they ended less than 24 hours ago (recommended), or the first held session until a person marks it? | Władek Kuć | no | 2026-12-14 — autonomous default: latest ≥ 2 days back, re-chosen each refresh |
| Q-PF03 | A club with no active group with a weekly training series: refuse `no_groups` (recommended) or refresh only fees and messages? | Władek Kuć | no | 2026-12-14 — autonomous default: refuse |
| Q-PF04 | A club without an opponent: add `Rywal (test)` for the matches (recommended) or skip the matches with a warning? | Władek Kuć | no | 2026-12-14 — autonomous default: add one, recorded in the ledger |
| Q-PF05 | `--refresh` takes no profile; the texts (cancel reason, outline, thread) come from the seed's fixed lists, rotated by the anchor date (recommended), or should it accept `--profile` for texts? | Władek Kuć | no | 2026-12-14 — autonomous default: no profile |
| Q-PF06 | With `--slugs`, a refused or failed club does not stop the others and the exit code is 1 when any club failed (recommended), or stop at the first failure? | Władek Kuć | no | 2026-12-14 — autonomous default: continue, exit 1 |
| Q-PF07 | ⚠ The nightly refresh: a repeatable job the worker registers itself at 04:00 Europe/Warsaw for the slugs in `VEREINO_PILOT_REFRESH_SLUGS`, off when empty, refused on production by the boot check (recommended) — which adds the worker as a caller of the shell-only slug lookup (Q-PL03 approved it for the shell only) and a new environment variable — or the scheduler service on staging, or a host cron calling the CLI? | Władek Kuć | phase 3 | pending — needs the owner's yes (Ask First: lookup caller outside the shell, new variable) |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-14-vereino-pilot-club-refresh/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row). Never add rows to this section; the first entry is `2026-12-14-initial-draft.md`.
