# Vereino — coach substitutions between coaches and the monthly coach-hours summary

**Date**: 2026-12-13
**Status**: Implemented — phases 1–3 on `main` (PRs #1591, #1587, #1588; follow-ups #1619, #1622, #1624, #1660), close-out #1764 (2026-12-20); production gate: the lawyer items L-CS01…L-CS03 (batched lawyer list, `docs/compliance/legal-verification.md`) must be confirmed before the production release of the affected texts and data. Spec story #1542 (owner's decision session of 2026-12-13, E05 #24, A05). The owner accepted the defaults of Q-CS01…Q-CS08, approved the Ask First item Q-CS09 and kept one spec (Q-CS10) on #1542 and PR #1555 (2026-12-13); L-CS01…L-CS03 go to the batched lawyer list and block only the production release of the affected texts and data.

> Use `om-spec-writing` for every new application, multi-module feature, or other non-trivial business slice. Keep every section below; write `N/A — {reason}` when a section does not apply. Change the status to `Ready for implementation` only after every blocking open question is resolved and the traceability table covers every requirement.

## TLDR

The A05 hold was lifted by D30 (2026-11-04), and the **coordinator-led** part of substitutions is already built (E06-S13 #95, E06-S14 #96, parity E10). This spec adds only the parts that are still missing. **Nothing is rebuilt.**

- **What already exists** (`activities` module, club management spec REQ-008/REQ-021):
  - a coach reports an absence;
  - the session goes to the coordinator's "needs a coach" list;
  - the coordinator or administrator assigns a substitute;
  - a coach of the group takes over a session that has no coach;
  - the append-only substitution history;
  - the 2-hour warning for a session without a coach;
  - the monthly coach units report with CSV (planned, handed over, taken over, balance, matches, trips, and the amount for holders of the contracts feature).
- **What this spec adds:**
  1. **Coach-to-coach cover requests (phase 1).** The pilot coordinator says coaches look for a substitute among themselves first and go to the coordinator only when they find none (brief). A coach taps "Ask for cover" on a session from the phone. The free coaches of the club get a notice and push. The first coach who taps "I'll take it" is the proposed substitute. The section coordinator confirms on the phone, or the club lets the substitution take effect at once (club setting). Until it is confirmed, the session stays the requesting coach's.
  2. **Who ran it, also after the fact (phase 2).** Closing the attendance list records who closed the session and when. The session page and the attendance list already name the substitute ("substitute for Y", `substituteFor`); they add "closed by Z". A coordinator can correct a closed session's coach, with a reason, while the month is open.
  3. **Hours and the monthly summary (phase 3).** The existing units report and the coach's own `/club/coach/units` page add **hours led** (sum of session lengths), next to the units. On a set day of each month the club administrator and the section coordinators get a summary of the previous month (sessions, hours, substitutions, sessions still unsettled), and every coach gets their own line.
- **Out of scope** (N08): rates, payouts, pay slips and payroll export. The existing settlement amounts of REQ-021 stay as they are. This spec adds no money.
- **Phone-first** (D-029): coaches and coordinators do everything in this spec on `/club`. The administrator uses the existing backend report on the desktop.

No new module, no new dependency. Phases 1–3 need additive migrations in `activities` and one column in `club_core` settings (Ask First Q-CS09). The examples use only the fictional example club "Dev Academy" (D-025).

## Problem Statement

- **Coaches find substitutes themselves, outside Vereino.** "Coaches look for a substitute among themselves and go to the coordinator only if they cannot find one; substitutions are rare, more frequent around June" (brief, coordinator interview). Vereino supports only the coordinator's path today:
  - `report_absence` takes the coach off the session at once and hands it to the coordinator;
  - `assign_coach` is for coordinators and administrators only (`PLAN_KINDS`);
  - `take_over` is open only to coaches who lead the same group on that date (`leadsGroup`).
  A coach who arranges cover by phone with a coach of another group must still ask the coordinator to record it. When nobody records it, the units report credits the wrong coach.
- **The record of who ran a session is thin.** The session keeps `coach_person_id` and attendance rows keep `marked_by_person_id`, but the session does not store who closed it or when. A substitution noticed after the session (the substitute ran it, nobody changed the coach) cannot be corrected: `assign_coach` works only on planned sessions.
- **Units are counted, hours are not.** `countCoachUnits` counts sessions. Clubs whose coaches are paid or reported by the hour (class groups of 45, 60 or 90 minutes; grant reports such as "Program Klub" list coach hours, E05 owner note of 2026-12-06) have to add up the lengths by hand. The unit itself stays one whole `training` session (club spec DD-14, Q-004 rejected proportional units); hours are a second, separate figure.
- **Nobody is told the month is ready.** The coordinator "calculates it monthly from each coach's summary" (brief). Today they have to remember to open the report, and they do not see unsettled sessions that would change it.

Evidence strength: A05 is accepted untested (D21). Nobody has described a dispute; the value is less phoning and a correct record, not settling disputes.

## Overview and Success Measures

- **Users:** coaches and instructors (phone), section coordinators (phone, sometimes the panel), the club administrator (desktop).
- **Measures** (from the operator usage statistics once the pilot runs; no new tracking):
  - share of substitutions recorded through cover requests vs. coordinator assignment (target: most substitutions recorded before the session starts);
  - number of closed sessions whose coach is corrected afterwards (should fall as cover requests are used);
  - the coordinator opens the monthly report from the summary notice instead of by hand.
- **Phase 1 is the smallest coherent outcome.** Coach Marek (Dev Academy, Żaki) cannot run Tuesday's training. He taps "Ask for cover". Bartek, who coaches Orliki and is free at that time, gets a push and taps "I'll take it". Coordinator Anna gets a notice and confirms. Bartek now has the session in his calendar and on Today, the history reads "Bartek substitutes for Marek, confirmed by Anna", and the units report credits Bartek once the attendance list is closed.

## Goals

- REQ-CS01 — A coach of a planned future session asks for cover; the free coach candidates of the club are offered the session.
- REQ-CS02 — A coach candidate accepts the offer from the phone; the first acceptance wins, and later ones see "already taken".
- REQ-CS03 — The substitution takes effect when the section coordinator (or administrator) confirms it, or at once when the club setting says so; it reuses the existing substitution history and busy check.
- REQ-CS04 — A cover request always ends in a defined state: withdrawn by the coach, declined by the coordinator, superseded by any other change of the session's coach or time, or settled at the deadline 2 hours before the start (an accepted request is confirmed, an open one hands the session to the existing "needs a coach" flow); the coordinator is told about requests still open 24 hours before the session.
- REQ-CS05 — Closing a session records who closed it and when; the session page and the attendance list name who led it and whom they substituted for.
- REQ-CS06 — A coordinator or administrator corrects the coach of a closed session in the open month, with a required reason, as a new history entry.
- REQ-CS07 — The units report, its CSV and the coach's own page show hours led (all led `done` sessions) next to the units.
- REQ-CS08 — A monthly club job sends the administrator and section coordinators a summary of the previous month, and each coach their own line.
- REQ-CS09 — The notices of cover requests reach phones as web push in the existing `session_changes` category.
- REQ-CS10 — Every new row and route is club-scoped, part of club export and deletion, and probed for cross-club isolation.

## Non-goals

- Rates, payout, pay slips, payroll or accounting export (N08). The existing REQ-021 amounts are untouched; hours carry no money.
- Shift swaps (two coaches exchange two sessions). A swap is two cover requests.
- An availability calendar for coaches, or automatic choice of a substitute. Vereino offers to free coaches; a person decides.
- A substitute declining a coordinator's direct assignment (Q-CS04 keeps it direct).
- Freezing a month (a closed-month snapshot table). The report stays computed live (Q-CS07).
- A working-time register in the sense of labour law. The hours are a club summary, not an employer's record (lawyer item L-CS02).
- Assistants as separate units. An assistant is not the session's coach; unchanged from REQ-008.

## Proposed Solution

All new behaviour lives in `activities`, beside the existing substitution commands, and reuses them:

- A **cover request** is a new small table, `activities_cover_requests`. Its confirmation calls the same code path as `assign_coach`: busy check, history entry, `activities.occurrence.coach_changed`. So the units report, the calendar, the notices and the history need no second implementation.
- The **confirmation rule** is a club setting next to `coach_may_cancel`: `cover_confirmation` ∈ `coordinator` (default) | `automatic`.
- **Who closed** the session: two nullable columns on `activities_occurrences` set by `attendance.mark` with `complete: true`.
- **Correction** of a closed session's coach is a new command writing a history entry of the new kind `coach_corrected`.
- **Hours** are computed from `end_at − start_at` inside the existing `countCoachUnits`, as new fields of the same rows.
- The **monthly summary** is a club job (`lib/club-jobs.ts`) that reads the same report service and sends notifications.

### Design Decisions and Alternatives

| ID | Decision | Why | Alternatives rejected | Why rejected |
|---|---|---|---|---|
| DD-CS01 | The requesting coach stays the session's coach until the substitution is confirmed | Deputy and Zoho Shifts keep the shift with the employee until the swap is approved; the session never has nobody responsible | Unassign at once, like `report_absence` | the session would land on the "needs a coach" list and in the 2-hour warning while a colleague may already be on it |
| DD-CS02 | Keep `report_absence` unchanged as the "I can't and I'm not looking" path; "Ask for cover" is a second button | both paths are real (illness on the day vs. planned absence) | Replace absence with cover requests | breaks the built flow, TEST-010 and the coordinator's habits |
| DD-CS03 | First acceptance wins; one open-or-accepted request per session (partial unique index) | When I Work, Deputy "find replacement": first to claim gets it; no auction for a rare event | Coordinator picks among several volunteers | more steps for a rare case; the coordinator can still decline and assign directly |
| DD-CS04 | Confirmation by the section coordinator or administrator, club setting `automatic` to skip it | When I Work "Require manager review for swaps and drops" is a single account toggle; the pilot coordinator wants to know, a small club may not | Always automatic; always confirmed | a single fixed rule fits neither kind of club |
| DD-CS05 | Confirmation applies the substitution through an internal helper extracted from `assign_coach` (`applySubstitution`: busy check, schedule lock, history kind `substitute_assigned`, event `coach_changed`). `assign_coach` keeps its own authorization (`PLAN_KINDS`) and route; the cover commands authorize themselves (confirmer: coordinator or administrator; `automatic`: the candidate, `acting_role` `coach`) and call the helper | one history, one event, one report; the command `assign_coach` cannot be called by a coach | Calling the `assign_coach` command; a separate history for cover requests | its authorization refuses coaches; two sources of truth for who ran a session |
| DD-CS06 | Candidates = `coachCandidateIds` on the session date (club coach role holders and group leaders), minus the requester, minus those busy at that time; same section first | the existing picker's list; the club is small and coaches cross groups | Only coaches of the same group (`take_over` rule) | that is exactly the case that fails today |
| DD-CS07 | Closing records `completed_by_person_id` and `completed_at` on the occurrence | the closing person and moment belong to the session; attendance rows keep per-row markers | Derive from the latest attendance row | a session closed with no participants has no row |
| DD-CS08 | Correction of a closed session's coach is a new command and history kind `coach_corrected`, reason required, allowed only while the session's month is the current or the previous month, for the section's coordinators and administrators | real substitutions are noticed late; a bounded window keeps reported months stable | Reopen the session, then reassign (already possible today, administrator only) | reopen is administrator-only, re-opens the attendance list and needs two steps without a reason; it stays available to the administrator without a window, as today |
| DD-CS09 | Hours = Σ(`end_at − start_at`) in minutes of the `done` sessions the report already counts for the coach (training led, match/sparring led, away sessions led); `minutesTakenOver` = the training sessions taken over. The rows of the report stay exactly the rows of today | no new rows or changed rows in the report and CSV; a grant report needs training hours, which this gives | Hours of all activity types; units as a share of time | other types would add rows for coaches who have none today (a changed report); proportional units were rejected by Q-004 / DD-14 |
| DD-CS10 | The monthly summary is a notification with counts and a link, not a document or e-mail attachment | the report is already the document; notifications already reach e-mail and push | A PDF or CSV sent by e-mail | personal data in attachments, a second rendering |

## Domain Vocabulary and Business Rules

| Term | Meaning |
|---|---|
| Cover request | A coach's request that a colleague run one of their planned sessions. Status `open` → `accepted` → `confirmed`; or `withdrawn`, `declined`, `expired`, `superseded` |
| Candidate | A coach candidate of the club on the session date who is not busy at that time and is not the requester |
| Confirmation rule | Club setting `cover_confirmation`: `coordinator` (the section's coordinators, or the administrators when the section has none, confirm) or `automatic` (an acceptance is the confirmation) |
| Led by | The occurrence's `coach_person_id` when it is `done` (REQ-008, unchanged) |
| Hours led | Minutes of `done` sessions the coach led in the month, shown in hours with one decimal |

Rules:

- BR-CS1 — Only the session's current coach may ask for cover, only for a `planned` session, only until the deadline 2 hours before the start (BR-CS4), and only once at a time. After the deadline asking is refused with 422 `cover_not_allowed`, problem `past_deadline` (after the start: `started`), and "Ask for cover" is hidden; the coach reports the absence the usual way (owner decision on #1592, 2026-12-14: a request opened later could not be accepted and would expire into a reported absence at the next job run).
- BR-CS2 — A candidate may accept an `open` request only before the deadline (BR-CS4) and only when they are not busy at that time. "Busy" counts their planned sessions **and** their other accepted, unconfirmed cover requests that overlap (rechecked at acceptance and at confirmation; 409 `occurrence_coach_conflict` otherwise).
- BR-CS3 — While a request is `open` or `accepted`, the session keeps its coach and stays off the "needs a coach" list.
- BR-CS4 — The **deadline** is 2 hours before the start (`UNSTAFFED_WARNING_HOURS`). At the deadline the job settles the request: an `accepted` request is confirmed (the coordinators were told and did not decline; `acting_role` `coach`, decided by the acceptor) — so the person who runs the session is the recorded coach; an `open` request ends `expired` **and the session is unassigned as a reported absence** (`absence_reported` entry decided by the requester, event `coach_unassigned`), so the existing "needs a coach" notice and the 2-hour warning take over. Before the deadline a request ends `superseded` when the session is cancelled, moved (date or time changed), its coach changes by any other path (direct assignment, absence report, departure hand-over of `people`), and `withdrawn` by the requester while not confirmed, `declined` by a confirmer (the requester and the acceptor are told). Restoring a cancelled session does not revive a superseded request.
- BR-CS5 — An open request 24 hours before the start (or at creation, when the session is sooner) notifies the coordinators once, and only while the requester still coaches the planned session (#1592).
- BR-CS6 — A correction (`coach_corrected`) needs a reason (3–200 characters, encrypted, as `SUBSTITUTION_REASON_MAX`), the new coach must be a candidate on that date and must not have led another `done` or `planned` session overlapping it (the busy check is widened to `done` sessions for corrections); it changes only `coach_person_id`, never attendance.
- BR-CS7 — The monthly summary counts the previous calendar month in the club's time zone and names the sessions of that month still unsettled.

## Users, Permissions, and Scope

| Role | Can | Feature / grant |
|---|---|---|
| Coach / instructor | ask for cover on own sessions, withdraw; see open requests offered to them, accept; see own hours | `activities.coach`; scope: own sessions (`coach_person_id`) for requests, candidate status for offers; `activities.reports.view_own` |
| Who may read one request | the requester, the candidates while it is `open`, the acceptor, the section's coordinators and the administrators; anyone else gets 404 | — |
| Section coordinator | confirm or decline accepted requests of their sections; correct a closed session's coach; get the monthly summary for their sections | `activities.manage`; grant `coordinator` of the section |
| Club administrator | everything above club-wide; the club setting | `activities.*`; `club_core` settings feature |

No new ACL feature (Q-CS09 lists this as a decision). Club B ids answer 404 (D-034).

## Reuse and Ownership Map

| Need | Reused | Owner |
|---|---|---|
| Candidates and busy check | `coachCandidateIds`, `busySessionsOf`, `substituteOptions` | `activities/services/directory.ts`, `services/substitutions.ts`, `lib/substitutions.ts` |
| Substitution effect | the `assign_coach` path, `activities_substitution_entries`, `coach_changed` | `activities/commands/substitutions.ts` |
| Notices and push | `createClubNotificationBatch`, `notifications.ts`, `web_push` `PUSH_ALLOW_LIST` | `activities`, `web_push` |
| Club setting | `club_core_club_settings` (beside `coach_may_cancel`, `coach_settlement_model`) | `club_core` |
| Units and amounts | `countCoachUnits`, `priceCoachRow`, `coachUnitsCsv`, `readCoachUnits` | `activities/lib/coach-units.ts`, `services/coach-units.ts` |
| Monthly job | `lib/club-jobs.ts`, `foundation_club_jobs` | `activities`, `foundation` |
| Phone pages | `ClubSessionPage`, `CoachSessionBlock`, `ReportAbsence`, `ClubUnitsPage`, Today tile `club-today` | `activities/components/club` |

## Architecture and Data Flow

```
Coach (phone) ─► POST /api/activities/occurrences/{id}/cover-requests ─► activities_cover_requests(open)
   └─► event activities.cover_request.opened ─► notice activities.cover_offered (candidates, push)
Candidate ─► POST /api/activities/cover-requests/{id}/accept ─► status accepted (row version guard)
   ├─ rule automatic ─► confirm path (below), acting_role coach
   └─ rule coordinator ─► notice activities.cover_accepted (coordinators, push)
Coordinator ─► POST /api/activities/cover-requests/{id}/confirm ─► assign_coach path
   ─► substitution entry substitute_assigned + occurrence.coach_person_id = acceptor ─► event coach_changed
   ─► existing notice activities.substitution_assigned (acceptor) + new activities.cover_confirmed (requester)
Job activities:cover-requests (every 15 min, beside warn-unassigned-sessions) ─► deadline 2 h before start
   (accepted ─► confirm; open ─► expired + reported absence ─► existing "needs a coach"), 24-hour coordinator notice
attendance.mark complete:true ─► occurrence.completed_by_person_id, completed_at
POST /api/activities/occurrences/{id}/coach-correction ─► entry coach_corrected ─► event coach_changed
Club job activities:monthly-coach-summary (daily, from day N until sent) ─► readCoachUnits(prev month)
   ─► notices to admins, coordinators, coaches + activities_coach_summary_runs(month) in one transaction
```

Effects (notices, push) stay post-commit through subscribers. Every write that touches a request runs in one transaction with **one lock order**: the session row (and `lockSchedule`, as `assign_coach` does) first, then the request row (`FOR UPDATE`). The existing paths that change a session's coach or time (`assign_coach`, `report_absence`, `take_over`, `occurrences.update`, `cancel`, the departure contributor) mark an open or accepted request `superseded` inside their own transaction after their session lock, so no two transactions take the locks in opposite order. Two acceptances or a confirmation racing a withdrawal end in one winner and a 409 for the other.

## User Journeys

### Journey J-CS01 — a coach asks for cover and a colleague takes it (phase 1)

1. Marek opens Tuesday's Żaki training on `/club/occurrences/{id}`, taps "Ask for cover", may add a short note ("wedding"), and sends.
2. The session shows "Cover requested · waiting for a colleague"; Marek can withdraw.
3. Bartek gets a push "Cover needed: Żaki training, Tue 17:00". He opens it and sees the session, the place and the note, and taps "I'll take it". Piotr, who opens it a minute later, sees "Already taken by a colleague".
4. With `coordinator`: Anna gets "Bartek will cover Marek's Żaki training on Tue — confirm?" and confirms or declines on her phone. With `automatic`, step 4 is skipped.
5. Under `coordinator`, Bartek gets the existing "You are the substitute" notice (under `automatic` he made the change himself, and the notice skips the acting user); Marek gets "Bartek covers your session" either way. Bartek's calendar and Today show the session with "substitute for Marek".

### Journey J-CS02 — nobody takes it (phase 1)

24 hours before the start the request is still open, so Anna gets "Marek's Żaki training on Tue still needs cover" and can assign a coach directly; that ends the request (`superseded`). If nothing happens by 2 hours before the start, the request expires and the session loses Marek as its coach, exactly as if he had reported an absence: it goes to "needs a coach" and the existing notices and warning run. Had a colleague accepted without a confirmation by then, the substitution would have been confirmed instead.

### Journey J-CS03 — the substitute closes the session; a late correction (phase 2)

Bartek checks off attendance and closes it; the session records "closed by Bartek at 18:32". Another week, Piotr ran Marek's session by phone arrangement but Marek closed it; on Monday Anna opens the closed session, taps "Correct coach", picks Piotr and writes "Piotr ran it, arranged by phone". The history shows the correction; the report credits Piotr.

### Journey J-CS04 — the month's summary (phase 3)

On the 2nd at 07:00 the administrator and Anna get "Coach summary for November: 9 coaches, 142 sessions, 171.5 h, 6 substitutions, 2 sessions still unsettled". It links to the report. Bartek gets "Your November: 18 sessions, 22.5 h, 2 as substitute", linking to `/club/coach/units`.

## UI and Interaction Contracts

### UI architecture

- Phone pages stay in `activities/components/club` (Tailwind member pages, `@vereino/ui`). The closest references are `ReportAbsence.tsx` (action and confirmation sheet), `AssignCoachSheet.tsx` (coach picker) and `ClubUnitsPage.tsx`.
- Backend: the existing `/backend/activities/reports/coach-units` (`DataTable`) gains the hours columns; `/backend/activities/occurrences/{id}` gains "Correct coach" for closed sessions. The club settings form gains one field.
- The Today tile is an injection widget every member sees (`club-today`): before its first read of cover requests it runs `POST /api/auth/feature-check` for `activities.coach` / `activities.manage` and renders nothing when refused; the coordinator list (`?for=confirm`, which also checks the section grant after the feature) is read through `nullWhenForbidden` so a 403 never reaches react-query (AGENTS.md `/club` widget and 403 rules; `ISSUE-483` must stay free of 403/404).
- Every state: loading skeleton, empty ("No cover requests"), error with retry, conflict (409: "Someone else was faster" / "the session changed, reload"), keyboard and screen reader (buttons with names, live region for the result), 375 px, light and dark, en and pl.

| Surface | Change | Data / mutation | Permission |
|---|---|---|---|
| `/club/occurrences/[id]` (coach) | "Ask for cover" next to "Report absence"; request state with "Withdraw" | `POST …/cover-requests`, `POST /cover-requests/{id}/withdraw` | session's coach |
| `/club/occurrences/[id]` (candidate) | offer block: "I'll take it" or "Already taken" | `GET /cover-requests/{id}`, `POST …/accept` | candidate |
| `/club/occurrences/[id]` (coordinator) | accepted request: "Confirm" / "Decline"; closed session: "Correct coach" sheet with reason | `POST …/confirm|decline`, `POST /occurrences/{id}/coach-correction` | coordinator of the section |
| Today tile (`club-today`) | "Cover requests for you" (candidate), "Waiting for your confirmation" (coordinator) | `GET /api/activities/cover-requests?for=me` | coach / coordinator |
| `/club/occurrences/[id]/attendance` and the session page | existing "substitute for Marek" plus new "closed by Bartek 18:32" | occurrence fields | session viewers |
| `/club/coach/units` | hours led and hours as substitute | `GET /api/activities/reports/coach-units` (own row) | `activities.reports.view_own` |
| `/backend/activities/reports/coach-units` | columns "Hours led", "Hours as substitute" | same route | `activities.reports.view` |
| Club settings | "Cover requests: confirmed by the coordinator / take effect at once" | `club_core` settings route | administrator |

Text mockup of the coach's session block while a request is open:

```
┌──────────────────────────────────────────┐
│ Żaki · training · Tue 17:00–18:15        │
│ Boisko piłkarskie · coach: you           │
│ ⏳ Cover requested 2 h ago               │
│    Waiting for a colleague               │
│ [ Withdraw request ]                     │
└──────────────────────────────────────────┘
```

## Data Models

### `activities_cover_requests` (new, phase 1)

| Column | Type | Notes |
|---|---|---|
| `id`, `tenant_id`, `organization_id` | uuid | scope; joins `activities/lib/club-tables.ts` |
| `occurrence_id` | uuid | the session |
| `requested_by_person_id` | uuid | the coach at request time |
| `note` | text? | ≤ 200 characters (`SUBSTITUTION_REASON_MAX`), encrypted (free text about a person) |
| `status` | text | `open`, `accepted`, `confirmed`, `withdrawn`, `declined`, `expired`, `superseded` |
| `accepted_by_person_id`, `accepted_at` | uuid?, timestamptz? | |
| `decided_by_person_id`, `decided_at`, `acting_role` | uuid?, timestamptz?, text? | confirmer, or the acceptor under `automatic` |
| `substitution_entry_id` | uuid? | the history entry the confirmation wrote |
| `coordinator_notified_at` | timestamptz? | BR-CS5, once |
| `created_at`, `updated_at` | timestamptz | `updated_at` is the version for 409 |

Indexes: (`organization_id`, `occurrence_id`) unique where `status in ('open','accepted')`; (`organization_id`, `status`, `occurrence_id`). Retention follows `activities_substitution_entries` (ROPA row of substitutions); person data export and departure erasure clear `note`.

### `activities_occurrences` (extended, phase 2)

`completed_by_person_id uuid null`, `completed_at timestamptz null`. Set by `attendance.mark` with `complete: true`, cleared by `occurrences.reopen`; the reopen's undo snapshot carries both values and restores them with the status. Existing `done` rows stay null ("closed before this was recorded").

### `activities_substitution_entries` (extended value, phase 2)

`kind` gains `coach_corrected`. No column change; `reason` is required for this kind. The kind is a closed list in several readers — `api/shared.ts` (response schema), `components/club/club-client.ts`, `components/client-helpers.ts` (labels) and `lib/pilot-indicators.ts` — all updated in phase 2; under `BACKWARD_COMPATIBILITY.md` it is an additive enum value of a response field (checklist item recorded in the phase 2 PR, consumers listed here).

### `activities_coach_summary_runs` (new, phase 3)

`id`, `tenant_id`, `organization_id`, `month` (text `YYYY-MM`), `sent_at` timestamptz; unique (`organization_id`, `month`). Holds no personal data; joins `activities/lib/club-tables.ts`. It is the idempotency marker of the monthly summary.

### `club_core_club_settings` (extended, phase 1)

`cover_confirmation text not null default 'coordinator'` (`coordinator` | `automatic`).

## API, Command, and Error Contracts

| Method | Path | Command | Body / response | Errors |
|---|---|---|---|---|
| `POST` | `/api/activities/occurrences/{id}/cover-requests` | `activities.cover_requests.open` | `{ note? }` → request | 422 `cover_not_allowed` (`problem`: `not_coach`, `started`, `not_planned`), 409 `cover_request_exists` |
| `GET` | `/api/activities/cover-requests` | — | `?for=me|confirm&status=` → `{ items, total, page, pageSize, totalPages }` | — |
| `GET` | `/api/activities/cover-requests/{id}` | — | request with session summary (candidates and requester only; others 404) | 404 |
| `POST` | `/api/activities/cover-requests/{id}/accept` | `activities.cover_requests.accept` | `{ updatedAt }` | 409 `cover_request_taken`, 409 `cover_request_withdrawn` / `cover_request_expired` / `cover_request_superseded` (the request ended without a taker; #1605), 409 `occurrence_coach_conflict`, 422 `cover_not_candidate` |
| `POST` | `/api/activities/cover-requests/{id}/confirm` | `activities.cover_requests.confirm` | `{ updatedAt }` | 409 `cover_request_changed`, 409 `occurrence_coach_conflict` |
| `POST` | `/api/activities/cover-requests/{id}/decline` | `activities.cover_requests.decline` | `{ updatedAt, reason? }` | 409 |
| `POST` | `/api/activities/cover-requests/{id}/withdraw` | `activities.cover_requests.withdraw` | `{ updatedAt }` | 409 `cover_request_changed` |
| `GET` | `/api/activities/occurrences/{id}/coach-correction` | — | the coaches of the club on the session date with the overlapping planned or done session that keeps each busy (as `GET …/coach`) | 403, 404 |
| `POST` | `/api/activities/occurrences/{id}/coach-correction` | `activities.occurrences.correct_coach` | `{ coachPersonId, reason }`, the session version in the platform optimistic-lock header (as `POST …/coach`) | 422 `correction_window_closed`, 422 `correction_not_done`, 422 `coach_not_candidate`, 422 `occurrence_coach_unchanged`, 409 `occurrence_coach_conflict` / `optimistic_lock_conflict`, 400 (reason under 3 characters) |
| `GET` | `/api/activities/reports/coach-units` | — | rows gain `minutesLed`, `minutesTakenOver` (additive) | — |

Each route has per-method `metadata` and `openApi`, error codes in `activities/lib/error-codes.ts`, cross-club probes in `_fixtures/isolation/inventory/activities.json`. Undo: `open` → withdraw; `confirm` → the existing coordinator path (assign the original coach again, `coach_restored`); `correct_coach` → another correction. The CSV gains the columns `hours` and `hours_taken` **at the end** (additive; existing column order kept).

## Events, Jobs, Notifications, and Cross-Module Flows

- Events (`activities/events.ts`): `activities.cover_request.opened`, `.accepted`, `.confirmed`, `.declined`, `.withdrawn`, `.expired`; payload ids and scope only, never the note. Confirmation and correction also emit the existing `activities.occurrence.coach_changed`.
- Notification types: `activities.cover_offered` (candidates), `activities.cover_accepted` (confirmers, and the requester), `activities.cover_confirmed` (requester), `activities.cover_declined` (requester and acceptor), `activities.cover_withdrawn` (the acceptor of a request the requester withdrew; #1605), `activities.cover_still_open` (coordinators, BR-CS5), `activities.coach_summary_month` (administrators and coordinators), `activities.coach_summary_own` (each coach with a row). The existing `activities.substitution_assigned` still goes to the substitute.
- Push: `activities.cover_offered`, `cover_accepted`, `cover_confirmed` (and `cover_withdrawn`, #1605) join `PUSH_ALLOW_LIST` in category `session_changes` with `sessionChange: false` and `topic: 'session'`; the template names the activity, day and time only, never the note, and a coach by first name at most (the rule of `absence_notice_reported`, #1421, which itself sits in category `attendance`). By Q-CS06 `activities.substitution_assigned` joins the list on the same terms (#1636): the substitute gets a push on a direct assignment and on a coordinator's confirmation, never for their own action; `coach_needed` stays in the app.
- Jobs: `activities:cover-requests` (every 15 min, the deadline of BR-CS4 and the notice of BR-CS5) and `activities:monthly-coach-summary` (`dailyAt` 07:00 club time, the only shapes `ClubJobSchedule` has). The summary job sends when today is on or after the club's day and the previous month is not sent yet, so a missed run catches up the next day. "Sent" is a per-club marker of the last summarised month (`activities_coach_summary_runs`: scope, `month`, `sent_at`, unique per organization and month), written in the same transaction that creates the notifications; a second run finds the marker and sends nothing. Both are new club job keys: raise `SWEEP_SCHEDULES` (and `CLUB_JOBS` if set up per club) in `ISSUE-629-retire-club-schedules.spec.ts` in the same PR.

## Security, Privacy, and Compliance

- Scope from the session (`tenantId`, `organizationId`); candidate status recomputed server-side at every read and write; a non-candidate gets 404 for the request.
- `note` and `reason` are encrypted (`encryption.ts`), never in events, push or logs; a candidate sees the note only while the request is open.
- The monthly summary notices carry counts only; names appear only in the linked report behind its feature check.
- Lawyer list (D35 items; batched lawyer list, owner decision 2026-12-13 on #1542: they do not block building, only the production release of the affected texts and data):
  - L-CS01 — a coach's reason for not running a session may reveal health data; the field is optional, labelled "not a reason, just a note for colleagues", and retained like the substitution history.
  - L-CS02 — hours led per coach per month: legal basis (contract or legitimate interest of the club) and retention; Vereino states it is not a working-time register (Kodeks pracy art. 149) for employed coaches.
  - L-CS03 — showing candidate coaches that a colleague needs cover (and who accepted) — legitimate interest among staff; no availability profiling.

## Integration Coverage

| Test | Phase | Setup | Steps | Oracle |
|---|---|---|---|---|
| TEST-CS01 | 1 | two sections, three coaches, one busy at the time, rule `coordinator` | Marek asks; Bartek and Piotr accept at once; coordinator confirms | candidates exclude the busy coach and Marek; one acceptance wins, the other 409 `cover_request_taken`; after confirm the occurrence's coach is Bartek, one `substitute_assigned` entry, notices sent |
| TEST-CS02 | 1 | rule `automatic` | ask, accept | acceptance confirms at once; `acting_role` `coach` |
| TEST-CS03 | 1 | open and accepted requests | withdraw; coordinator assigns directly; cancel; move the session; job at the deadline for an open and for an accepted request | `withdrawn`, `superseded` ×3; at the deadline the open one is `expired` with an `absence_reported` entry and the session on "needs a coach", the accepted one confirmed with the acceptor as coach; a coach cannot accept two overlapping requests |
| TEST-CS04 | 1 | phone, 375 px | the J-CS01 flow in the browser in en and pl | buttons, states and conflict text from catalogs; axe passes |
| TEST-CS05 | 2 | substitute closes a session; coordinator corrects another | | `completed_by_person_id` = substitute; correction entry with encrypted reason; outside the window 422 |
| TEST-CS06 | 3 | sessions of 60, 75 and 90 min, one match, one substitution | report, CSV, own page | `minutesLed` and `minutesTakenOver` correct; CSV old columns unchanged, new ones last; units unchanged |
| TEST-CS07 | 3 | job on the club's day, twice; a club whose run was missed on its day | | one month notice per admin/coordinator, one per coach; second run sends nothing; the missed club gets it on the next run; unsettled count named |
| TEST-CS08 | 1–3 | two clubs | cross-club probes for every new route | club B ids answer 404; export and deletion include `activities_cover_requests` and `activities_coach_summary_runs` |
| TEST-CS09 | 1 | two sessions starting 2 h + 1 min and 2 h − 1 min from now, in club time | each coach asks for cover | the first request opens; the second is refused with 422 `cover_not_allowed`, problem `past_deadline`, and no request exists (BR-CS1, #1592) |

Existing tests to rerun: TEST-010, TEST-013 (club spec), `ISSUE-629`, `ISSUE-483` (Today tile, no 403/404), `ISSUE-628`.

## Implementation Phases

### Phase 1 — coach-to-coach cover requests

- **Deliverables:** migration (`activities_cover_requests`, `club_core_club_settings.cover_confirmation`); pure rules in `lib/cover-requests.ts` (status transitions, deadline, BR-CS1…BR-CS5) with 100 % unit coverage; the helper `applySubstitution` extracted from `assign_coach` (its behaviour unchanged, TEST-010 rerun); commands open/accept/confirm/decline/withdraw; the `superseded` step in `assign_coach`, `report_absence`, `take_over`, `occurrences.update` (date/time change), `cancel` and the departure contributor; routes; events; notifications and push entries; job `activities:cover-requests`; phone UI on the session page and Today tile; settings field; club-tables, isolation inventory, i18n en/pl.
- **Tests:** TEST-CS01…CS04, TEST-CS08 (phase 1 routes).
- **Exit gate:** J-CS01 and J-CS02 pass in the browser at 375 px; `yarn verify` green.

### Phase 2 — who ran it and late corrections

- **Deliverables:** migration (`completed_by_person_id`, `completed_at`); `attendance.mark`/`reopen` set and clear them, reopen's undo restores them; `kind` value `coach_corrected`; command and route `correct_coach`; session page and attendance list line; backend session page action.
- **Tests:** TEST-CS05, TEST-CS08 (phase 2 route), TEST-010 rerun.
- **Exit gate:** J-CS03 passes; the units report credits the corrected coach.

### Phase 3 — hours and the monthly summary

- **Deliverables:** `countCoachUnits` adds minutes (pure, tested; `loadSessions` reads `endAt`); report, CSV (appended columns), `/club/coach/units` and backend report columns; migration of `activities_coach_summary_runs` (club-tables list); club job `activities:monthly-coach-summary` with the club's day (Q-CS08 default: the 2nd, 07:00 club time) and catch-up, and two notification types; `ISSUE-629` schedules raised.
- **Tests:** TEST-CS06, TEST-CS07, TEST-013 rerun.
- **Exit gate:** J-CS04 passes; a second job run sends nothing.

Phases 2 and 3 do not depend on phase 1 and may be built in any order after the owner's answers (Q-CS10).

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-CS01 | J-CS01, session page | `activities_cover_requests`, `POST …/cover-requests`, `cover_offered` | 1 | TEST-CS01, TEST-CS04 | AC-CS01 |
| REQ-CS02 | J-CS01, offer block | `POST …/accept`, row lock | 1 | TEST-CS01 | AC-CS01 |
| REQ-CS03 | J-CS01, coordinator block | `cover_confirmation`, `POST …/confirm`, `coach_changed` | 1 | TEST-CS01, TEST-CS02 | AC-CS02 |
| REQ-CS04 | J-CS02 | statuses, job `activities:cover-requests`, `cover_still_open` | 1 | TEST-CS03 | AC-CS03 |
| REQ-CS05 | J-CS03, session page | `completed_by_person_id`, `completed_at` | 2 | TEST-CS05 | AC-CS04 |
| REQ-CS06 | J-CS03, correct sheet | `coach_corrected`, `POST …/coach-correction` | 2 | TEST-CS05 | AC-CS04 |
| REQ-CS07 | units pages | `minutesLed`, `minutesTakenOver`, CSV columns | 3 | TEST-CS06 | AC-CS05 |
| REQ-CS08 | J-CS04 | job `activities:monthly-coach-summary`, two notification types | 3 | TEST-CS07 | AC-CS06 |
| REQ-CS09 | push | `PUSH_ALLOW_LIST` entries | 1 | TEST-CS01 (push payload) | AC-CS01 |
| REQ-CS10 | all | club-tables, isolation inventory | 1–3 | TEST-CS08 | AC-CS07 |

## Rollout, Migration, and Rollback

- Additive migrations only: phase 1 (`activities`, `club_core`), phase 2 (`activities`), phase 3 (`activities`, the summary marker table). Each is generated with `yarn db:generate`, reviewed for scope and committed only after the owner's yes (Q-CS09).
- No feature flag: a coach sees one more button; a club that never uses it sees no change. The default `coordinator` rule keeps the coordinator informed as today.
- Rollback: a code revert leaves the request table unused; confirmed requests already wrote ordinary history entries, so the record stays correct. The `coach_corrected` kind must stay readable by the report if phase 2 is reverted (the report reads only the occurrence's coach, so it does).

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| Two coaches accept at the same moment | double booking | row lock and status check; 409 for the second | none |
| The coordinator does not confirm in time | session runs with an unconfirmed substitute | BR-CS5 notice 24 hours before; the request expires at the start and the original coach stays recorded; the correction of phase 2 records who really ran it | low |
| Push fatigue: every free coach gets every request | ignored notices | `session_changes` category can be switched off; requests are rare (brief) | accepted |
| CSV consumers that read columns by position | broken spreadsheet macro | new columns appended at the end; release note | low |
| Hours differ from contract hours (warm-up, travel) | coach disputes the summary | the summary states "session lengths from the calendar"; no money attached | accepted |
| A05 stays untested: coaches keep arranging by phone | feature unused | measures in *Overview*; correction path keeps the record right anyway | medium |

## Acceptance Criteria

- [x] **AC-CS01** — A coach asks for cover on a future session; only free candidates are notified (with push); the first acceptance wins and later ones see "already taken". *Evidence:* PR #1591 (#1581), PR #1622 (#1605), PR #1624 (#1592); TEST-CS01 (busy coach and requester excluded, second acceptance 409 `cover_request_taken`), TEST-CS09, `ISSUE-1605`; push entries in `PUSH_ALLOW_LIST` with templates in `push-copy.ts` (PR #1660, `ISSUE-1636`).
- [x] **AC-CS02** — Under `coordinator` the substitution takes effect only after a confirmer confirms; under `automatic` it takes effect on acceptance; both write one `substitute_assigned` entry and the report credits the substitute once the session is done. *Evidence:* PR #1591, PR #1588; TEST-CS01 (coordinator rule), TEST-CS02 (automatic rule, `acting_role` `coach`), TEST-CS06 (the substitute is credited with the minutes taken over).
- [x] **AC-CS03** — An open request is withdrawn, superseded or expired as BR-CS4 says, never leaves the session without a coach, and the coordinators get one notice 24 hours before. *Evidence:* PR #1591, PR #1624; TEST-CS03 (withdrawn, superseded ×3, expired with `absence_reported` and "needs a coach", accepted request confirmed at the deadline); the 24-hour notice `activities.cover_still_open` is sent by the job `activities:cover-requests` (`services/cover-notice.ts`) and its once-only rule `coverStillOpenDue` is proven by `lib/__tests__/cover-requests.test.ts` (no integration test reads that notice).
- [x] **AC-CS04** — Closing a session names who closed it; a coordinator corrects a closed session's coach in the current or previous month with a reason, and not later. *Evidence:* PR #1587 (#1582), PR #1619 (#1607); TEST-CS05 (`completed_by_person_id` = substitute, encrypted reason, 422 `correction_window_closed` outside the window).
- [x] **AC-CS05** — The report, CSV and own page show hours led and hours as substitute; units, amounts and existing CSV columns are unchanged. *Evidence:* PR #1588 (#1583); TEST-CS06 (report, CSV with the hours columns appended last, My units), TEST-A08 and E06-S14 (existing columns and units).
- [x] **AC-CS06** — On the club's day the administrator, coordinators and coaches get one summary each for the previous month, naming unsettled sessions; a second run sends nothing. *Evidence:* PR #1588; TEST-CS07 (one notice per recipient, unsettled count, a second run and the next day's run send nothing, catch-up after a missed day), `ISSUE-629` schedules raised.
- [x] **AC-CS07** — Club B never reads or changes club A's cover requests or corrections (404); club export and deletion include the new table. *Evidence:* TEST-CS08, the `activities` isolation inventory (cover request and coach correction routes, run by `ISSUE-628`); `activities_cover_requests` and `activities_coach_summary_runs` in `activities/lib/club-tables.ts`, exercised by TEST-M07 (club export, deletion and restore).
- [x] Every listed surface uses the canonical components and covers loading, empty, error, conflict, keyboard, a11y, 375 px, light and dark, en and pl. *Evidence:* TEST-CS04 (the J-CS01 flow at 375 px in en and pl, axe in light and dark, no page overflow), TEST-CS05 and TEST-CS06 (correction sheet and report pages).
- [x] Every affected API and UI path has self-contained integration coverage and `yarn verify` passes. *Evidence:* TEST-CS01…TEST-CS09, `ISSUE-1605`, `ISSUE-1636`; `yarn verify` green on the merged phase PRs #1591, #1587, #1588 and follow-ups #1619, #1622, #1624, #1660.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md`, `BACKWARD_COMPATIBILITY.md`, `.ai/guides/spec-delivery.md`, `om-spec-writing`; `activities` substitutions, attendance, coach units, notifications and `web_push` code read |
| Data models, APIs, events, UI, and tests are internally consistent | pass | traceability table |
| Every workflow completes end to end without a catch-all integration phase | pass | J-CS01…J-CS04 map to phases 1–3 |
| Platform-native reuse and extension points were chosen before custom code | pass | DD-CS05, DD-CS06, DD-CS09; reuse map |
| UI contracts identify references, canonical components, and theme/state coverage | pass | UI table |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | phases 1–3 |
| Blocking open questions resolved and Ask First items approved | pass | owner decision 2026-12-13 on #1542 and PR #1555: Q-CS01…Q-CS08 defaults, Q-CS09 approved, Q-CS10 one spec |

Verdict: `Ready for implementation` — owner decision 2026-12-13 (#1542, PR #1555); L-CS01…L-CS03 block only the production release. Close-out 2026-12-20 (#1764): `Implemented`, every acceptance criterion ticked with its evidence; the lawyer items L-CS01…L-CS03 remain the one external item, gating only the production release.

## Open Questions

Each question had a **recommended default**, and the spec is written as if the default were accepted. The owner answered every question on 2026-12-13 ("Owner decision (2026-12-13)" on #1542 and PR #1555).

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-CS01 | Who confirms a substitution a colleague accepted? | Władek Kuć | phase 1 | **resolved 2026-12-13** — default accepted (owner decision 2026-12-13 on #1542): the section's coordinators (administrators when the section has none), with a club setting `automatic` that skips confirmation (DD-CS04) |
| Q-CS02 | Which coaches are offered a cover request? | Władek Kuć | phase 1 | **resolved 2026-12-13** — default accepted (owner decision 2026-12-13 on #1542): every coach candidate of the club on that date who is free at that time, same section listed first (DD-CS06); no per-section restriction |
| Q-CS03 | Does the requesting coach stay responsible until confirmation, and what happens at the deadline? | Władek Kuć | phase 1 | **resolved 2026-12-13** — default accepted (owner decision 2026-12-13 on #1542): yes until 2 hours before the start; then an accepted request is confirmed automatically and an open one turns into a reported absence ("needs a coach"), BR-CS4 |
| Q-CS04 | Must a substitute accept a coordinator's direct assignment? | Władek Kuć | no | **resolved 2026-12-13** — default accepted (owner decision 2026-12-13 on #1542): no, it stays direct as built (#95); the substitute is notified |
| Q-CS05 | Hours: which sessions and how measured? | Władek Kuć | phase 3 | **resolved 2026-12-13** — default accepted (owner decision 2026-12-13 on #1542): the calendar length `end_at − start_at` of the `done` sessions the report already counts (training, match/sparring and away sessions led), shown next to units; rows, units and REQ-021 amounts unchanged (DD-CS09) |
| Q-CS06 | Should the existing `coach_needed` and `substitution_assigned` notices also become web push? | Władek Kuć | no | **resolved 2026-12-13** — default accepted (owner decision 2026-12-13 on #1542): yes for `substitution_assigned` (the substitute must know), no change for `coach_needed` (coordinators already get the 2-hour warning in app) |
| Q-CS07 | Freeze a month once its summary is sent? | Władek Kuć | phase 3 | **resolved 2026-12-13** — default accepted (owner decision 2026-12-13 on #1542): no snapshot; the report stays live and corrections are limited to the current and previous month (DD-CS08) |
| Q-CS08 | On which day is the monthly summary sent? | Władek Kuć | phase 3 | **resolved 2026-12-13** — default accepted (owner decision 2026-12-13 on #1542): the 2nd of the month, 07:00 club time, fixed for every club (a club setting later if asked) |
| Q-CS09 | **Ask First:** approve (1) additive migrations: new tables `activities_cover_requests` and `activities_coach_summary_runs`, `activities_occurrences.completed_by_person_id` and `completed_at`, `club_core_club_settings.cover_confirmation`; (2) the widened history value `coach_corrected`; (3) new routes, commands, events `activities.cover_request.*`, seven notification types, three push allow-list entries, two club job keys; (4) the additive report fields and two appended CSV columns. No new ACL feature, no new module, no dependency | Władek Kuć | phases 1, 2, 3 | **approved 2026-12-13** — Ask First yes (owner decision 2026-12-13 on #1542): additive migrations (two new `activities` tables, two occurrence columns, one `club_core` setting), the widened history value `coach_corrected`, the new routes, events, notification types, push entries and two club job keys, and the additive report fields and CSV columns |
| Q-CS10 | The spec bundles three independently deployable parts (cover requests; who ran it and corrections; hours and the monthly summary). Split into separate specs? | Władek Kuć | no | **resolved 2026-12-13** — keep one spec with phases inside, do not split (owner decision 2026-12-13 on #1542); recorded default: keep one spec with three separately built phases; the issue asks for one spec file, and they share the substitution history. The design review recommended a split (phase 1 is a new state machine; phases 2–3 change the meaning of the REQ-008/REQ-021 report); the alternative is a second spec for phases 2–3 |

Legal items L-CS01…L-CS03 go to the batched lawyer list (D35; owner decision 2026-12-13 on #1542). They do not block building any phase; they block only the production release of the affected texts and data.

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-13-vereino-coach-substitutions-and-settlement/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row), so parallel PRs never conflict here; `cat .ai/specs/changelog/2026-12-13-vereino-coach-substitutions-and-settlement/*.md` lists them in date order. Never add rows to this section.
