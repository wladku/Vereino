# Vereino — absence and injury notices from guardians, visible in attendance (E44, D-059)

**Date**: 2026-12-09
**Status**: Implemented — phase 1 (#1420, PR #1424), phase 2 (#1421, PR #1431) and follow-ups #1438 (PR #1481), #1469 (PR #1477) on `main` (close-out #1644, 2026-12-16); approved by the owner on 2026-12-10 on PR #1373 (spec story #1359, epic #1358, decision D-059). Production gate: enabling phase 2 in production waits for the lawyer's answers on Q-AN05 and Q-AN06 (batched lawyer list).

> Use `om-spec-writing` for every new application, multi-module feature, or other non-trivial business slice. Keep every section below; write `N/A — {reason}` when a section does not apply. Change the status to `Ready for implementation` only after every blocking open question is resolved and the traceability table covers every requirement.

## TLDR

D-059 (owner, 2026-12-09) lets a guardian, or an adult member, tell the club from the phone that a participant will be away, and why in one word. This spec designs it inside the existing `activities` module.

- **What is built:** an **absence notice** for one person:
  - for **one session**, a **range of dates**, or **until further notice** (with an optional expected return date);
  - with a **category**: injury, illness or other, and an optional short note (at most 200 characters). No diagnosis, no documents.
- **What it does:** the notice writes an absence ("no") into the person's attendance declaration for every session it covers, now and as new sessions appear, and links each one to the notice. Every place that already reads declarations (the coach's list, the SZSP copy view, the PZPN attendance CSV, the declaration share) then treats the absence as **excused**, with no change of its rules.
- **Who sees what:**
  - the coach of the session sees the child as "excused" with the category; the note on tap;
  - the section coordinator sees the open notices of a group, injuries first, with the expected return;
  - other guardians and participants see nothing.
- **What is reused:** declarations and attendance (`activities_attendances`, the declare command's rules), guardianships (`people`), group rosters (`groups`), notifications and web push (D-053), the "All clubs" contribution (D-054), the many-clubs isolation (D-034) and the club data export and deletion.
- **What Vereino does not have today:** any reason on a declaration, any absence longer than one session, and any coach notification about declarations. A declaration covers one session and ends with it.
- **Smallest coherent outcome (phase 1):** a guardian reports an injury for two weeks on the phone; every session of the child's groups in those two weeks shows the child as excused, with "injury", on the coach's attendance list.

## Problem Statement

- **Today.** Guardians tell the coach about a missed training or an injury in the group chat or by phone (D-059 *Context*; the first-club account of 2026-11-26: the club talks to parents only in WhatsApp groups and chases them by phone). The message is lost among others; the coach builds the session's list from memory.
- **What Vereino offers today.** For a training the club asks only for absences (`absence_only`, D-022, D-026). A guardian declares "no" for one session at a time (`activities.attendance.declare`), with no reason, until the session starts. An injured child misses a run of sessions, so the guardian must declare each one, or writes to the chat instead.
- **What the coach and the coordinator lack.** The coach cannot tell "will not come" from "injured, out for weeks". The coordinator has no list of who is out with an injury in a group.
- **Why it matters beyond the list.** An absence declared before a session counts as "excused" in the SZSP copy view (D-050, decided on #1017) and in the PZPN attendance CSV. Absences reported only in the chat are lost there and count as plain absences.

## Overview and Success Measures

- **Primary outcome:** at a pilot club, most planned absences of a group reach the coach through Vereino rather than the chat. Target: within the first month, at least half of the absences of one group's trainings are covered by a declaration or a notice made before the session.
- **Leading indicators:**
  - notices per club per week, by category and by who reported them (guardian, adult member, ward, staff);
  - share of a notice's covered sessions where the coach then marked the child absent (the notice was right) or present (the child came anyway);
  - the declaration share (`api/activities/reports/declaration-share`): actual absences pre-reported by a member, over all actual absences, before and after the feature is switched on.
- **Baseline:** the declaration share of the pilot club before phase 1 ships. Unknown today: no pilot club runs attendance in Vereino yet (A01).
- **Market / product reference:** the competitor benchmark of 2026-10-23 found coaches taking attendance with the statuses "present, absent, excused or injured" in another club app (`research/2026-10-23-benchmark-competitors.md`, row 3).
  - **Adopted:** "excused" as an attendance outcome and "injured" as a visible reason.
  - **Rejected:** a separate "injured" attendance status set by the coach. In Vereino the reason comes from the guardian's notice, and the coach's mark stays present, absent or late. A fourth mark would change every attendance report.

## Goals

- **REQ-AN01** — A guardian reports an absence of a ward from the phone, for one session, for a range of dates, or until further notice with an optional expected return date (D-029).
- **REQ-AN02** — An adult member reports their own absence the same way. A ward with an own account reports for themself as the club's declaration policy allows (Q-AN01).
- **REQ-AN03** — A notice carries a category (injury, illness, other) and an optional note of at most 200 characters. The form warns not to write medical details. No diagnosis, document or file is stored.
- **REQ-AN04** — A notice covers every session of the person's groups in its range that has not started, including sessions created or moved into the range later. For each, the person's declaration becomes "no", linked to the notice.
- **REQ-AN05** — The reporter, the person's other guardians and the club's staff may change the range, end the notice early ("back from …") or withdraw it. Sessions no longer covered get their declaration back as it was, unless someone changed it since.
- **REQ-AN06** — The coach of a session sees each child covered by a notice as "excused" with the category, before and during the session, on the phone attendance list; the note on tap. The summary counts excused children apart from other absences.
- **REQ-AN07** — The section coordinator sees, per group on the phone, the open notices: person, category, since, until or expected return. Injuries come first.
- **REQ-AN08** — An absence covered by a notice made before the session counts as excused in the SZSP copy view, the PZPN attendance CSV and the declaration share, through the existing rule (`declared = no` before the start). Coach units and the grant statement do not change.
- **REQ-AN09** — The coach of a session is notified when a notice covers it within the next 24 hours (in the app; push in the `attendance` category). The lock-screen text names neither the child's surname nor the category (D-053).
- **REQ-AN10** — The reporter is reminded on the expected return date of an open notice ("Is Jan back?"), with "back from today" and "still away" actions, and then once a week while the notice stays open; an open notice never ends by itself (Q-AN02).
- **REQ-AN11** — A guardian with children in several clubs reports in the child's club (D-054); "All clubs" does not ask to declare sessions a notice covers. No notice, category or note crosses clubs (D-034).
- **REQ-AN12** — The category and the note are deleted a fixed time after the notice ends (Q-AN06); the notice's dates and the excused declarations stay. A leaving person's notices and a deleted club's notices are deleted with their other data.

## Non-goals

- Medical records, diagnoses, uploads of medical documents, insurance claims, return-to-play clearances (D-059).
- A fourth coach mark ("injured") next to present, absent and late.
- A per-person attendance percentage report. Vereino has none today; adding one is its own decision.
- Changing who may declare a single session (the declaration policy, D-006, D-026) or the confirm-by deadline for single declarations.
- Notices for staff. A coach's own absence stays the substitution flow (`ReportAbsence`, DD-12 of the club spec).
- Absences from one-off club events with parts (D-032) other than through their sessions.

## Proposed Solution

One new table in `activities`, `activities_absence_notices`, and one new nullable column on `activities_attendances`, `absence_notice_id`. A notice is a person-level fact with a date range. **Applying** a notice writes the same declaration a guardian would write for each covered session (`declared = no`, `source = notice`, `absence_notice_id` set), through the same internal function as `activities.attendance.declare` (`writeDeclaration`), so roster checks, the policy for minors and events stay one code path. Because every report already reads the declaration, excused absences need no change in SZSP, the PZPN CSV or the declaration share.

New sessions enter a range later (a series extended, a session moved, a new group joined). A subscriber on `activities.occurrence.generated`, `activities.occurrence.updated` (a move) and the group membership events re-applies the open notices of the people concerned. A daily club job is not needed for coverage; it only sends the expected-return reminders and clears the category and note after retention (phase 2).

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| DD-AN01 Notices live in `activities`, no new module | attendance and declarations are `activities`' invariant; applying a notice must be in the same transaction as the declarations | a new `absences` module | two modules would have to stay consistent across a transaction; the declare logic would be reached through a DI hook |
| DD-AN02 Materialise: a notice writes `declared = no` per covered session, linked by `absence_notice_id` | every consumer (coach list, SZSP, PZPN CSV, declaration share, "All clubs") already reads the declaration; one rule for "excused" | compute "covered by a notice" at read time in each consumer | five consumers would each need the range logic; a session moved later would change history silently |
| DD-AN03 Only sessions not yet started are covered (Q-AN04) | a declaration closes at the start (`declarationWindow`); no backdating keeps "excused = reported before" true | allow guardians to backdate | would make any absence "excused" after the fact; the coordinator's SZSP override stays the correction tool (REQ-SZ07) |
| DD-AN04 A notice may cover a `confirm` session after its confirm-by deadline, never after its start | an injury happens late; the deadline exists to count players, and an absence only lowers the count | keep the deadline for notices | a child injured on Saturday could not be excused for Sunday's match (Q-AN03) |
| DD-AN05 Three fixed categories, a 200-character note, no club-defined categories and no club switch to hide them in v1 (Q-AN08) | the least health data that still tells the coach "out for weeks" (D-059 point 2, D-038 precedent) | club-defined reason lists | invites diagnoses; harder to clear after retention |
| DD-AN06 The note is encrypted at rest; the category is stored as a code; the session coach, the section coordinator and the club administrator read the note, each staff read logged (Q-AN05) | the note is free text that may contain health data despite the warning; the code is needed for the coordinator's list ordering | encrypt both | the code alone reveals the same as the list shows; encryption would block the per-group ordering query (Q-AN05 asks the lawyer list) |
| DD-AN07 Ending or withdrawing restores only declarations still written by the notice | a guardian who changed one session ("he is coming on Friday after all") keeps that choice | restore all covered sessions | overwrites a later, more specific answer |
| DD-AN08 The coach is notified (in the app and by push, never by e-mail) only for sessions within 24 hours; earlier ones are visible in the list; the coordinator gets no notifications (Q-AN07) | the coach plans at the session, not daily; fewer notifications (D-053 quiet hours still apply) | notify on every notice | a three-week injury would notify the coach once per notice but for weeks of sessions he does not look at yet |
| DD-AN09 Reuse the existing push category `attendance` | users already chose it in their preferences; no new preference | a new category `absences` | one more switch for a small flow |
| DD-AN10 A ward's own notice follows the club's declaration policy per session (immediate, guardian confirms, guardian only); the guardians are always told (Q-AN01) | one rule for what a minor may declare; no new setting | notices by wards always final | the club chose the policy for declarations; a notice is several declarations (Q-AN01) |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| **Absence notice** (*zgłoszenie nieobecności*) | one person, one reporter, one category, a start date, an end date or none ("until further notice"), an optional expected return date, an optional note | `activities_absence_notices` | — |
| **Kind** | `session` (exactly one occurrence, `occurrence_id` set, dates = that session's date), `range` (`starts_on` … `ends_on`, both inclusive, club time zone), `open` (`ends_on` null) | notice row | 422 `activities_absence_notice_invalid_range` when `ends_on < starts_on` or the range is longer than 180 days (Q-AN02) |
| **Category** | `injury` (*kontuzja*), `illness` (*choroba*), `other` (*inna przyczyna*) | notice row | 422 on any other value |
| **Covered session** | an occurrence with the person on its roster (participant of one of its groups on that date), `status = planned`, `start_at` in the club's time zone on a date within the notice's range, and `start_at > now` at the moment of applying | `activities_occurrences`, `groups` roster | sessions already started are skipped silently and counted in the response (`skippedStarted`) |
| **Applying** | for each covered session: upsert the attendance row with `declared = no`, `source = notice`, `absence_notice_id = notice.id`, `declared_by_person_id = reporter`, through `writeDeclaration` with the policy outcome for minors (DD-AN10); a row whose declaration is a final "yes" or "no" by another source since the notice is **not** overwritten when re-applying (DD-AN07) | `activities_attendances` | one transaction per notice write; partial failure rolls back |
| **Un-applying** | for each session that leaves the range (end earlier, withdrawal, range moved): when the row still has `absence_notice_id = notice.id` and `source = notice`, set `declared = unknown`, clear `absence_notice_id`, `declared_by_person_id`, `declared_at` | `activities_attendances` | rows changed by someone else since are kept as they are |
| **Excused** | an attendance row with `declared = no`, final, declared before `start_at`, and `actual` absent or not marked. Reported by the existing `pzpnAttendanceStatus` and `szspMappedStatus`; the coach list shows "excused" and, when `absence_notice_id` is set, the category | `activities/lib/pzpn-export.ts`, `lib/szsp-attendance.ts` | unchanged rule (REQ-AN08) |
| **Open notice** | `status = active` and (`ends_on` null or `ends_on >= today`) | notice row | — |
| **Status** | `active` → `ended` (the reporter or staff set "back from D": `ends_on = D − 1 day`) or `withdrawn` (the notice was a mistake; all its future declarations un-applied). Past sessions keep their declarations in both cases | notice row | 409 `activities_absence_notice_closed` on any change to an ended or withdrawn notice |
| **Retention** | the category and the note are cleared `retention_days` after the notice ends or is withdrawn (default 30, Q-AN06); for an open notice, never while it is open | daily club job | the job is idempotent; a cleared notice shows "absence" with no category |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Guardian | create, change, end, withdraw notices for a ward; see the ward's notices with category and note | an active guardianship of the person on the dates (`people` `activeGuardians`) | `activities.attendance.declare` (existing) |
| Adult member | the same for themself | the session user's own person, 18 or older on the start date | `activities.attendance.declare` |
| Ward with an own account | the same for themself; each covered declaration follows the declaration policy (DD-AN10) | own person | `activities.attendance.declare` |
| Coach / instructor | create a notice for a participant of a group they coach (a guardian phoned); see category of notices covering their sessions; see the note on tap; end a notice ("came back") | the coach's groups (existing `personScope` of the attendance list) | `activities.coach` (existing) |
| Section coordinator | everything the coach can, for the groups of their section; the open notices list per group | coordinator's sections | `activities.coach` + coordinator grant (existing) |
| Club administrator | everything, all groups | the club | `activities.manage` (existing) |
| Other guardians, participants, treasurer, facility attendant | nothing | — | — |

Scope is the session's tenant and organization only; every id in a payload (person, occurrence, notice) is read in that scope, and a club B id answers 404 like an unknown id (D-034). No system-scope read is added.

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Declarations, the policy for minors, the declaration window | reuse | `activities` (`writeDeclaration`, `lib/policy.ts`) | internal function in the same module | one rule for what may be declared |
| Notice storage and applying | app-own (new table) | `activities` | new command `activities.absence_notice.*` | DD-AN01 |
| Guardianships, ages | reuse | `people` | existing `activities/services/directory.ts` (`activeGuardians`, birth date) | already used by the declare command |
| Rosters and membership changes | reuse | `groups` | existing roster read; events `groups.membership.created/updated` | already consumed by `drop-declarations-on-membership-updated` |
| Excused in SZSP and the PZPN CSV | reuse, unchanged | `activities` (`pzpn-export.ts`, `szsp-attendance.ts`) | reads `declared`, `declared_at` | DD-AN02 |
| Notifications and push | reuse | platform `notifications`, `web_push` (`attendance` category) | new notification types in `activities/notifications.ts`; allow-list in `web_push/lib/categories.ts` | DD-AN09 |
| "All clubs" | extend | `activities/services/all-clubs-contribution.ts` | existing contributor | sessions covered by a notice are no longer "to declare" |
| Leaving person, club deletion | extend | `people.departure.activities` contributor; `lib/club-tables.ts` | existing contributors | REQ-AN12 |
| Daily job | reuse | `foundation` club jobs (`lib/club-jobs.ts`) | new club job key `activities:absence-notices-daily` | raises `SWEEP_SCHEDULES` in `ISSUE-629` |

## Architecture and Data Flow

```text
guardian (phone) -> POST /api/activities/absence-notices -> activities.absence_notice.create
                     -> activities_absence_notices (row)
                     -> writeDeclaration × covered sessions -> activities_attendances (declared=no, source=notice, absence_notice_id)
                     -> event activities.absence_notice.created (ids only)
                         -> subscriber notify-coach-absence-notice (sessions within 24 h) -> notifications (+ web push 'attendance')
occurrence generated / updated (moved), membership created -> subscriber apply-open-absence-notices -> writeDeclaration (same rules)
daily club job activities:absence-notices-daily -> expected-return reminders; retention clear of category and note
coach (phone) -> GET /api/activities/occurrences/{id}/attendance -> rows + excused + category (+ note on tap via notice read)
coordinator (phone) -> GET /api/activities/absence-notices?groupId=…&open=true
```

- **Module boundaries:** all writes in `activities`; `people` and `groups` are read through the existing DI services and events, no ORM relation.
- **Extension points:** notification types, the web push allow-list, the "All clubs" contributor, the departure contributor, the club tables list.
- **Alternatives considered:** read-time computation (rejected, DD-AN02); a new module (rejected, DD-AN01).
- **Compatibility:** `activities_attendances.source` gains the value `notice` (additive); the attendance list response gains optional fields `excused` and `absenceNotice` (additive); `declarationSummary` gains a count `excused` (additive). Existing clients ignore new fields. `BACKWARD_COMPATIBILITY.md`: additive only.

## User Journeys

### Journey J-AN01 — A guardian reports an injury for two weeks (phone, 375 px)

1. The guardian opens the child's page (`/club/wards/[personId]`) and taps **Zgłoś nieobecność**, or taps **Nie będzie** → **Dłużej?** on a session page.
2. The form asks: which child (preselected), **one session / from–to / until further notice**, the dates, the category (three large choices), an optional note with the warning "Nie wpisuj szczegółów medycznych", and for "until further notice" an optional expected return.
3. Before saving, the form shows "Obejmie 6 terminów" with the first and last; saving writes the notice and the six declarations in one transaction.
4. Success: the child's page lists the notice; each session page shows "Zgłoszona nieobecność: kontuzja, do 23.12".
5. Failures: no session in range → the notice is saved and says "Brak terminów w tym okresie" (a later session will be covered); a session of the range has already started → it is skipped and named; 403 if the guardianship has ended; 409 on a stale version when the notice is edited from two phones.

### Journey J-AN02 — The coach sees who is out (phone, before and during the session)

1. The coach opens the session's attendance list (`/club/occurrences/[id]/attendance`).
2. The summary reads "12 potwierdzonych · 2 usprawiedliwionych · 1 bez odpowiedzi". Covered children show the tag **Usprawiedliwiony · kontuzja** and the planned return.
3. A tap on the tag shows the note (if any) and who reported it; the read is logged (DD-AN06, Q-AN05).
4. At check-off the covered children are prefilled absent; the coach can still mark one present (the child came anyway). The notice is unchanged; the coach can tap **Wrócił** to end it from today.

### Journey J-AN03 — The coordinator looks at open injuries (phone)

1. On the group page (`/club/groups/[id]`) the coordinator follows the link **Nieobecności** to the page `/club/absence-notices?groupId=…` (built as a page linked from the group page's actions spot instead of a tab, since `groups` may not import `activities`; #1421).
2. The list shows open notices, injuries first, then illness and other, each with since, until or expected return, and the number of sessions covered in the next 14 days.
3. A row opens the notice; the coordinator can end it or withdraw it (a mistake) with a reason.

### Journey J-AN04 — "Back from today" and the expected return reminder

1. On the expected return date of an open notice the reporter gets a notification "Czy Jan wrócił na zajęcia?".
2. **Wrócił od dziś** ends the notice; future sessions get their declarations back (DD-AN07). **Nadal nieobecny** keeps it open and asks for a new expected date (optional).
3. Without an answer nothing changes; the reminder is not repeated more than once a week.

### Journey J-AN05 — A coach records a notice on the phone after a parent's call

1. From the attendance list the coach taps **Dodaj zgłoszenie** (built on the attendance list only, not on the group's absences page; #1421), chooses the child from the group's roster and fills the same form.
2. The notice records the coach as reporter (`source = staff` on the declarations); the guardians are notified "Trener zgłosił nieobecność Jana" so a wrong notice is noticed.

## UI and Interaction Contracts

Phone first for every surface (D-029); all routes are member pages under `/club` built with Tailwind and the `@vereino/ui` primitives, like the closest references below. No `/backend` page is added: the club administrator reaches notices through the same `/club` pages (the panel attendance pages gain the read-only tag only).

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| `/club/wards/[personId]` (section "Nieobecności") and `/club/profile` (own) | list the person's notices; **Zgłoś nieobecność** | `GET /api/activities/absence-notices?personId=` | `people/frontend/club/wards/[personId]/page.tsx` | existing member page shell, `@vereino/ui` list rows, `Tag` with a status variant | loading, empty ("Brak zgłoszeń"), error, permission denied | REQ-AN01, REQ-AN02 |
| `/club/absence-notices/new` and `/club/absence-notices/[id]` | the form: person, kind, dates, category, note, expected return; preview "Obejmie N terminów"; end, withdraw | `POST`, `PUT`, `POST …/end`, `POST …/withdraw`; preview `GET /api/activities/absence-notices/preview` | `activities/components/club/ReportAbsence.tsx` (coach's absence form) | member form primitives, radio cards for the category (44 px targets), date inputs, character counter | validation, saving, conflict (409 stale → reload), started sessions skipped, success toast | REQ-AN01–AN05 |
| `/club/occurrences/[id]` (session page) | "Nie będzie → Dłużej?" link into the form; covered state banner | existing session read + notice fields | `ClubSessionPage.tsx` | existing | covered, not covered | REQ-AN01, REQ-AN06 |
| `/club/occurrences/[id]/attendance` | tag "Usprawiedliwiony · {category}", summary count, note on tap, **Wrócił**, **Dodaj zgłoszenie** | `GET /api/activities/occurrences/{id}/attendance` (+ fields); `GET /api/activities/absence-notices/{id}` | `ClubAttendancePage.tsx` | existing rows, `Tag` (status variant, never `brand`) | loading, empty, error; filter "Usprawiedliwieni" | REQ-AN06 |
| `/club/absence-notices?groupId=` (built instead of a `/club/groups/[id]` tab **Nieobecności**, linked from the group page's actions spot; #1421) | open notices of the group, injuries first | `GET /api/activities/absence-notices?groupId=&open=true` | `groups/frontend/club/groups/[id]/page.tsx` | tabs picked by role (lesson `tabs-primitives-drop-data-testid`), list rows | loading, empty ("Nikt nie zgłosił nieobecności"), error, no access (hidden tab, `nullWhenForbidden`) | REQ-AN07 |

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Guardian | Today → child → **Zgłoś nieobecność** | Today: a card per open notice of a ward ("Jan — kontuzja, do 23.12") | Today → child → form → save: 3 taps |
| Coach | Today → session → attendance | the session block summary gains "N usprawiedliwionych" | Today → session → attendance list: 2 taps |
| Section coordinator | Groups → group → Nieobecności | none | Groups → group → tab: 3 taps |

| Surface / widget | Empty state guidance and action | Responsive behavior | Keyboard / focus behavior |
|---|---|---|---|
| Notice form | "Zgłoś, że {name} nie będzie na zajęciach" + the three kinds | one column at 375 px, no horizontal scroll | focus on the first field; category radios by arrow keys; Enter submits; errors announced with `aria-live` |
| Group tab | "Nikt nie zgłosił nieobecności" | rows stack the dates under the name | rows are links, focusable in order |

### `/club/absence-notices/new` — Report an absence (phone)

```text
┌───────────────────────────────────┐
│ ← Zgłoś nieobecność               │
│ Kto: [ Jan Kowalski        ▾ ]    │
│ ( ) jeden termin                  │
│ (•) od – do   [09.12] – [23.12]   │
│ ( ) do odwołania  powrót ok. [  ] │
│ Przyczyna:                        │
│ [ Kontuzja ] [ Choroba ] [ Inna ] │
│ Uwagi (opcjonalnie, 0/200)        │
│ [                               ] │
│ ⓘ Nie wpisuj szczegółów medycznych│
│ Obejmie 6 terminów: 10.12 … 23.12 │
│            [ Zgłoś ]              │
└───────────────────────────────────┘
```

- **Behavior:** the preview refreshes on every date or person change (debounced read); "Zgłoś" disabled until a kind and a category are chosen; after save the user returns to where they started.
- **Responsive and accessibility:** 44 px targets; labels on every input; the warning is linked by `aria-describedby` to the note; colour never carries the category alone.
- **Localization:** `activities.absenceNotices.*` in `i18n/en.json` and `i18n/pl.json`; Polish uses "termin" for a session and "prowadzący" for the person running it (glossary rules 1 and 2, `check-glossary.mjs`).
- **Design-system and theming:** semantic tokens only; `Tag` with status variants (`warning` for injury, `info` for illness, `neutral` for other); light and dark checked.

### `/club/occurrences/[id]/attendance` — the coach's list (changed rows)

```text
│ Kowalski Jan    [Usprawiedliwiony · kontuzja]  do 23.12   │
│ Nowak Piotr     [Potwierdzony]          ( )ob ( )nb ( )sp │
```

## Data Models

### `AbsenceNotice` / `activities_absence_notices` (new, phase 1)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `id` | uuid | primary key | no | immutable |
| `tenant_id` / `organization_id` | uuid | `(tenant_id, organization_id)`; `(organization_id, person_id, status)`; `(organization_id, status, ends_on)` | no | trusted context only |
| `person_id` | uuid (scalar, `people_persons`) | indexed | no | immutable |
| `reported_by_person_id` | uuid (scalar) | — | no | immutable |
| `reported_as` | text: `self` / `guardian` / `staff` | — | no | immutable |
| `kind` | text: `session` / `range` / `open` | — | no | editable while active |
| `occurrence_id` | uuid, null unless `kind = session` | — | no | — |
| `starts_on` | date | — | no | ≥ today on create (club time zone) |
| `ends_on` | date, null for `open` | — | no | ≥ `starts_on`; ≤ `starts_on` + 180 days (Q-AN02) |
| `expected_return_on` | date, null | — | no | only for `open`; > `starts_on` |
| `category` | text: `injury` / `illness` / `other`, **null after retention** | — | health data (code) | cleared by the daily job (REQ-AN12) |
| `note` | text, null, ≤ 200 characters | — | **encrypted** (`activities/encryption.ts`) | cleared with the category |
| `status` | text: `active` / `ended` / `withdrawn` | indexed with `ends_on` | no | transitions in `lib/absence-notices.ts` |
| `closed_at`, `closed_by_person_id`, `close_reason` | timestamp, uuid, text (≤ 200, encrypted), all null | — | reason encrypted | set on end or withdraw |
| `last_reminded_at` | timestamp, null | — | no | daily job |
| `category_cleared_at` | timestamp, null | — | no | daily job |
| `created_at`, `updated_at`, `deleted_at` | timestamps | — | no | `updated_at` is the optimistic-lock version |

### `activities_attendances` (changed, phase 1)

- New column `absence_notice_id` uuid null (scalar id of the notice); index `(organization_id, absence_notice_id)`.
- `source` gains the value `notice` (text column, no constraint change).

Both are additive (one migration, Q-AN11). The new table joins `ACTIVITIES_CLUB_TABLES` in the same PR; a leaving person's notices are deleted by the `people.departure.activities` contributor; `club_core delete-club` deletes them with the club.

## API, Command, and Error Contracts

All routes are custom guarded command routes in `activities/api/absence-notices/` with per-method `metadata` and `openApi`; scope from the session; error codes in `activities/lib/error-codes.ts` thrown from `api/errors.ts`; list responses `{ items, total, page, pageSize, totalPages }`.

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| `GET` | `/api/activities/absence-notices` | auth + `activities.attendance.declare` or `activities.coach`; record grant per row | `personId?`, `groupId?`, `open?`, `page`, `pageSize` | list of notices the caller may see; `category` and `hasNote` (never the note) | 400; rows outside the caller's grant are not listed | REQ-AN07 |
| `GET` | `/api/activities/absence-notices/{id}` | as above | — | the notice with `note`; a staff read is logged (`activities_contact_access_log`, purpose `absence_note`, Q-AN05) | 404 unknown or other club | REQ-AN06 |
| `GET` | `/api/activities/absence-notices/preview` | as `POST` | `personId`, `kind`, dates | `{ sessions: [{ id, startAt, groupName }], skippedStarted }` | 400, 404 | REQ-AN01 |
| `POST` → `activities.absence_notice.create` | `/api/activities/absence-notices` | `activities.attendance.declare` (self or guardian) or `activities.coach` (staff, own groups) | `personId`, `kind`, `occurrenceId?`, `startsOn`, `endsOn?`, `expectedReturnOn?`, `category`, `note?` | 201 `{ id, coveredSessions, skippedStarted }`; event `activities.absence_notice.created` | 403 `activities_absence_notice_forbidden`; 404 person/occurrence; 422 `activities_absence_notice_invalid_range`, `…_note_too_long`, `…_past_start` | REQ-AN01–AN04 |
| `PUT` → `activities.absence_notice.update` | `/api/activities/absence-notices/{id}` | reporter, the person's guardians, staff with grant | dates, category, note, `updatedAt` | 200; re-applies and un-applies; event `activities.absence_notice.updated` | 409 stale; 409 `activities_absence_notice_closed`; 422 as create | REQ-AN05 |
| `POST` → `activities.absence_notice.end` | `/api/activities/absence-notices/{id}/end` | as update | `backOn` (default today), `updatedAt` | 200; `ends_on = backOn − 1`; un-applies after it; event `activities.absence_notice.ended` | 409 stale or closed | REQ-AN05, REQ-AN10 |
| `POST` → `activities.absence_notice.withdraw` | `/api/activities/absence-notices/{id}/withdraw` | as update | `reason?`, `updatedAt` | 200; un-applies every future session; event `activities.absence_notice.withdrawn` | 409 | REQ-AN05 |
| `GET` (changed) | `/api/activities/occurrences/{id}/attendance` | existing | existing | rows gain `excused: boolean` and `absenceNotice?: { id, category, endsOn, expectedReturnOn, hasNote }`; summary gains `excused` | existing | REQ-AN06 |

Commands are undoable where the platform supports it (create → withdraw); every write is in the action log (never filter its encrypted columns, lesson `action-log-columns-encrypted-at-rest`). Events carry ids only (`noticeId`, `personId`, `occurrenceIds`), never the category or note. A command applying a notice locks the notice row and writes the declarations in one transaction; two parallel edits of one notice: one wins, the other gets 409.

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| `activities.absence_notice.created` / `updated` | `activities` | `subscribers/notify-absence-notice.ts` | coaches of covered sessions starting within 24 h: notification `activities.absence_notice_reported` (push `attendance`); guardians when the reporter was staff or a ward: `activities.absence_notice_by_other`, except a ward's notice whose sessions already ask the guardians to confirm (`guardian_confirmation_needed`; #1438) | post-commit; one notification per coach per notice per day (dedupe key) |
| `activities.occurrence.generated`, `activities.occurrence.updated` (a move), `groups.membership.created` | `activities`, `groups` | `subscribers/apply-open-absence-notices.ts` | apply the open notices of the roster's people to the new or moved session | idempotent upsert; skips rows changed by another source |
| `activities.occurrence.updated` (moved out of a range) | `activities` | same subscriber | un-apply | idempotent |
| daily club job `activities:absence-notices-daily` | `foundation` club jobs | `activities` | expected-return reminders (`activities.absence_notice_return_check`, at most weekly); clear category and note after retention; close `range` notices whose `ends_on` passed (status stays `active`, nothing else to do; the list filters by date) | idempotent per day; new key raises `SWEEP_SCHEDULES` (and `CLUB_JOBS`) in `ISSUE-629-retire-club-schedules.spec.ts` |
| `people.departure` | `people` | `activities` contributor | delete the person's notices | existing contract |

Push text (D-053): "Nieobecność: Jan, wt 17:00" — first name and session time, no surname, no category. E-mail is not sent for these types (in the app and push only; Q-AN07).

## Security, Privacy, and Compliance

- **Authorization:** existing features only (`activities.attendance.declare`, `activities.coach`, `activities.manage`) plus the record grants (guardianship, own person, coach's groups, coordinator's sections); never role names. A coach of group A does not see a notice's category on a session of group B unless the person is on that session's roster and the coach runs it.
- **Tenant isolation:** every read and write scoped by the session's tenant and organization; payload ids read in scope; club B ids → 404 (`ISSUE-628` probes every new route; `seed-activities.ts` gains notices).
- **Health data (GDPR Art. 9):** the categories "injury" and "illness" are health data. Minimisation: three codes, a 200-character note with a warning, no diagnoses, no files; the note encrypted; the category and the note cleared after retention; staff note reads logged. The legal basis (the guardian's explicit consent, or the club's legitimate interest in the safety of a minor training under its care), the information text for guardians and the retention period go to the batched lawyer list (Q-AN05, Q-AN06). ⚠ Blocks production enablement only, not building.
- **Other guardians:** never see another child's notice; a group's roster seen by guardians (where consented, D-022 Q12) does not show notices.
- **Several clubs (D-054):** a notice is a row of one club; "All clubs" shows only that a session needs no declaration; no category leaves the club.
- **Abuse and failure modes:** a guardian cannot backdate (DD-AN03); range length capped (Q-AN02); rate limit on create (20 per person per day); a staff-made notice notifies the guardians (J-AN05); a ward's notice follows the policy (DD-AN10).

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-AN01 | integration (API + UI, 375 px) | club, group with weekly trainings, guardian of Jan | guardian reports an injury for two weeks via the form | notice persisted; preview count equals covered sessions; each covered attendance row `declared = no`, `source = notice`, `absence_notice_id` set; pl and en | REQ-AN01, REQ-AN03, REQ-AN04 |
| TEST-AN02 | integration (API) | adult member; ward 16+ with own account under `guardian_confirm` | each reports for self | adult rows final; ward rows `pending_guardian`, guardians notified | REQ-AN02 |
| TEST-AN03 | integration (API) | open notice for Jan | coordinator extends the series; Jan joins a second group; a session is moved into and out of the range | new and moved-in sessions covered; moved-out session un-applied; a session started before the notice skipped | REQ-AN04 |
| TEST-AN04 | integration (API) | notice covering four sessions; guardian set session 3 to "yes" since | end "back from" session 2's date; withdraw a second notice | sessions 2 and 4 back to `unknown`; session 3 stays "yes"; withdrawn notice's future rows cleared; past rows kept; 409 on a stale `updatedAt` | REQ-AN05 |
| TEST-AN05 | integration (UI, 375 px) | covered child and uncovered children | coach opens the attendance list; taps the tag | tag "excused · injury"; summary `excused` 1; note shown; access log row written; check-off prefilled absent; no console errors; no 403/404 on the page | REQ-AN06 |
| TEST-AN06 | integration (UI) | three open notices in a group (injury, illness, other), one ended | coordinator opens the group tab | three rows, injury first; ended not shown; coach of another group gets no tab | REQ-AN07 |
| TEST-AN07 | integration (API) | covered session marked absent; uncovered absent child; covered child marked present | read SZSP view and PZPN CSV; declaration share | covered → excused; uncovered → absent; present → present; declaration share counts the covered absence as pre-reported; coach units unchanged | REQ-AN08 |
| TEST-AN08 | integration (API) | notice covering a session in 3 h and one in 5 days | create | the session's coach gets one notification and one push payload without surname or category; no notification for the 5-day session | REQ-AN09 |
| TEST-AN09 | integration (CLI / job) | open notice with expected return today; ended notice 31 days ago | run the daily club job twice | one reminder; category and note of the old notice cleared; second run changes nothing | REQ-AN10, REQ-AN12 |
| TEST-AN10 | security (isolation) | clubs A and B seeded | `ISSUE-628` probes every new route with club B ids; guardian of A reads B's notice | 404 like an unknown id; no 403 | REQ-AN11 |
| TEST-AN11 | security | other guardian, treasurer, coach of another group | read and write the routes | 403 or 404 per grant; no category in any refusal | REQ-AN06, REQ-AN07 |
| TEST-AN12 | integration (API) | guardian linked to two clubs, open notice in club A | read "All clubs" actions | covered sessions of A are not "to declare"; nothing of A's notice in B | REQ-AN11 |
| TEST-AN13 | integration (CLI) | club with notices | `club_core export-club`, `delete-club`; person departure | export contains notices; deletion leaves none; departure deletes the person's notices | REQ-AN12 |

Unit tests (100 % lines, branches, functions): `lib/absence-notices.ts` (range validation, covered-session selection in the club time zone, status transitions, apply/un-apply decisions per row, retention date), the attendance summary `excused` count in `lib/policy.ts`.

## Implementation Phases

### Phase 1 — Report a notice and see it in attendance

- **Depends on:** nothing open: Q-AN11 (table, column, migration) approved and Q-AN01…Q-AN04 resolved with their defaults (owner, 2026-12-10).
- **Outcome:** guardians, adult members and staff report notices; covered sessions show the child as excused with the category on the coach's list.
- **Why this order / value delivered:** the coach's list is the daily value; everything else builds on stored notices.
- **Deliverables:** entity and migration; `lib/absence-notices.ts` + unit tests; error codes; commands create, update, end, withdraw; routes (list, read, preview, create, update, end, withdraw); the apply subscriber; attendance list fields and summary; pages: form, ward and own notice list, session page link, attendance tag and note; `ACTIVITIES_CLUB_TABLES`; departure contributor; isolation inventory and seed; i18n en and pl.
- **Independent slices / estimated commits:** (a) entity, migration, lib, unit tests; (b) commands and routes; (c) subscriber; (d) attendance list changes; (e) member pages; (f) isolation inventory. About 6 commits.
- **Requirements closed:** REQ-AN01–REQ-AN06, REQ-AN08.
- **Tests:** TEST-AN01–TEST-AN05, TEST-AN07, TEST-AN10, TEST-AN11, TEST-AN13.
- **Validation:** `yarn generate`, `yarn db:generate` (reviewed, applied only after approval), `yarn verify`, `yarn test:integration:vereino --filter` each TEST id.
- **Exit gate:** J-AN01, J-AN02 and J-AN05 work end to end at 375 px in pl and en, light and dark; SZSP and CSV show covered absences as excused.

### Phase 2 — Coordinator list, notifications, reminders, retention and "All clubs"

- **Depends on:** phase 1 exit gate; Q-AN05, Q-AN06 and Q-AN07 resolved with their defaults (owner, 2026-12-10). Production enablement (not building) waits for the lawyer's answers on Q-AN05 and Q-AN06.
- **Outcome:** the coordinator sees open injuries per group; coaches are told about late notices; reporters are asked about the return; categories and notes are cleared after retention.
- **Why this order / value delivered:** notifications and the coordinator view add value only once notices exist; retention must exist before production enablement.
- **Deliverables:** group tab (built as the page `/club/absence-notices?groupId=` linked from the group page, #1421); notification types and the web push allow-list; notify subscriber; the daily club job (`SWEEP_SCHEDULES`/`CLUB_JOBS` raised in `ISSUE-629`); "All clubs" contributor change; Today card.
- **Independent slices / estimated commits:** (a) group tab; (b) notifications and push; (c) daily job; (d) "All clubs" and Today. About 4 commits.
- **Requirements closed:** REQ-AN07, REQ-AN09–REQ-AN12.
- **Tests:** TEST-AN06, TEST-AN08, TEST-AN09, TEST-AN12; rerun TEST-AN13 and `ISSUE-629`.
- **Validation:** as phase 1.
- **Exit gate:** J-AN03 and J-AN04 work end to end on the phone; the retention run clears a 31-day-old notice; isolation tests green.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-AN01 | J-AN01, form | `POST /absence-notices`, preview | 1 | TEST-AN01 | AC-AN01 |
| REQ-AN02 | J-AN01, own profile | create, policy outcome | 1 | TEST-AN02 | AC-AN02 |
| REQ-AN03 | form | `category`, `note` | 1 | TEST-AN01 | AC-AN01 |
| REQ-AN04 | — | apply, subscriber | 1 | TEST-AN01, TEST-AN03 | AC-AN03 |
| REQ-AN05 | J-AN04, notice page | update, end, withdraw | 1 | TEST-AN04 | AC-AN04 |
| REQ-AN06 | J-AN02, attendance list | attendance list fields, notice read | 1 | TEST-AN05, TEST-AN11 | AC-AN05 |
| REQ-AN07 | J-AN03, group tab | list `groupId&open` | 2 | TEST-AN06, TEST-AN11 | AC-AN06 |
| REQ-AN08 | SZSP view, CSV | unchanged mapping | 1 | TEST-AN07 | AC-AN07 |
| REQ-AN09 | — | notify subscriber, push | 2 | TEST-AN08 | AC-AN08 |
| REQ-AN10 | J-AN04 | daily job reminder | 2 | TEST-AN09 | AC-AN09 |
| REQ-AN11 | "All clubs" | contributor, isolation | 2 | TEST-AN10, TEST-AN12 | AC-AN10 |
| REQ-AN12 | — | daily job retention, departure, club tables | 1 (tables, departure), 2 (retention) | TEST-AN09, TEST-AN13 | AC-AN11 |

## Rollout, Migration, and Rollback

- One additive migration in phase 1 (new table, new nullable column, index), generated with `yarn db:generate`, reviewed; the owner approved it on 2026-12-10 (Q-AN11), and it is applied by the normal release flow, never to a dev or real database from an agent run. Rollback: the feature's routes are new; dropping the column and table loses only notices; declarations written by notices stay valid "no" declarations.
- No club switch: the form appears for every club once phase 1 ships (Q-AN08, resolved 2026-12-10: no switch in v1; add one if a club asks).
- Production enablement of phase 2 waits for the lawyer's answers on Q-AN05 and Q-AN06 (the batched lawyer list), like D-046, D-051 and D-054; the owner's defaults of 2026-12-10 are the build target until then.

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| Guardians write diagnoses in the note | health data beyond need | warning text, 200 characters, encryption, retention clearing, staff reads logged | a guardian may still write one; cleared after retention |
| A notice overwrites a later "yes" | child marked excused though coming | DD-AN07: only rows still written by the notice are changed; TEST-AN04 | none known |
| A long open notice covers months of sessions after the child returned without telling | child prefilled absent; coach marks present | expected-return reminder; coach's **Wrócił**; 180-day cap for ranges (open notices remind weekly) | coach corrects at check-off |
| Many sessions per notice (a child in three groups, daily sessions) | slow write | at most 180 days × few sessions; one transaction; index on roster reads | acceptable at pilot scale (D-034 target re-checked in TEST-AN03 timings) |
| A moved or new session missed by the subscriber | child shown as unanswered | idempotent subscriber; the daily job re-applies open notices for the next 14 days as a safety net (phase 2) | a gap of at most a day |
| Health data across clubs | privacy breach | notices are club rows; isolation probes TEST-AN10; "All clubs" exposes no category TEST-AN12 | none known |

## Acceptance Criteria

- [x] **AC-AN01** — A guardian reports an injury for a range on a 375 px phone in pl and en; the notice holds the category and the note; the preview count equals the sessions covered. — PR #1424 (#1420), `activities/TEST-AN01-guardian-reports-injury.spec.ts`
- [x] **AC-AN02** — An adult member reports for themself; a ward with an own account reports for themself under the club's declaration policy. — #1420, `activities/TEST-AN02-adult-and-ward-report-self.spec.ts`; #1438 (`activities/ISSUE-1438-teen-notice-one-notification-and-end-hint.spec.ts`)
- [x] **AC-AN03** — Every planned, not started session of the person's groups in the range carries a "no" declaration linked to the notice, including sessions created or moved into the range later. — #1420, `activities/TEST-AN01-guardian-reports-injury.spec.ts`, `activities/TEST-AN03-coverage-follows-sessions.spec.ts`; the daily job's re-apply #1421
- [x] **AC-AN04** — Ending or withdrawing restores only declarations the notice wrote and nobody changed since; a stale edit gets 409. — #1420, `activities/TEST-AN04-end-and-withdraw.spec.ts`
- [x] **AC-AN05** — The coach sees "excused · category" and the note on tap on the attendance list; other guardians see nothing. — #1420, `activities/TEST-AN05-coach-sees-excused.spec.ts`, `activities/TEST-AN11-notice-grants.spec.ts`; the session page names the absent with the category, #1469 (`activities/ISSUE-1469-coach-session-absent-names.spec.ts`)
- [x] **AC-AN06** — The section coordinator sees the group's open notices, injuries first, on the phone. — #1421, `activities/TEST-AN06-coordinator-sees-group-absences.spec.ts` (the page `/club/absence-notices?groupId=` instead of a group tab, J-AN03)
- [x] **AC-AN07** — The SZSP view and the PZPN CSV show a covered absence as excused; coach units and the grant statement are unchanged. — #1420, `activities/TEST-AN07-excused-in-reports.spec.ts`
- [x] **AC-AN08** — The coach of a session within 24 hours gets one notification; the push text has no surname and no category. — #1421, `activities/TEST-AN08-coach-told-of-late-notice.spec.ts`
- [x] **AC-AN09** — The reporter gets one reminder on the expected return date and can end the notice from it. — #1421, `activities/TEST-AN09-return-check-and-retention.spec.ts` (the reminder links to the notice, where "Back from today" ends it)
- [x] **AC-AN10** — Club B ids answer 404 on every new route; "All clubs" stops asking to declare covered sessions and shows nothing of another club's notices. — #1420, #1421, the routes in `_fixtures/isolation/inventory/activities.json` run by `foundation/ISSUE-628-cross-club-isolation.spec.ts` (TEST-AN10), `activities/TEST-AN12-all-clubs-and-notices.spec.ts`
- [x] **AC-AN11** — After the retention period the category and the note are empty; departure and club deletion delete notices. — #1421 (retention, `activities/TEST-AN09-return-check-and-retention.spec.ts`, `activities/ISSUE-1421-absence-notices-daily-set-up.spec.ts`), #1420 (`activities/TEST-AN13-notices-leave-with-the-person-and-the-club.spec.ts`)
- [x] Every listed surface uses the member page shell, `@vereino/ui` primitives, semantic tokens and complete loading, empty, error, conflict, keyboard, accessibility, responsive, light and dark states. — the browser checks of TEST-AN01, TEST-AN05, TEST-AN06 at 375 px; #1438 (localized hint on a disabled action)
- [x] Every affected API and UI path has self-contained integration coverage and `yarn verify` passes. — TEST-AN01…TEST-AN13 (TEST-AN10 through `ISSUE-628`), `ISSUE-1421`, `ISSUE-1438`, `ISSUE-1469`

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md` (club tables, club jobs and `ISSUE-629`, isolation inventory, 403 toast rule, `/club` spot widgets, encrypted `action_logs`, `Tag` brand variant), `SPEC-000-template.md`, D-006, D-022, D-026, D-029, D-034, D-038, D-050, D-053, D-054, D-059 |
| Data models, APIs, events, UI, and tests are internally consistent | pass | Requirement Traceability |
| Every workflow completes end to end without a catch-all integration phase | pass | phase 1 ends in J-AN01, J-AN02, J-AN05; phase 2 in J-AN03, J-AN04 |
| Platform-native reuse and extension points were chosen before custom code | pass | Reuse and Ownership Map |
| UI contracts identify references, canonical components, and theme/state coverage | pass | UI and Interaction Contracts |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | Implementation Phases |
| Blocking open questions resolved and Ask First items approved | pass | owner decision 2026-12-10 on PR #1373: Q-AN01…Q-AN10 defaults accepted, Q-AN11 approved; Q-AN05 and Q-AN06 stay on the batched lawyer list (production enablement of phase 2 only) |

Verdict: `Implemented — phases 1 and 2 on main (close-out #1644); production enablement of phase 2 waits for the lawyer's answers on Q-AN05 and Q-AN06`.

## Open Questions

Each question had a recommended default; the owner accepted every one on PR #1373 on 2026-12-10. ⚠ marks items that also go to the batched lawyer list.

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-AN01 | May a child with their own account (from 16, the club setting) report their own absence, and does a parent have to confirm it? | Władek Kuć | phase 1 | **Resolved 2026-12-10** (owner, PR #1373, recommended default accepted): yes, they may report; whether a parent confirms follows the club's existing attendance rule for that age group, and the parents are always told (DD-AN10) |
| Q-AN02 | How long may a notice with an end date be, and should "until further notice" ever end by itself? | Władek Kuć | phase 1 | **Resolved 2026-12-10** (owner, PR #1373, recommended default accepted): at most 180 days; "until further notice" never ends by itself, but the parent is asked "is the child back?" on the expected return date, and then once a week |
| Q-AN03 | Matches ask parents to confirm by a deadline. May an injury reported after that deadline still excuse the child, as long as the match has not started? | Władek Kuć | phase 1 | **Resolved 2026-12-10** (owner, PR #1373, recommended default accepted): yes, up to the start (DD-AN04); a normal "won't come" for one match keeps the deadline |
| Q-AN04 | May a parent report an absence for a training that has already happened (backdating)? | Władek Kuć | phase 1 | **Resolved 2026-12-10** (owner, PR #1373, recommended default accepted): no; only sessions that have not started. The coordinator's SZSP correction stays for mistakes (DD-AN03) |
| Q-AN05 | Who may read the note, and is "injury"/"illness" health data that needs the parent's consent? What text does the parent see? ⚠ | Władek Kuć; lawyer list | phase 2 | **Resolved 2026-12-10** (owner, PR #1373, recommended default accepted): the session's coach and the section coordinator (and the club administrator) read the note; each staff read of a note is logged; the legal basis and the parent's information text go to the lawyer list; production enablement waits for the answer. ⚠ Stays on the batched lawyer list (legal basis, information text); production enablement of phase 2 waits for the lawyer |
| Q-AN06 | How long are the category and the note kept after the child is back? ⚠ | Władek Kuć; lawyer list | phase 2 | **Resolved 2026-12-10** (owner, PR #1373, recommended default accepted): 30 days after the notice ends; the dates and the "excused" mark stay with the attendance. ⚠ Stays on the batched lawyer list (retention period); production enablement of phase 2 waits for the lawyer |
| Q-AN07 | Should the coach also get an e-mail, or only the in-app notice and push? Should the coordinator be told about every injury? | Władek Kuć | phase 2 | **Resolved 2026-12-10** (owner, PR #1373, recommended default accepted): in-app and push only, for sessions within 24 hours; no e-mail; the coordinator uses the group list without notifications |
| Q-AN08 | Should a club be able to switch the feature off, or hide the categories (show only "absence")? | Władek Kuć | no | **Resolved 2026-12-10** (owner, PR #1373, recommended default accepted): no switch in v1; add one if a club asks |
| Q-AN09 | A parent whose children are in two clubs: should one form report for both clubs at once? | Władek Kuć | no | **Resolved 2026-12-10** (owner, PR #1373, recommended default accepted): no; each club gets its own report from its own page (D-054 keeps clubs separate) |
| Q-AN10 | Should notices show up in a per-child attendance percentage (present, excused, absent) for the coordinator? | Władek Kuć | no | **Resolved 2026-12-10** (owner, PR #1373, recommended default accepted): not in this spec; Vereino has no such report yet, and it is its own decision |
| Q-AN11 | **Ask First:** approve one new table `activities_absence_notices`, one new column `activities_attendances.absence_notice_id` and the new value `notice` for `activities_attendances.source`, in one additive migration, plus the new routes, commands, events (`activities.absence_notice.*`), notification types and the daily club job. No new module, no new dependency; nothing existing breaks. | Władek Kuć | phases 1, 2 | **Resolved 2026-12-10** (owner, PR #1373): **Ask First approved** as written: one table `activities_absence_notices`, one column `activities_attendances.absence_notice_id`, the source value `notice`, in one additive migration, plus the routes, commands, events `activities.absence_notice.*`, notification types and the daily club job; no new module, no new dependency |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-09-vereino-absence-and-injury-notices/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row), so parallel PRs never conflict here; `cat .ai/specs/changelog/2026-12-09-vereino-absence-and-injury-notices/*.md` lists them in date order. Never add rows to this section; the first entry is `2026-12-09-initial-draft.md` holding `| 2026-12-09 | Initial draft |`.
