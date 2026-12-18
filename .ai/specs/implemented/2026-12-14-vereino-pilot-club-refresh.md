# Pilot club refresh: `seed-pilot --refresh` rolls a pilot club's living history forward to today

**Date**: 2026-12-14
**Status**: Implemented (Open Questions answered by autonomous defaults on #1608, 2026-12-14; Q-PF07 approved by the owner on #1608, 2026-12-14)

> Related: #1608 (this story). Extends: the pilot club seed (`.ai/specs/implemented/2026-11-30-vereino-pilot-club-seed.md`, #968; its command `club_core seed-pilot`, guards, ledger `club_core_pilot_seed_items`, contributors `club_core.pilotSeed.<module>` and their approvals Q-PL01…Q-PL09). Reused: the environment allow-list (#1050), the shell-only slug lookup `lookupClubForOffboarding` (Q-PL03), the session generator's rules (`expandOccurrences`, the unique slot; the generator itself is not run, PF-D08), the outline copy `training.outlines.sync_sessions`, `writeGeneration` (`payments/services/generation.ts`), the attendance and text generators of `club_core/lib/pilot-seed/`. Code read: `club_core/services/pilot-seed.ts`, `club_core/cli.ts`, `foundation/lib/pilot-seed.ts`, `foundation/services/pilot-seed.ts`, the seven contributors (`*/services/pilot-seed-contributor.ts`), `activities/lib/activities-rules.ts` (`generationWindow`, `HORIZON_WEEKS`), `activities/lib/substitutions.ts` (`UNSETTLED_AFTER_HOURS`, no lower bound on the reminder), `activities/api/occurrences/route.ts` (`unsettled=1`), `groups/data/entities.ts` (`Group.isActive`, `kind`), the integration fixtures `_fixtures/pilot-seed.ts` and TEST-PL01…PL07, `docs/ops/clubs.md` "Pilot club on staging". Identifiers: requirements `PF-REQ-01…`, decisions `PF-D01…`, questions `Q-PF01…`, tests `TEST-PF01…`, acceptance `PF-AC-01…`.

## TLDR

`yarn mercato club_core seed-pilot --refresh --slug <slug> [--dry-run]` (or `--slugs a,b,c`) rolls a pilot club's living history forward to **today** (the club's time zone): the unmarked sessions of the last 28 days are closed with attendance, group 1 keeps exactly one open session for the **Obecność** reminder, and the next sessions, a cancellation, the matches, a session today or tomorrow, the outlines, this month's fees and a fresh thread per group are added — each only when missing. It is additive (it never deletes or edits what people entered), announces nothing, works on clubs seeded before #968 (no ledger) by finding its actors in the club, and a second run on the same day prints `unchanged`. A later phase runs it every night on staging for the slugs in `VEREINO_PILOT_REFRESH_SLUGS`.

## Problem Statement

- `seed-pilot` anchors the history at its first run (PL-D07, Q-PL06). Two weeks later the test coach signs in to a club where the last two weeks of sessions are open and unmarked (many Obecność reminders), the declared absences, the cancelled session and the upcoming matches lie in the past, and no thread is new.
- The issue reports that staging runs no scheduler service. The app enables `@open-mercato/scheduler` inside the worker (`yarn mercato queue worker --all`), so whether the daily club jobs (the session generator among them) run on staging is to be checked (phase 3 checked it, 2026-12-15: they do — staging's worker runs with `QUEUE_STRATEGY=async`, the scheduler keeps its schedules as BullMQ repeatable jobs in Redis, synced when the worker's container starts, and the worker processes them; `docs/ops/deploy.md` lists the 06:00 and 09:00 club jobs as running there); the refresh does not depend on it either way: it writes the missing sessions of the 28 days before and after the anchor itself.
- The pilot clubs seeded before #968 by the maintainers' scripts have no seed ledger and the same problem; today the only fix is SQL by hand.

## Overview and Success Measures

- **Primary outcome:** a maintainer brings any pilot club on staging up to date with one command, without cookie or SQL; a coach who signs in after a refresh sees exactly one attendance reminder, upcoming items ahead and a thread from today.
- **Leading indicators:** refreshes per week; refreshes refused by a guard; `incomplete` refreshes.
- **Baseline:** stale pilots fixed by hand (SQL) or not at all (#1608).
- **Market / product reference:** demo environments of SaaS tools that "roll" sample data to the current date (HubSpot and Pipedrive demo accounts move deal dates; Stripe test clocks advance time explicitly). Adopted: rolling relative to today, additive and idempotent per day. Rejected: shifting existing rows' dates (it would edit what pilot coaches entered) and a test-clock column on every table.

## Goals

- **PF-REQ-01** — `seed-pilot --refresh --slug <slug>` (or `--slugs <slug>,<slug>,…`, at most 20) refreshes each named club and no other tenant; the guards of `seed-pilot` apply per club (staging allow-list before anything is read, a live club by the shell-only slug lookup, the 30-minute lease); `--profile` is refused with `--refresh`.
- **PF-REQ-02** — The anchor is today in the club's time zone. Every step writes only what is missing; a second refresh on the same day writes nothing and prints `unchanged`.
- **PF-REQ-03** — A refresh never deletes a row and never changes what a person entered: it skips any session where a person checked attendance off (a live attendance row with `actual` set that the ledger does not list), cancelled and closed sessions, and threads people wrote. A declaration stays as declared: when the refresh closes a session it fills only `actual` on a declaration row (`absent` for a declared `no`), as a coach's check-off does.
- **PF-REQ-04** — Works without the ledger: groups are the active groups with a weekly training series (groups 1 and 2 the two oldest); the test coach is the coach of those groups whose last name ends with "(test)", else the series' coach; the opponent is the club's oldest live opponent; the test parent's wards are the wards of every guardian with a platform account.
- **PF-REQ-05** — Past sessions (step 1): in the 28 days before the anchor, a series date of a found group without a session gets one (as the generator writes it), and every planned session no person touched is closed with each participant's attendance (about 80 % present, 8 % late, 12 % absent) marked by the session's coach; about half of the absences are declared by the guardian, by link, the evening before. Group 1's latest session two or more days back stays open, and so do group 1's sessions dated the day before the anchor (the next refresh holds or closes them).
- **PF-REQ-06** — Upcoming (steps 2–5): the missing series sessions of the 28 days after the anchor are written; two absences declared by guardians on the next session of each found group (its first planned series session dated after the anchor, so at least an hour after the run and the same all day; never a one-off such as the training tomorrow or a match, which the refresh adds itself and a second run would otherwise take as the next session, #1722); one session of group 1 in the second week ahead cancelled with a reason unless a session in the next 14 days is already cancelled; an upcoming match of each team group about 12 days ahead with the deadline two days before unless the group has a match in the next 21 days; a past match of the oldest found team group in the last 14 days with score and attendance unless that group has one (matches are for `team` groups only, `typeAllowedForGroup`); a session today or tomorrow for the test coach (a one-off training of group 1 tomorrow when neither group trains on either day).
- **PF-REQ-07** — Outlines (step 6): a session outline on group 2's next session when it has none; group 1's series outline copied into its upcoming sessions.
- **PF-REQ-08** — Fees (step 7, phase 2): the current month's charges generated when the month is not; when the previous month is still fully open (no payment on any of its charges), it is paid in its first ten days except three children, never the test parent's.
- **PF-REQ-09** — Messages (step 8, phase 2): one new thread per found group by the test coach, dated the anchor day, unless the group has a thread from the last 7 days.
- **PF-REQ-10** — Nothing is announced: no notification, e-mail, push or in-app message; no domain event from a direct write.
- **PF-REQ-11** — Output: one JSON line per club with `status` (`refreshed`, `unchanged`, `dry-run`, `refused`, `invalid`, `incomplete`), counts per step and the dates the pilot guide refers to: the open session, the next sessions with declared absences, the cancelled session, the upcoming matches. Exit code 1 when any club ends `refused`, `invalid` or `incomplete`.
- **PF-REQ-12** — Phase 3: on staging the worker refreshes the slugs listed in `VEREINO_PILOT_REFRESH_SLUGS` every night at 04:00 Europe/Warsaw; an empty or unset variable turns the job off.
- **PF-REQ-13** — Phase 4, parent lifts demo (#1686): the seed and the refresh give each team group of the test parent's children a near away match two to four days after the anchor (the first Saturday or Sunday of that window, else the fourth day) at a fictional typed venue (`is_away`, no club place), with the deadline a day before and a guardian's final "yes" for every participant but the test parent's wards (the Transport tab's children without a lift), unless the group has a planned away match in the next four days; away matches never count as the regular upcoming match, and a past one closes with the club winning. With the seed profile's `lifts` flag (default `true`) the seed switches lifts on, records `join_lifts` for two fictional families of group 1 (never the test parent: the consent has no source that could mark it as seeded, so the presenter gives it), their notice acknowledgements, an open offer and an open request on group 1's near match; the refresh adds an offer and a request on the first match it adds while lifts are on, by the first two families of the group who joined lifts (never the test parent, never a consent written). Both outputs name the match (`liftsMatch`).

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
   1. **Facts** — each contributor's optional `refreshFacts(ctx, facts, ledger)` reads **its own tables only** and adds to one `PilotRefreshFacts` object, in the order of `PILOT_REFRESH_FACT_MODULES`: `groups` (active groups oldest first: id, name, kind, created at, participant memberships with their dates, coach ids; the oldest live opponent and its name), `people` (the persons among those coaches whose last name ends with "(test)", matched in memory after decryption, since `last_name` is encrypted; the guardian of each participant, main payer first; the wards of every guardian with a platform account), `activities` (below), `training` (which sessions and series have an outline), and in phase 2 `payments` and `communication`.
   2. **Fill** — the `activities` facts first write, for each active group's weekly training series (a weekly rule, type `training`, active), every series date from 28 days before to 28 days after the anchor that has no live, attached session, **directly** as the generator writes a session (date, instants from the series' times in the club zone, place, coach, gathering and deadline minutes), in its own transaction, emitting nothing. The refresh does **not** run `activities.occurrences.generate`: its `activities.occurrence.generated` event moves external rental requests to `superseded` and e-mails the renter (`facilities/subscribers/supersede-requests.ts`) and re-applies open absence notices, which notify (`activities/subscribers/apply-absence-notices-on-generated.ts`); a live pilot club may hold both (PF-D08). Then they read, per active group, its weekly training series (weekdays from the rule, times, place, section, coach) and its sessions from the oldest planned one to 28 days after the anchor: id, activity, type, series or one-off, date, instants and wall times, status, coach, "touched", the persons with a live attendance row and the count of declarations `no`. "Touched" means a live attendance row with `actual` set whose id the ledger does not list (`PilotSeedLedger.seededIds('Attendance')`): a person's check-off. In a dry run the fill writes nothing and adds the missing dates to the facts as planned sessions, so the dry run plans what the real run would.
   3. **Plan and write** — a pure planner `buildRefreshPlan(facts)` in `club_core/lib/pilot-seed/refresh.ts` picks groups 1 and 2 (the two oldest found groups with a weekly training series), the test coach (the "(test)" coach, else group 1's series coach, else a coach of group 1; none → `refused no_coach`), and every write with a natural key `refresh:<anchor>:<step>:<…>` (for example `refresh:2026-12-14:close:<occurrence id>`, `refresh:2026-12-14:absence:<occurrence id>:<person id>`, `refresh:2026-12-14:match:next:<group id>`). The contributors then run their refresh steps in a fixed order, one transaction each, asking the ledger for each key as in the seed (`ensure`). Because every step also checks the club's state ("only when missing"), a second refresh on the same day writes nothing (its keys are in the ledger and the state is complete), and a refresh on the next day writes only that day's gap.
4. **Step rules** (anchor = today in the club zone, `now` = the run's instant):
   1. **Close** (`activities.refresh_history`): each planned, untouched session of a found group dated before the anchor is closed (`done`) with each participant's attendance (memberships valid that day), marked by the session's coach (else the test coach) as `coach`: a participant without a row gets a new one — `actual` from the seed's shares (80/8/12, seeded by the anchor and the session id), and about half of the absences a guardian's declaration `no`, source `link`, 18 hours before the start; a participant who already has a row (a declaration) keeps it as declared and gets only `actual` (`absent` for `no`, else the drawn outcome). A closed match also gets the seed's score 3:1. The 28-day window bounds the sessions the refresh **creates**; it closes untouched planned sessions of any age (Q-PF01), so an earlier refresh's held session or a past one-off does not stay a second reminder.
   2. **Held sessions** (PF-D06, Q-PF02): group 1's latest series session dated two or more days before the anchor that is planned and untouched stays open — the Obecność reminder. Group 1's sessions dated the day before the anchor stay open too: they are not a reminder for most of the day, and the next day's refresh holds the latest of them and closes the one held before. The choice depends on the date only, so every refresh of the same day plans the same writes. Right after a refresh exactly one session of the found groups is a reminder, unless group 1 trained the day before and that session ended more than 24 hours before the reader looks.
   3. **Next sessions** (`activities.refresh_upcoming`): the first planned session of each found group dated after the anchor gets guardian declarations `no` (source `link`, declared at the run's instant) for participants without a live attendance row, until it has two; the wards of a guardian with a platform account are chosen last.
   4. **Cancellation**: unless a session of a found group in the next 14 days is cancelled, group 1's first planned untouched series session in days 8–14 after the anchor is cancelled with a reason from the seed's list.
   5. **Matches**: each found group of kind `team` with no match (a session of type `match`, not cancelled) in the 21 days after the anchor gets one about 12 days ahead (the first day from day 12, within a week, when no found group trains, else when the group itself does not; 10:00, 12:00 … by group; deadline 2880 minutes) against the opponent; the oldest found team group gets a past match in the last 14 days (the latest day three or more days back when it does not train; score 3:1 and attendance, closed) unless it has a match in that window. A club without a team group gets no match. No opponent → `groups.refresh_structure` adds `Rywal (test)` once, under the ledger key `refresh:opponent`, from which the activities step reads its id.
   6. **Today or tomorrow**: when neither group 1 nor group 2 has a session on the anchor day or the next day, a one-off training of group 1 tomorrow at group 1's series times, with the test coach.
   7. **Outlines** (`training.refresh_outlines`): group 2's next session without an outline gets a session outline by the test coach (texts from the seed's outline list, rotated by the anchor date); group 1's series outline, when the series has one, is copied into its upcoming planned sessions without an outline by `training.outlines.sync_sessions` (a separate step after the activities steps, because the job runs in its own transaction).
   8. **Fees** (`payments.refresh_fees`, phase 2): the current month is generated through `writeGeneration` under the generation lock unless a live generation of the month exists; when no charge of the previous month's live generation has a payment, the charges are paid as the seed pays them (`pay`), in the month's first ten days, except three children chosen by the seeded generator from the anchor month, never a ward of the test parent. A club without fees writes nothing.
   9. **Messages** (`communication.refresh_messages`, phase 2): each found group whose newest thread is older than 7 days gets one thread by the test coach dated the anchor day at 09:00, or at the run's instant when the run is earlier (the nightly run at 04:00 never dates a thread in the future); subject and body from a fixed list of refresh thread texts in `club_core/lib/pilot-seed/messages.ts`, rotated by the anchor date (the seed's own threads name a match and a season start, which go stale); participants as the seed computes them, from the facts: the group's participants on the anchor day, every guardian of each, the group's coaches; the author's read marker; no dispatch, no event.
5. **Contributors extended, not new** (PF-D02) — `PilotSeedContributor` gets two optional members: `refreshFacts?(ctx, facts, ledger)` and `refreshSteps?: { name, apply(em, ctx, plan, ledger) }[]` with names from a new fixed list `PILOT_REFRESH_STEPS` (`groups.refresh_structure`, `activities.refresh_history`, `activities.refresh_upcoming`, `training.refresh_outlines`, `training.refresh_outline_copies`; phase 2 adds `payments.refresh_fees`, `communication.refresh_messages`), checked at registration like the seed's. The types `PilotRefreshFacts` and `PilotRefreshPlan` live in `foundation/lib/pilot-seed.ts`. A contributor writes only its own module's tables and reads other modules' ids only from the facts and the plan. `PilotSeedLedger` gets `seededIds(entity)` (the record ids of the ledger rows of an entity).
6. **Direct writes, no events** — as in the seed (PL-D05, Q-PL04): sessions, check-off, declarations, cancellation, matches, one-offs, outlines, payments and threads are written through each module's own code and entities, emitting nothing. Unlike the seed, the refresh runs on clubs that live, so it does not run the session generator (its event has side effects in a live club, PF-D08). The outline copy `training.outlines.sync_sessions` and, in phase 2, the charge generation path send nothing at write time. Later scheduled jobs (reminders, overdue fees) follow their normal rules, as for any club.
7. **Ledger** — refresh rows go to `club_core_pilot_seed_items` under `refresh:<anchor>:…` keys (and `refresh:opponent`); no schema change. The ledger is read once at the start of a club's run, so `seededIds` sees the seed's and every earlier refresh's rows.
8. **Output** — per club one JSON line (with `--slugs` several lines, one per club, in the given order): `{ status, slug, tenantId, organizationId, anchorDate, counts: { <step>: { created, existing } }, groups: [{ id, name }], testCoach: { personId }, openSession, nextSessions: [{ group, date, start, absent }], cancelledSession, upcomingMatches: [{ group, date, start, confirmByHoursBefore }], pastMatch, todayOrTomorrow, warnings }`; `dry-run` prints the planned counts and dates without writing (the fill is planned in memory).
9. **Nightly job** (phase 3, Q-PF07, approved by the owner on #1608, 2026-12-14) — one system-scope schedule of the platform scheduler, `club_core:pilot-refresh` (cron `0 4 * * *`, Europe/Warsaw, target queue `club_core-pilot-refresh`, stable id from the key `club_core:pilot-refresh:system`), runs the worker `club_core/workers/pilot-refresh.ts`, whose handler (`runNightlyPilotRefresh` in `club_core/services/pilot-refresh-nightly.ts`) runs the same refresh (`runPilotRefresh`) for each slug of `VEREINO_PILOT_REFRESH_SLUGS` (parsed like `--slugs`, at most 20) one after the other, logs one line per club, and never throws into the queue (a failed club is logged, the next one runs, the next night tries again). The job payload carries no scope and is not read. The worker registers the schedule at start: `scripts/vereino-worker.sh` runs `club_core pilot-refresh-nightly schedule` while the variable is set (a failure is logged and the worker starts anyway); a run that finds the job off (variable emptied) or refused (outside the seed's staging allow-list, `pilotRefreshNightly` in `club_core/lib/pilot-seed/nightly.ts`) refreshes nothing and removes the schedule. `pilot-refresh-nightly run` does by hand what the job does. Staging runs the scheduler inside its worker already (see *Problem Statement*), so no extra service is needed. It is not a club job of the many-clubs sweep (DD-M07): a club job runs for every club, while this one runs for a short list of staging clubs found by slug; the club job alternative was offered in Q-PF07 and not chosen. `VEREINO_PILOT_REFRESH_SLUGS` joins the boot check (refused on any host whose marker is not `staging`), `packages/app/.env.example` and `docs/ops/deploy.md`.
10. **Docs** — `docs/ops/clubs.md`, "Pilot club on staging": the refresh command, the nightly job (phase 3) and what the coach sees after a refresh.

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| PF-D01 A mode of `seed-pilot`, not a new command | same guards, lease, ledger and output style; the approved slug lookup caller (Q-PL03) stays one command | `club_core refresh-pilot` | a second caller of the shell-only lookup to approve and document, duplicate guards |
| PF-D02 Extend the contributors with optional refresh members | module ownership as in PL-D04: each module reads and writes only its tables | one `club_core` service that reads every module's tables | breaks the "no cross-module ORM" rule |
| PF-D03 Find actors in the club (facts), not in the ledger | the clubs seeded by scripts have no ledger; seeded clubs may have been edited by their coaches | require the ledger, refuse otherwise | leaves the older pilots stale, the problem the issue names |
| PF-D04 Additive, "only when missing", keyed by the anchor date | never edits a pilot coach's entries; idempotent per day; a day later fills only the new gap | re-anchor the seed (shift rows) | edits people's data and payment dates |
| PF-D05 Close untouched planned sessions of any age, create only in 28 days | one reminder after every refresh, however stale the club was | close only within 28 days (issue text) | an older open session (an earlier held one, a past one-off) stays a reminder for ever |
| PF-D06 One open session: group 1's latest ≥ 2 days back; group 1's sessions of the day before stay open; chosen by date only | the reminder stays fresh as the days pass; every refresh of a day writes the same; one reminder at run time in the common case | decide yesterday's sessions by the 24-hour edge | a second refresh of the same day would write (it crosses the edge); not idempotent |
| PF-D07 Nightly run as a worker-registered repeatable job (phase 3) | works whether or not staging runs the scheduler; runs for a short slug list only | a daily club job gated by the slug list; the scheduler service; a host cron | a club job runs for every club; an extra service; a cron outside the deploy config |
| PF-D08 Write missing sessions directly; do not run the session generator | its `activities.occurrence.generated` event supersedes rental requests (e-mail to the renter) and re-applies absence notices (notifications) in a live club | run the generator as the seed does | the seed's clubs were fresh, a refreshed club is not; nothing may be announced |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Anchor (refresh) | today's date in the club's time zone at the run | `ClubSettings.timezone` | — |
| Found group | an active group (`is_active`) with an open weekly training series (`type = training`, weekly rule, not ended before the anchor); ordered by the group's creation, oldest first; groups 1 and 2 are the first two | groups, activities | none → `refused no_groups` |
| Test coach | among the found groups' coaches, the person whose last name ends with "(test)" (case-insensitive, trimmed); else group 1's series default coach | people, groups, activities | — |
| Test parent's wards | the wards of every guardian with a platform account (`Person.userId`); never chosen for declared absences while others are free, never among the unpaid (phase 2) | people | — |
| Touched session | a session with a live attendance row that has `actual` set and that the ledger does not list (a person's check-off) | activities + ledger | skipped by every step |
| Held session | the one session left open on purpose (PF-D06) | plan | — |
| Match in a window | a session of a one-off activity of type `match` of the group, not cancelled, dated in the window | activities | — |
| Fully open month | a live generation of the month whose charges carry no payment | payments | otherwise the month is left as it is |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Operator (shell on a staging host) | `seed-pilot --refresh` | each club found by its slug; shell only, never a request | none (shell access, as `seed-pilot`) |
| Worker (phase 3) | the nightly refresh of the listed slugs | the same slug lookup, run by the worker process, never from a request (Q-PF07) | none |

Scope: `tenantId` and `organizationId` come only from the slug lookup's row of each club; every contributor gets that scope object. The refresh adds no caller to the lookup in phases 1–2 (it is `seed-pilot`, Q-PL03); phase 3 adds the worker as a caller, approved by the owner (Q-PF07, #1608, 2026-12-14), and adds an `AGENTS.md` line for it.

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
       -> facts: groups -> people -> activities (fill first: missing series dates ±28 days, direct, no event)
                 -> training (-> payments -> communication in phase 2)                    (each its own tables)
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

No schema change. New ledger keys in `club_core_pilot_seed_items`: `refresh:opponent` and `refresh:<anchor>:<step>:<id or index>` (UUIDs and dates only, at most 100 characters; the unique index (`organization_id`, `item_key`) is the only constraint). No personal data in keys.

## API, Command, and Error Contracts

| Method / command | Path / ID | Auth | Input | Success | Errors | Requirements |
|---|---|---|---|---|---|---|
| CLI | `yarn mercato club_core seed-pilot --refresh` | shell | `--slug` or `--slugs` (≤ 20, comma-separated), `--dry-run` | one JSON line per club (several lines with `--slugs`; the `BACKWARD_COMPATIBILITY.md` row of `seed-pilot` says so): `refreshed`, `unchanged`, `dry-run` | `invalid` (arguments; `--profile` with `--refresh`), `refused` (`environment_refused`, `club_not_found`, `club_deleted`, `seed_running`, `no_groups`, `no_coach`), `incomplete` (step, code); exit 1 if any | PF-REQ-01…11 |
| type | `PilotSeedContributor.refreshFacts?`, `.refreshSteps?` | internal | facts / plan / ledger | — | a thrown module error → `incomplete` | PF-REQ-04…09 |
| type | `PilotSeedLedger.seededIds(entity)` | internal | entity name | set of ids | — | PF-REQ-03 |
| env (phase 3) | `VEREINO_PILOT_REFRESH_SLUGS` | worker | comma-separated slugs (≤ 20) | nightly job on | boot check refuses it on any host that is not staging | PF-REQ-12 |
| CLI (phase 3) | `yarn mercato club_core pilot-refresh-nightly schedule\|run` | shell, worker start script | `VEREINO_PILOT_REFRESH_SLUGS` | `scheduled` / `off` (`removed`); `ran` with one `--refresh` outcome per club | `refused` (`environment_refused`), `invalid`, `unavailable` (no scheduler); exit 1, also when a club was not refreshed | PF-REQ-12 |

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Idempotency |
|---|---|---|---|---|
| refresh | `club_core` CLI | contributors | rows + ledger | per anchor key and club state |
| fill | `activities` contributor (direct writes, no event) | — | missing series sessions of the 28 days before and after the anchor | unique slot (activity, date) of live attached sessions |
| outline copy | `training` contributor | `training.outlines.sync_sessions` | outlines on upcoming sessions | the job keeps existing outlines |
| nightly (phase 3) | system-scope schedule `club_core:pilot-refresh` (04:00 Europe/Warsaw) | worker `club_core:pilot-refresh` | the refresh of each listed club | as above; the schedule is an upsert by stable id |

No domain events and no notifications from direct writes (PF-REQ-10).

## Security, Privacy, and Compliance

- Shell only in phases 1–2; staging allow-list first; scope only from the slug lookup; each module reads its own tables.
- Additive: no deletion, no edit of rows a person entered (TEST-PF01 checks a coach's check-off, a guardian's declaration and a thread stay byte-for-byte equal).
- All written people data are references to existing fictional persons; thread texts and reasons are fixed Polish texts.
- Phase 3: a worker-side caller of the slug lookup, staging only, listed slugs only (Q-PF07, Ask First approved by the owner on #1608, 2026-12-14).

## Integration Coverage

| Test ID | Level | Setup | Actions | Assertions | Requirements |
|---|---|---|---|---|---|
| TEST-PF01 | integration (CLI) | a club seeded by `seed-pilot` with a profile whose group 1 does not train on the day before the test day (so the reminder count does not depend on the hour), then "four weeks later": its dated rows moved back 28 days — `activities_occurrences.occurrence_date`, and `start_at`/`end_at` shifted in the club's local time (`(t at time zone z - interval '28 days') at time zone z`, DST-safe), `activities_activities.starts_on`/`ends_on`/`generated_until`, `activities_attendances.declared_at`/`guardian_decided_at`/`pending_until`, `communication_threads` and messages' timestamps, `training_outlines` stay attached, the ledger `anchor` value; then a person's partial check-off on one planned past session and a guardian's declaration on a future session, written as the routes write them | `seed-pilot --refresh --slug`, then again | first `refreshed`; every session of the last 28 days closed or held; exactly one reminder (`GET /api/activities/occurrences?unsettled=1` as the test coach); next sessions with two declared absences dated after today; a cancelled session in the next 14 days; an upcoming match per team group; a session today or tomorrow; the person's rows unchanged; no captured e-mail; the second run `unchanged` with equal row counts | PF-REQ-01…07, 10, 11 |
| TEST-PF02 | integration (CLI) | a seeded club whose ledger rows are deleted (a club "of the older scripts") and dated rows moved back 28 days | `--refresh` | `refreshed`; the same assertions on history, the one reminder and upcoming items (the seed's past declarations no longer in a ledger still close, since a declaration is not a check-off); a second run `unchanged` | PF-REQ-04 |
| TEST-PF03 | security | two clubs; environment variants | `--refresh --slugs <unknown>,<club A>`; `VEREINO_ENVIRONMENT=production`; `--profile` with `--refresh`; a club without groups | unknown → `refused` and A still refreshed, exit 1; production → `environment_refused`; `invalid`; `no_groups`; club B's rows unchanged | PF-REQ-01 |
| TEST-PF04 | integration | as TEST-PF01 (phase 2) | `--refresh` | current month generated once; previous month paid except three when it was fully open; one thread per group dated today, none for a group with a thread from the last 7 days; `payments.invariants.verify` clean | PF-REQ-08, 09 |
| TEST-PL08 | integration (CLI + API) | phase 4; a club made by `create-club`, the example profile | `seed-pilot`, again; the test parent's and the test coach's lifts reads; dated rows moved back 28 days, `--refresh` twice; a second club with `lifts: false` | the near match two to four days ahead at an away venue with no place; lifts on, two families joined, one offer, one request; the parent reads the match open for lifts without their own consent; the coach's Transport tab shows one car, one open request and children without a lift; second seed `unchanged`; the refresh adds a new match two to four days ahead with its own offer and request, the second refresh `unchanged`; `lifts: false` → lifts off, no lift, no consent | PF-REQ-13 |
| TEST-PF05 | integration (CLI) | phase 3; a seeded club moved back 28 days | `pilot-refresh-nightly schedule` without and with `VEREINO_PILOT_REFRESH_SLUGS`, `run` with `VEREINO_ENVIRONMENT=production`, `run` twice, `run` with the variable emptied | unset → `off`, no schedule; set → one system-scope cron schedule at 04:00 Europe/Warsaw on `club_core-pilot-refresh`; production → `environment_refused`, schedule removed; first run `refreshed`, second `unchanged` with equal counts; emptied → `off`, schedule removed, nothing written | PF-REQ-12 |

Unit tests (100 % lines, branches, functions): `club_core/lib/pilot-seed/refresh.ts` (group choice, test coach fallback, held session and the day-before sessions, close set, next-session absences, cancellation guard, match day choice and 21-day guard, past match guard, today-or-tomorrow, outline choice, unpaid three, thread guard, keys unique and ≤ 200 characters, DST and month ends), the CLI argument parser, `checkPilotRefreshSteps`.

## Implementation Phases

### Phase 1 — Refresh command: calendar and outlines

- **Depends on:** none (no blocking question).
- **Outcome:** `seed-pilot --refresh` with `--slug`/`--slugs`, guards, facts with the fill, plan, steps 1–6 (history, held session, next sessions, cancellation, matches, today or tomorrow, outlines), output, dry run.
- **Deliverables:** `club_core/lib/pilot-seed/refresh.ts` + tests; `club_core/services/pilot-refresh.ts`; CLI options; `foundation/lib/pilot-seed.ts` refresh types, `PILOT_REFRESH_STEPS` (checked by `checkPilotSeedSteps` with the refresh list); `seededIds` on the ledger; refresh members in `groups`, `people`, `activities`, `training`; `docs/ops/clubs.md` (refresh, what the coach sees); `BACKWARD_COMPATIBILITY.md` row update for the `seed-pilot` CLI.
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

- **Depends on:** phase 1 merged (the owner's order: phase 2 first, then phase 3). Q-PF07 approved by the owner on #1608, 2026-12-14 (Ask First: a new worker-side caller of the slug lookup, a new environment variable).
- **Outcome:** the worker job and its system-scope schedule registered from the worker's start script, the boot check and `.env.example` entry, `AGENTS.md` exception line, docs (the nightly job). Staging already runs the scheduler inside its worker (checked 2026-12-15), so no further change was needed for it.
- **Tests:** TEST-PF05.
- **Exit gate:** TEST-PF05 green; on staging the job log shows the listed clubs refreshed at 04:00.

### Phase 4 — Parent lifts demo (#1686)

- **Depends on:** phases 1–3 merged. The issue's open question (may a seeded consent be given for the fictional test family under D-046?) was answered by its own default: `join_lifts_at` records no source, so the test parent's consent is not seeded; the consents of the other, fully fictional families are seeded as the guardianships' consents already are.
- **Outcome:** PF-REQ-13: near away matches in the seed and the refresh, the profile flag `lifts`, the lifts demo, `liftsMatch` in both outputs.
- **Deliverables:** `club_core/lib/pilot-seed/{calendar,plan,profile,summary,refresh}.ts` + tests; the seed step `lifts.demo` and the refresh step `lifts.refresh_demo` (`lifts/services/pilot-seed-contributor.ts`, `club_core.pilotSeed.lifts`); the switch in `club_core.club`, the consents in `people.persons`, the refresh facts `liftsEnabled` (`club_core`) and `liftsJoinedIds` (`people`), `away` on the activities facts; `docs/ops/clubs.md`.
- **Tests:** TEST-PL08; TEST-PL04 (the near match is no series session).
- **Exit gate:** TEST-PL08 green.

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
| PF-REQ-13 | J-PF02 | seed and refresh steps of `activities`, `people`, `club_core`, `lifts` | 4 | TEST-PL08 | PF-AC-08 |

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
| Sessions written by the fill skip what the generator's event would do (absence notices applied, rental requests superseded) | a guardian's long-term absence notice is not on the new sessions | pilot clubs only; the docs say so | low |
| A refresh run late on a day after group 1 trained | two reminders until the next refresh (group 1's session of the day before ended more than 24 hours ago) | the nightly job runs at 04:00; the docs say so | low |

## Acceptance Criteria

- [x] **PF-AC-01** — `--refresh` writes only into the named clubs; unknown slugs are refused per club with exit 1, the others still refreshed; the JSON line carries the counts and the dates of PF-REQ-11. Evidence: TEST-PF01, TEST-PF03.
- [x] **PF-AC-02** — A second refresh on the same day prints `unchanged` and row counts are equal. Evidence: TEST-PF01, TEST-PF02.
- [x] **PF-AC-03** — Nothing a person entered changed, and no e-mail was captured. Evidence: TEST-PF01.
- [x] **PF-AC-04** — A club without a ledger is refreshed. Evidence: TEST-PF02.
- [x] **PF-AC-05** — After a refresh the last 28 days are closed except exactly one reminder; next sessions with two declared absences, a cancellation, matches, a session today or tomorrow and the outlines lie ahead. Evidence: TEST-PF01, TEST-PF02.
- [x] **PF-AC-06** — Current month generated; a fully open previous month paid except three; one thread per stale group dated today. Evidence: TEST-PF04.
- [x] **PF-AC-07** — The nightly job refreshes the listed slugs on staging and is off without the variable. Evidence: TEST-PF05.
- [x] **PF-AC-08** — After `seed-pilot` (and after each refresh) the test parent sees a match within four days in one of their children's groups, open for lifts; with the `lifts` flag the coach's Transport tab on it shows an offer and an open request; `lifts: false` leaves lifts off. Evidence: TEST-PL08, unit tests `pilot-seed-lifts.test.ts` (an anchor on each weekday → a match two to four days ahead).

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| `AGENTS.md`, `BACKWARD_COMPATIBILITY.md`, the seed spec's approvals reviewed | pass | Q-PL01…Q-PL09 cover the guards, the slug lookup, direct writes and silence for phases 1–2 |
| Data, CLI, jobs and tests consistent | pass | traceability table |
| Each phase ships a working command | pass | phases 1–3 |
| Platform reuse first | pass | generator rules, outline copy, `writeGeneration` |
| UI contracts | pass | N/A |

Verdict: `Ready for implementation — no blocking question; Q-PF07 approved by the owner on #1608, 2026-12-14`.

## Open Questions

Every question has an autonomous default (applied in the design above, posted on #1608); Q-PF01…Q-PF06 and Q-PF08 stand as resolved defaults, and the owner approved Q-PF07 as recommended on #1608 (2026-12-14). ⚠ marks an Ask First item.

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-PF01 | Close untouched planned sessions of the found groups of any age (recommended: one reminder however stale the club), or only those of the last 28 days, as the issue says? | Władek Kuć | no | 2026-12-14 — autonomous default: any age; the refresh creates missing sessions only in the 28 days |
| Q-PF02 | Which session stays open: group 1's latest session two or more days back plus group 1's sessions of the day before, chosen by date only (recommended: fresh reminder, same writes all day), or the first held session until a person marks it? | Władek Kuć | no | 2026-12-14 — autonomous default: latest ≥ 2 days back and the day before, re-chosen each refresh |
| Q-PF03 | A club with no active group with a weekly training series: refuse `no_groups` (recommended) or refresh only fees and messages? | Władek Kuć | no | 2026-12-14 — autonomous default: refuse |
| Q-PF04 | A club without an opponent: add `Rywal (test)` for the matches (recommended) or skip the matches with a warning? | Władek Kuć | no | 2026-12-14 — autonomous default: add one, recorded in the ledger |
| Q-PF08 | The past match goes to the oldest found team group (matches are refused on class groups), and a club without a team group gets no match (recommended), or should group 1 get a training instead? | Władek Kuć | no | 2026-12-14 — autonomous default: oldest team group, none without one |
| Q-PF05 | `--refresh` takes no profile; the texts (cancel reason, outline, thread) come from the seed's fixed lists, rotated by the anchor date (recommended), or should it accept `--profile` for texts? | Władek Kuć | no | 2026-12-14 — autonomous default: no profile |
| Q-PF06 | With `--slugs`, a refused or failed club does not stop the others and the exit code is 1 when any club failed (recommended), or stop at the first failure? | Władek Kuć | no | 2026-12-14 — autonomous default: continue, exit 1 |
| Q-PF07 | ⚠ The nightly refresh: a repeatable job the worker registers itself at 04:00 Europe/Warsaw for the slugs in `VEREINO_PILOT_REFRESH_SLUGS`, off when empty, refused on production by the boot check (recommended) — which adds the worker as a caller of the shell-only slug lookup (Q-PL03 approved it for the shell only) and a new environment variable — or a daily club job of the many-clubs sweep that does nothing unless the club's slug is listed (no slug lookup, but runs for every club), or a host cron calling the CLI? Also: does staging run the scheduler today (the issue says no; the app enables it inside the worker)? | Władek Kuć | no | 2026-12-14 — owner decision on #1608 ([comment](https://github.com/wladku/Vereino/issues/1608#issuecomment-7701378581)), Ask First approved: the recommended repeatable worker job at 04:00 Europe/Warsaw for `VEREINO_PILOT_REFRESH_SLUGS`, off when empty or unset, refused on production; the worker may call the shell-only slug lookup for this job; the new variable is approved; if staging does not run the scheduler, phase 3 makes the worker schedule the job there |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-14-vereino-pilot-club-refresh/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row). Never add rows to this section; the first entry is `2026-12-14-initial-draft.md`.
