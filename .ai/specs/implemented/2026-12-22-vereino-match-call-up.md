# Vereino — The coach's match call-up (squad) (D-071, P18)

**Date**: 2026-12-22
**Status**: Implemented — decision record D-071 approved in direction by the owner on 2026-12-22 (decision on #1859); Ask First items Q-SQ01 to Q-SQ03 approved and Q-SQ04 to Q-SQ12 resolved with the recommended answers by the owner on 2026-12-22 (owner decision on PR #1886); phases 1 (#1927, PR #1933) and 2 (#1928, PR #1943) are built; the phase 2 exit gate's push on a real test device in both languages stays with the owner (close-out round 3, #2046). Spec issue #1878.

> Use `om-spec-writing` for every new application, multi-module feature, or other non-trivial business slice. Keep every section below; write `N/A — {reason}` when a section does not apply. Change the status to `Ready for implementation` only after every blocking open question is resolved and the traceability table covers every requirement.

## TLDR

A coach of KS Victoria cannot say who plays on Saturday. Vereino treats the whole group as called up for every match, and three features wait for "a separate spec" to narrow it: parent lifts (D-046, LF-D05), web push ("no call-up concept exists yet") and the guardian's list of other called-up children (R15, A09). This spec adds that concept and nothing more.

- **The coach picks the squad** for one match, sparring or tournament session, on the phone, in the coach block of `/club/occurrences/[id]`. The block that today lists players derived from declarations (`MatchSquad.tsx`, #682) becomes a checklist of the group's participants, each with their declaration and medical certificate chip, and a **"Send call-up"** button.
- **No squad means the whole group**, exactly as today. A sent squad narrows "who is called up" for that session everywhere.
- **Guardians and the player see "Called up" or "Not called up"** for their own child on the session page and in the calendar. Other guardians see called-up names only under the existing club setting R15 (`showCalledUpChildren = consented`), and the squad only removes names from that list.
- **Seams:** `activities` registers `lifts.calledUp` (the lifts circle of a match narrows to the squad), the calendar's `calledUpChildren` reads the squad, and in phase 2 a call-up notice `activities.called_up` is registered for the push category `attendance` through `registerPushAllowListEntry` from `activities/di.ts`. One small change lands in `lifts` itself: families who already hold a lift or a request on the session stay in its circle (DD-SQ10), otherwise narrowing would lock them out of a lift they agreed.
- **Owned by `activities`** (two tables next to the sessions and attendance they describe, no new module).
- **Ask First (approved 2026-12-22, PR #1886):** one migration with two tables (Q-SQ01), two routes and one command (Q-SQ02), two notification types with their push entries (Q-SQ03). Isolation probes ship with the routes.
- **Phases:** 1 — pick the squad, see it, lifts and the calendar narrow; 2 — the call-up notice (in-app and push, no e-mail; Q-SQ03); 3a — "Copy the last call-up" and the squad count in the chat share text (Q-SQ13, approved 2026-12-27 on #2057; no migration); 3 — later, not specified (reserves, guest players, flagged lifts, a merge window).

## Problem Statement

- **Today.** For a match the coach writes the squad into the WhatsApp group. Vereino knows only the group's roster and each child's declaration. `MatchSquad.tsx` shows "the players expected to play" as every participant whose declaration is not "no", so a child who answered "yes" but will not be taken appears in the squad, and the coach cannot change it.
- **Consequences in shipped features:**
  - Lifts: the circle of a match is the consenting guardians of the whole group (D-046 point 5). Families whose child is not called up see requests and offers they do not need, and children not called up appear among "present children without a lift" in the coach's transport view.
  - Calendar: with `showCalledUpChildren = consented` a guardian sees every consenting child of the group as "called up", which is false for a squad of 14 out of 22.
  - Push: there is no call-up notice. The guardian learns the squad from the chat.
- **Evidence.** A09 (two guardians arrange lifts and one wants to see who is called up); D-046 and the lifts spec deferring call-ups; gap analysis round 2, P18 (`.ai/analysis/2026-12-22-gap-analysis-round-2.md`). At the former pilot candidate the coordinator calls up the whole group, which the default "no squad = whole group" keeps working.
- **Why now.** KS Victoria's football teams start their spring round (fixture import E58 brings the matches in); match days are the weekly peak.

## Overview and Success Measures

- **Primary outcome:** at a club with squads in use, at least half of the match sessions of its football teams have a sent squad within the first month after phase 1 ships.
- **Leading indicators:** number of squads sent per week; share of squads sent at least 24 h before kick-off; lifts circles of matches smaller than the group's.
- **Baseline:** 0 — the concept does not exist.
- **Market / product reference:** TeamSnap and Spond (availability then a coach-picked lineup; "selected / not selected" visible to the family), SportEasy and Heja (call-up with a push notice; the squad visible to the team), ProTrainUp (powołania for a match). Adopted: a coach picks from the group, the family sees its own child's status, one notice per child. Rejected for now: positions and line-ups, reserve lists, the whole squad visible to every family regardless of consent (A09 and R15 keep it consent-based), call-ups across groups (phase 3 at earliest).

## Goals

- **REQ-SQ01** — The session's coaches, the section coordinator and the club administrator pick the squad of a match, sparring or tournament session from its group's participants and send it; they can change it until the session starts.
- **REQ-SQ02** — A guardian and the player with an account see "Called up" or "Not called up" for their own child on the session page and the calendar entry once a squad is sent; nothing changes while none is.
- **REQ-SQ03** — The other called-up children a guardian sees (R15) are the squad's members among the consenting families, never a child left out.
- **REQ-SQ04** — The lifts circle, the transport view and "without transport" counts of a session with a squad use the squad instead of the group (`lifts.calledUp`), and a family that already holds a lift or a request on the session keeps reaching it.
- **REQ-SQ05** — Guardians of a called-up child, and the player with an account, get one call-up notice when the squad is sent or the child is added; when a child is removed after sending the same people get one "no longer called up" notice. In-app, and push in the `attendance` category; no e-mail (activities notices are in-app only today; Q-SQ03).
- **REQ-SQ06** — Squads are club data: club-scoped, exported and deleted with the club, included in a person's data export, and never readable from another club.
- **REQ-SQ07** (phase 3a) — The picker offers "Copy the last call-up": it replaces the ticks with the group's last sent squad before this session, leaves out every player who is not a candidate of this session (left the group, not a participant on its date) and tells the coach how many it left out. It sends nothing; the coach sends as before.
- **REQ-SQ08** (phase 3a) — The group-chat share text of a session with a sent squad gives the squad's size (its members still in the group on the date), never names; a cancelled session's text, a session without a squad and the public session page stay as they are.

## Non-goals

- Positions, line-ups, captains, shirt numbers, minutes played.
- A reserve list or a ranked squad (Q-SQ07, phase 3 at earliest).
- Calling up a player from another group or section (guest players); the candidates are the session group's participants on the session's date.
- Squads for trainings, camps, competitions and "other" sessions (Q-SQ05).
- Changing the declaration rules: a called-up child still declares per the club's declaration kind; a child not called up is not blocked from declaring (Q-SQ06).
- Cancelling or flagging lifts of a child later left out: they stay as they are and stay reachable (DD-SQ10, Q-SQ08).
- Names of the squad in the group-chat share text, or anything of the squad on the public session page (the share text gives only the count, REQ-SQ08).
- Copying a squad across groups, or from a session other than the group's last one with a sent squad.

## Proposed Solution

1. **Data.** `activities` gets `activities_squads` (one row per session with a sent squad: who sent it, when, version) and `activities_squad_members` (one row per called-up participant). Absence of a row means "no squad", which every reader treats as the whole group.
2. **Command.** `activities.squads.set` replaces the member set of one session's squad in one transaction, with optimistic locking on the squad row (a concurrent first send that hits the unique `occurrence_id` index answers 409 `squad_conflict`, never a database error). It validates the session type, status and start, and that each person is a participant of the session's group on its date. It emits `activities.squad.sent` with the session id and the added and removed person ids (ids only).
3. **Routes.** `GET /api/activities/occurrences/{id}/squad` (staff: the squad, its version and who sent it) and `PUT /api/activities/occurrences/{id}/squad` (staff: send or change). The candidates and their declarations come from the existing attendance list (`GET /api/activities/occurrences/{id}/attendance`), which the coach block already reads; the picker lists only its rows with `onRoster: true` (the list also holds people with an attendance row who are no longer on the roster).
4. **UI.** The coach block's `MatchSquad` becomes the picker (checkboxes, "Select all who said yes", a counter, "Send call-up"/"Update call-up"). It depends only on the attendance list and the squad read; the medical chips and warning stay, but are optional: today the block renders nothing without `people.medical.view` or while statuses load, and the picker must not inherit that gate. The guardian's and player's session page and calendar show a status chip per own child.
5. **Readers.** A DI service `activities.squads` (`calledUpOf(scope, occurrenceId)`, `statusOf(scope, occurrenceIds, personIds)`) is used by the calendar and registered under `lifts.calledUp`. Squad-less sessions answer the roster unchanged, so trainings are unaffected.
6. **Notice (phase 2).** A subscriber to `activities.squad.sent` sends `activities.called_up` and `activities.call_up_withdrawn` (`channels: ['in_app']`, as every activities notice) through the existing notification dispatch; `activities/di.ts` registers both for the push category `attendance` with `registerPushAllowListEntry` (`web_push/services/allow-list.ts`, #1700), so `web_push` code does not change.
7. **Lifts (phase 1).** `lifts/services/session.ts` keeps in the circle the participants (and their consenting guardians) who already hold an offer seat, a request or an agreed lift on the session, after `sessionParticipants` narrowed it (DD-SQ10).

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| DD-SQ01 Owned by `activities`, two tables | a squad is a fact of one session and is read beside its attendance; the attendance list, the coach block and the calendar are all in `activities`; no new module (Ask First) | a new module `squads` | a module for two tables and one command, coupled to sessions by every read; the seam `lifts.calledUp` already decouples the one outside consumer |
| DD-SQ02 Separate tables, not a column on `activities_attendances` | an attendance row exists only once someone declares or is marked; a squad must exist before that; erasure, export and optimistic lock per squad are simpler | `called_up boolean` on attendance rows | would force creating attendance rows for the whole roster and mix the coach's choice with the family's answer |
| DD-SQ03 Member rows, not a `uuid[]` column | indexed lookup "is this child called up" for the calendar and lifts; departure erasure deletes rows | `person_ids uuid[]` on the squad row | array edits for erasure, no index by person |
| DD-SQ04 No squad = whole group | keeps every club that calls up the whole group working with no action; trainings untouched; the seams' current behaviour is the default | require a squad for every match | a club that never uses squads would see "Not called up" everywhere |
| DD-SQ05 Send = save; no draft state | phone-first, one action; changes after sending are one more "Update call-up" | a draft visible only to staff, then publish | a second state, a second button and "draft vs sent" confusion for a few minutes of value; Q-SQ04 |
| DD-SQ06 Replace the whole set per command, with a version | one PUT carries the full list; concurrent edits by a coach and an assistant are caught by the version (409) | add/remove per child | many small writes, more notices to deduplicate |
| DD-SQ07 Reuse `activities.coach` and the check-off grants of the session (`COACH_KINDS`: `coach` on the group or session, `coordinator`, `club_admin`) | the same people who mark attendance pick the squad; an assistant picks only with a `coach` grant, as for check-off | a new feature `activities.squads.manage` | a new feature needs role ACL syncs for every club and adds nothing today; Q-SQ09 |
| DD-SQ08 Notices from a post-commit subscriber on `activities.squad.sent` | effects stay post-commit; the payload's added/removed ids make each notice idempotent per (session, person, kind) | send inside the command | side effects in the transaction; a retry would double-send |
| DD-SQ09 The command is not undoable | notices already sent cannot be taken back; the coach corrects with another send | undoable command | an undo would silently revert what families were told |
| DD-SQ10 Lifts keep the parties of existing lift records in the circle | `lifts.callerOn` answers 404 to anyone outside the circle, so narrowing alone would lock a family out of a lift it agreed (cancel, phones, details); lifts reads only its own tables for it | let the adapter in `activities` widen the squad | `activities` would need to read lifts records; a cross-module read in the wrong direction |
| DD-SQ11 No erasure on departure | `people.departure.activities` hands sessions over and is undoable until the last day; deleting squad rows there breaks the undo; the read-time intersection with the roster already hides a departed child | delete member rows on departure | breaks the departure undo; a full erasure goes through the person's deletion, which `activities` already handles for attendance |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Squad session | a session whose activity type is `match`, `sparring` or `tournament` (`SQUAD_ACTIVITY_TYPES`), status `planned` | `activities_occurrences` + `activities_activities.type` | other types: 422 `squad_not_allowed` |
| Squad | the set of participants a coach sent for one squad session; at most one per session (unique `occurrence_id`) | `activities_squads` | — |
| Called up | for a session with a squad: a member of the squad who is still a participant of the session's group on its date; for a session without a squad: every participant of the group on its date | `activities.squads` service | a member who left the group is treated as not called up at read; never shown to anyone |
| Not called up | a participant of the group on the session's date who is not in the sent squad | same | shown only to the child's guardians, the child (self) and staff |
| Candidates | participants (`role = participant`) of the session's group on its date (`groups.directory.rosterOn`) | `groups` | a person outside it: 422 `squad_person_not_candidate` naming the field `personIds` |
| Change window | a squad can be sent or changed while the session is `planned` and `now < startAt` | `activities_occurrences` | 409 `squad_closed` |
| Empty squad | not allowed: at least one person | command validation | 422 `squad_empty`; "whole group again" is Q-SQ10 (ticking everyone is not the same: a child who joins the group later is not called up) |
| Size | at most 60 members (larger than any roster in the pilot data) | command validation | 422 `squad_too_large` |
| Version | `activities_squads.updated_at`; a PUT for an existing squad sends it | command | 409 `squad_conflict` with the current squad |
| Moved session | a squad stays with its session when the session moves; the move notice already goes out | — | — |
| Cancelled session | the squad stays readable to staff; no call-up notice; families see the cancellation only | — | — |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Session coach (an assistant only with a `coach` grant) | read and send the squad | `coach` record grant on the session's group or on the session (the check-off scope) | `activities.coach` |
| Section coordinator, club administrator | read and send the squad | `coordinator` / `club_admin` grant on the session's section / club | `activities.coach` (as the attendance list) |
| Guardian | read the own children's status; read other called-up children under R15 | active guardianship on the session's date; R15 consent | `activities.attendance.declare` (member calendar) |
| Player with an account | read the own status | `self` grant | `activities.attendance.declare` |
| A coach of another group, a coordinator of another section | nothing | `assertInScope` | 403 `scope_denied`, as the attendance list; the client wraps the read in `nullWhenForbidden` (AGENTS.md) |
| Another club | nothing | — | 404 for a session id of another club (D-034) |

`tenantId` and `organizationId` come from the authenticated session's scope only; the command loads the session by id within that scope and fails closed (404). No system-scope read is added.

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Squad storage, command, routes | app-own | `activities` | — | DD-SQ01 |
| Lifts parties kept in the circle | app-own (small change) | `lifts` | its own tables | DD-SQ10 |
| Candidates (roster on a date) | reuse | `groups` | `groups.directory.rosterOn` (DI) | already used by the calendar and lifts |
| Declarations shown in the picker | reuse | `activities` attendance list | existing route and react-query cache | one read for the coach block |
| Medical chips and warning | reuse | `people` medical status | `useMedicalStatuses`, `MedicalStatusTag` | kept from #682 |
| Lifts circle narrowing | extend through seam | `lifts` | optional DI token `lifts.calledUp` (LF-D05) | no `lifts` code changes |
| Guardian's other called-up children | extend | `activities` calendar | `calledUpChildren` reads `activities.squads` | R15 stays the gate |
| Call-up notice | reuse | `notifications` dispatch (`activities/notifications.ts`) | new type `activities.called_up` / `activities.call_up_withdrawn` | phase 2 |
| Push | extend allow-list | `web_push` | `registerPushAllowListEntry` from `activities/di.ts`, category `attendance` | the push spec reserved the category for call-ups; no `web_push` code change |
| Club export/delete | extend | `activities/lib/club-tables.ts` | `registerClubDataContributor` | REQ-SQ06 |
| Person data export | extend | `activities` export contributor | `people.dataExport.activities` | REQ-SQ06: the person's call-ups (session, date, sent at) |
| Departure | read-time only | `activities` | roster intersection | DD-SQ11: no deletion in the undoable hand-over; `hasHistory` counts squad rows |

## Architecture and Data Flow

```text
coach (phone) /club/occurrences/[id] ─ PUT /api/activities/occurrences/{id}/squad
   └─ command activities.squads.set ─ activities_squads + activities_squad_members (one tx, version check)
        └─ post-commit event activities.squad.sent {occurrenceId, added[], removed[]}
             └─ (phase 2) subscriber → notifications activities.called_up / call_up_withdrawn → web_push (attendance)

guardian calendar / session page ─ activities.calendar ─ activities.squads.statusOf ─ persons[].calledUp
                                                    └─ calledUpChildren (R15) ─ activities.squads.calledUpOf
lifts circle / transport view ─ lifts.sessionParticipants ─ lifts.calledUp (= activities.squads adapter)
```

- **Module boundaries:** everything new lives in `activities`; `web_push` is reached only through its registration seam; `lifts` gets the DD-SQ10 change in its own service.
- **Extension points:** `lifts.calledUp` (registered in `activities/di.ts`, only when `lifts` is enabled does it matter; `activities` imports only the type); the notification type and the push category entry.
- **Alternatives considered:** deriving the squad from declarations (today's `MatchSquad`) — rejected by the problem itself.
- **Compatibility:** the calendar responses gain one optional field `persons[].calledUp` (`true | false | null`, null = no squad or not a squad session) — additive; the calendar subscription feed (`feed` path) leaves it out, as it leaves out declarations (DD-CF05). `calledUpChildren` keeps its shape and meaning ("the called-up children"), now correct. No route, event or ID is renamed.

## User Journeys

### Journey J-SQ05 — The coach copies last week's squad (phase 3a)

1. On next Saturday's match the picker offers "Copy the last call-up (Sat, 10 Jan)", the group's last match before it with a sent squad.
2. Tomasz taps it: the 15 of last week are ticked, one who left the group is not, and the block says "Copied 14 from the call-up of Sat, 10 Jan. Nothing is sent until you send it." and "Left out 1: no longer in this group on this date."
3. He changes two ticks and taps "Send call-up"; from here J-SQ01 applies. The share text he posts in the chat says "called up: 14".

### Journey J-SQ01 — The coach sends the squad

1. Coach Tomasz opens Saturday's match "Orlik U11 vs. Iskra" from Today; the coach block shows "Squad · not sent yet" with the group's 22 participants, each with their declaration and medical chip.
2. He taps "Select all who said yes" (16), unticks two, ticks one who has not answered; the counter shows 15.
3. He taps "Send call-up". The block shows "Squad sent · 15 · Thu 18:40" and the button turns into "Update call-up".
4. Failures: an assistant changed it meanwhile → 409, the block reloads the current squad and says so; a child left the group meanwhile → 422 naming the child, the list refreshes; the match has started → 409 `squad_closed`, the picker turns read-only.

### Journey J-SQ02 — The guardian sees the status

1. Guardian Anna opens the session from her calendar: "Kuba — Called up" (or "Not called up").
2. With R15 on, the "Called up" list shows the other called-up children of consenting families, without the children left out.
3. Before a squad is sent nothing changes from today.

### Journey J-SQ03 — Lifts narrow

1. With lifts on, the circle of the match is the consenting guardians of the 15, plus the staff, plus any family that already holds a lift or a request on the session (DD-SQ10).
2. The coach's transport view lists "present children without a lift" among the squad only.

### Journey J-SQ04 — The call-up notice (phase 2)

1. After "Send call-up", Anna gets "Called up · Kuba · Sat 10:00" in the app and as a push (category "Attendance").
2. If the coach later removes Kuba, she (and Kuba, if he has an account) gets "No longer called up · Kuba · Sat 10:00"; children unchanged by an update get nothing. A child added and removed again within the same send gets nothing.

## UI and Interaction Contracts

Reference: `.ai/guides/backend-ui.md` (frontend/member pages part) and the existing coach block `activities/components/club/CoachSessionBlock.tsx` with `MatchSquad.tsx` and the attendance page `frontend/club/occurrences/[id]/attendance/page.tsx` (checklist rows on the phone). Member pages use Tailwind and `@vereino/ui`; no `DataTable`/`CrudForm` (member surfaces, not admin CRUD).

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| `/club/occurrences/[id]` coach block "Squad" | pick and send the squad | `GET …/attendance`, `GET/PUT …/squad`, medical statuses | `MatchSquad.tsx`, attendance page checklist | `Checkbox`, `Button`, `Alert`, `MedicalStatusTag`, `ErrorSummary` | loading, empty roster, error, conflict (409), closed (read-only), success | REQ-SQ01 |
| `/club/occurrences/[id]` coach block "Squad" (phase 3a) | "Copy the last call-up" | `lastSquad` of `GET …/squad` | the "Select all who said yes" button | `Button`, a `role="status"` note | none to copy (hidden), copied, copied with players left out, closed (hidden) | REQ-SQ07 |
| `/club/occurrences/[id]` member part | own child's status; other called-up children (R15) | `GET /api/activities/calendar/{id}` | `ClubSessionPage.tsx` called-up list | `StatusBadge` (status variant, not `brand`) | no squad (hidden), called up, not called up | REQ-SQ02, REQ-SQ03 |
| `/club/calendar` entries | a small "Called up"/"Not called up" chip per own child on squad sessions | calendar list | calendar entry person rows | `StatusBadge` | as above | REQ-SQ02 |

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Coach | unchanged (Today → session) | none new | Today → session → tick → "Send call-up" (3 taps + ticks) |
| Guardian | unchanged | none new | Today/calendar → session (status visible) |

| Surface / widget | Empty state guidance and action | Responsive behavior | Keyboard / focus behavior |
|---|---|---|---|
| Squad picker | "No players in this group on this date" with a link to the group | one column at 375 px; sticky footer with counter and button | each row a labelled checkbox; button reachable after the list; after send focus moves to the status line, announced by `aria-live="polite"` |
| Status chip | hidden when no squad | wraps under the name | text, not colour only |

### `/club/occurrences/[id]` — coach block "Squad"

```text
┌ Squad ─────────────────────────── sent Thu 18:40 · 15 ┐
│ ⚠ 2 players without a valid medical certificate: …    │
│ [Select all who said yes]                              │
│ ☑ Adam Nowak        yes      ● valid                   │
│ ☐ Bartek Lis        no       ● valid                   │
│ ☑ Kuba Kowalski     —        ● expires 03.01           │
│ …                                                      │
├────────────────────────────────────────────────────────┤
│ 15 selected                    [Update call-up]        │
└────────────────────────────────────────────────────────┘
```

- **Behavior:** the list is the attendance list's rows with `onRoster: true` sorted by last name; declarations shown as text; "Select all who said yes" ticks every `yes` and leaves others as they are; the button is disabled with nothing ticked or no change since the last send; after the session starts the block is read-only. A 409 reloads and shows an `Alert` "The squad was changed by {name} at {time}"; a 422 lists the problem in `ErrorSummary`.
- **Responsive and accessibility:** 375 px first; labels on checkboxes include the name; counter in `aria-live`; axe clean.
- **Localization:** keys under `activities.club.squad.*` in `en.json` and `pl.json` (pl: "Powołanie", "Powołany", "Niepowołany", "Wyślij powołanie"); section vocabulary via `useVocabularyT`.
- **Design-system and theming:** semantic tokens; status variants for chips; checked in light and dark mode.

## Data Models

### `activities_squads` (`Squad`, `ScopedEntityBase`)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `id` | UUID | primary key | no | `randomUUID()` in `em.create` |
| `tenant_id` / `organization_id` | UUID | `(tenant_id, organization_id)` | no | trusted context |
| `occurrence_id` | UUID | unique where `deleted_at is null` | no | the session; id only, no ORM relation beyond the module |
| `sent_by_user_id` | UUID | — | no | last sender (a user id: a club administrator may have no person record); the name is resolved at read |
| `sent_at` | timestamptz | — | no | last send |
| `created_at`, `updated_at`, `deleted_at` | timestamptz | — | no | `updated_at` is the optimistic-lock version |

### `activities_squad_members` (`SquadMember`)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `id` | UUID | primary key | no | — |
| `tenant_id` / `organization_id` | UUID | `(organization_id, person_id)` | no | — |
| `squad_id` | UUID | unique `(squad_id, person_id)` | no | rows replaced per send |
| `occurrence_id` | UUID | `(organization_id, occurrence_id)` | no | denormalised for the calendar read |
| `person_id` | UUID | see above | no (an id; names stay in `people`) | kept on departure (DD-SQ11); deleted with the person and with the club |
| `created_at` | timestamptz | — | no | — |

- Both tables join `ACTIVITIES_CLUB_TABLES` (`activities/lib/club-tables.ts`) in the same PR.
- Retention: as the session's attendance (kept with the session's history); deleted with the club and with the person's deletion, as attendance rows are.
- No encryption: ids and timestamps only; no free text (no "note to the squad" — Q-SQ11).
- Migration: generated with `yarn db:generate`, reviewed, Ask First (Q-SQ01); additive, no backfill.

## API, Command, and Error Contracts

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| `GET` | `/api/activities/occurrences/{id}/squad` | auth + `activities.coach` (as `…/attendance`), session in record scope | — | `{ squad: null \| { personIds, sentAt, sentBy: { name }, updatedAt }, allowed: boolean, closed: boolean, lastSquad: null \| { occurrenceId, startAt, personIds, leftOut } }` (`lastSquad`, phase 3a, additive: the group's latest session starting before this one with a live sent squad, any status; its members who are candidates of this session and the number who are not; null for a session that takes no squad, is closed or has none to copy; the PUT answers the same shape) | 404 unknown/other club; 403 `scope_denied` out of scope in the club | REQ-SQ01 |
| `PUT` | `/api/activities/occurrences/{id}/squad` | same | `{ personIds: uuid[1..60], updatedAt: string \| null }` | 200 + the GET shape; event `activities.squad.sent` | 404; 403 `scope_denied`; 409 `squad_conflict` (with current; also a concurrent first send), 409 `squad_closed`; 422 `squad_not_allowed`, `squad_empty`, `squad_too_large`, `squad_person_not_candidate` (`field: personIds`, `personIds` listed) | REQ-SQ01 |
| command | `activities.squads.set` | via the route | as PUT + scope | squad row + members | not undoable (DD-SQ09); `buildLog` with ids only | REQ-SQ01 |
| `GET` (changed) | `/api/activities/calendar`, `/api/activities/calendar/{id}` | unchanged | unchanged | `persons[].calledUp?: boolean \| null` added; `calledUpChildren` from the squad | unchanged | REQ-SQ02, REQ-SQ03 |

Custom guarded routes (not `makeCrudRoute`: one squad per session, set semantics), per-method `metadata` and `openApi`; error codes in `activities/lib/error-codes.ts`. Both routes get cross-club probes in `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/activities.json` and their records in `seed-activities.ts`: a club B session id answers 404, and the PUT gets a `foreign-ref` probe (a club B `personId` on a club A session answers 422 `squad_person_not_candidate` with no data), as the attendance PUT has.

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| `activities.squad.sent` `{ occurrenceId, squadId, added[], removed[], sentAt }` | `activities.squads.set` (post-commit) | phase 2 subscriber `activities/subscribers/squad-notices.ts` | `activities.called_up` to the active guardians of `added` and the child with an account; `activities.call_up_withdrawn` to the same people for `removed` | dedupe key `(occurrenceId, personId, kind, sentAt)`; no notice for a session already started or cancelled; the event carries ids only |
| `activities.called_up`, `activities.call_up_withdrawn` | notifications (`in_app`) | `web_push` | push in category `attendance` through entries registered by `activities` (`registerPushAllowListEntry`), params `firstName`, `date`, `time` (as `absence_notice_reported`) | push spec rules: allow-list, no free text, preferences |
| `lifts.calledUp.participants` | `lifts` (read) | `activities.squads` adapter | narrowed participant ids | read-only; squad-less session returns the input |

No job. The first send notifies every member; later sends notify only `added` and `removed`.

## Security, Privacy, and Compliance

- **Authorization:** feature gates plus the session's record scope, the same rule as the attendance list; no role-name checks.
- **Tenant isolation:** every read and write by id within the caller's scope; probes in the isolation inventory; 404 for another club's ids.
- **Sensitive data:** "not called up" is a fact about a child visible only to the child's guardians, the child and staff. Other guardians see names only under R15 (club setting plus guardian consent `share_presence_with_guardians_at`), and only of called-up children. No free text; ids only in events and the audit log. ⚠ lawyer (light, batched list, L-SQ01): confirm that showing called-up names under R15 needs no new consent and that "not called up" shown to the own family only is fine.
- **Abuse and failure modes:** enumeration — candidates are checked against the roster; replay — version check; concurrency — 409; no notice spam — dedupe and "changed only".

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-SQ01 | integration (UI + API) | club, team group of 6 with declarations, one former member with an attendance row, coach without `people.medical.view`, match session | coach ticks 4 and sends; a second coach sends with a stale version; two first sends at once | picker shown without the medical read and without the former member; squad persisted; status line; stale send and the racing first send → 409; after `startAt` → read-only and 409 `squad_closed`; 422 for a non-candidate and for a training session; coach of another group → 403, no toast | REQ-SQ01 |
| TEST-SQ02 | integration (UI) | as above + 2 guardians, R15 `consented`, consents | guardian of a called-up and of a left-out child open the session and calendar | own chip correct; left-out child absent from the other guardian's list; no chip before sending | REQ-SQ02, REQ-SQ03 |
| TEST-SQ03 | integration (API) | lifts on, consenting guardians of called-up and left-out children; one left-out child with an agreed lift made before the squad | read the lifts circle / transport view of the match and of a training; the left-out child's guardian opens and cancels the agreed lift | match circle = squad families + staff + the family with the agreed lift; that guardian reaches and cancels the lift (no 404); training unchanged | REQ-SQ04 |
| TEST-SQ04 | security | two clubs (`ISSUE-628` inventory) | GET/PUT club B session from club A; PUT with a club B `personId`; guardian/no-feature user PUT | 404; 422 with no data; 403 per feature, no data | REQ-SQ06 |
| TEST-SQ05 | integration | club with a squad | `club_core export-club`/`delete-club`; the person data export of a called-up child | tables exported/deleted; the export lists the call-up | REQ-SQ06 |
| TEST-SQ07 | integration (UI + API, phase 3a) | team group of 3, four Saturday matches, squads on the 1st, 2nd and 4th; a training | read the 3rd's squad; a player of the 2nd's squad leaves; the coach copies on a phone, then sends | the 1st has nothing to copy; the 3rd offers the 2nd's squad (not the later 4th's); after the leave the copy ticks the rest and says one was left out; nothing is stored until the coach sends; a training offers nothing | REQ-SQ07 |
| TEST-SQ08 | integration (API, phase 3a) | a match and a training of the group | share text before and after sending a squad of 2, after one member leaves, of the training and of the cancelled match | the plain text without a squad; "called up: 2", then 1; no child's name in any text; the training and the cancelled match carry no count | REQ-SQ08 |
| TEST-SQ06 | integration (phase 2) | as TEST-SQ01 + push subscription in the test mode | send, then update adding one and removing one | one call-up per member on first send; on update one for the added and one withdrawal; push category `attendance`; nothing for unchanged children | REQ-SQ05 |

The older test `packages/app/.ai/qa/tests/activities/TEST-O04-match-squad-medical.spec.ts` asserts `club-session-squad` and the "declaration not no" rule; phase 1 updates and runs it (AGENTS.md testid rule).

Pure logic in `activities/lib/squads.ts` (candidate check, change window, added/removed diff, status resolution) ships with 100 % unit coverage.

## Implementation Phases

### Phase 1 — Pick the squad; families, lifts and the calendar see it

- **Depends on:** E53 and E54 shipped (owner order); Q-SQ01, Q-SQ02 approved and Q-SQ04 to Q-SQ12 resolved (owner, 2026-12-22, PR #1886).
- **Outcome:** a coach sends a squad on the phone; guardians see their child's status; lifts and the R15 list narrow.
- **Why this order / value delivered:** everything downstream reads the squad; lifts and the calendar benefit with no change to their logic.
- **Deliverables:** entities + migration; `lib/squads.ts`; `activities.squads.set`; two routes with OpenAPI; `activities.squads` service and `lifts.calledUp` registration in `di.ts`; the DD-SQ10 change in `lifts/services/session.ts`; calendar `persons[].calledUp` and squad-based `calledUpChildren`; the picker in `MatchSquad.tsx` and the updated TEST-O04; status chips; i18n en/pl; club tables; the person data export and `hasHistory`; isolation inventory and seed; `yarn generate`.
- **Independent slices / estimated commits:** (a) data + command + routes + probes; (b) service + calendar + lifts seam; (c) UI. ~6 commits.
- **Requirements closed:** REQ-SQ01, REQ-SQ02, REQ-SQ03, REQ-SQ04, REQ-SQ06
- **Tests:** TEST-SQ01 … TEST-SQ05
- **Validation:** `yarn generate`, `yarn verify`, `yarn test:integration:vereino --filter TEST-SQ01` (then each id), `ISSUE-628-cross-club-isolation`
- **Exit gate:** tests green; picker and chips checked at 375 px, en/pl, light/dark; a training session unchanged.

### Phase 2 — The call-up notice

- **Depends on:** phase 1 exit gate; Q-SQ03 approved (owner, 2026-12-22, PR #1886).
- **Outcome:** families learn about the call-up from Vereino.
- **Why this order / value delivered:** the notice is only useful once the squad exists; it lets the coach stop posting the squad in the chat.
- **Deliverables:** notification types in `activities/notifications.ts`, subscriber, push allow-list entries registered from `activities/di.ts`, i18n.
- **Independent slices / estimated commits:** ~2 commits.
- **Requirements closed:** REQ-SQ05
- **Tests:** TEST-SQ06
- **Validation:** `yarn verify`, `yarn test:integration:vereino --filter TEST-SQ06`
- **Exit gate:** TEST-SQ06 green; a push received on a test device in both languages.

### Phase 3a — Copy the last call-up; the squad count in the share text

- **Depends on:** phases 1 and 2; Q-SQ13 approved (owner, 2026-12-27, #2057).
- **Outcome:** a coach who plays the same squad every week ticks it in one tap; the chat post says how many are called up.
- **Why this order / value delivered:** the spring round is the first real use, and re-picking the squad every week is the coach's repetitive step.
- **Deliverables:** `lastSquad` on the squad read (`lastSquadSessionOfGroup` in `data/queries.ts`, `copyableSquad` in `lib/squads.ts`); the copy button and note in `MatchSquad.tsx`; the squad size in `activities.shareText` (`shareTextKey` variants `…Squad`); i18n en/pl. No migration, no new route, event or notice.
- **Independent slices / estimated commits:** 1 commit.
- **Requirements closed:** REQ-SQ07, REQ-SQ08
- **Tests:** TEST-SQ07, TEST-SQ08
- **Validation:** `yarn verify`, `yarn test:integration:vereino --filter TEST-SQ07`, `--filter TEST-SQ08`, `--filter TEST-SQ01`, `--filter TEST-M08`
- **Exit gate:** tests green; the copy checked at 375 px in both languages.

### Phase 3 — Later (not specified here)

Reserves, guest players from another group, flagging lifts of children left out, a merge window for rapid successive sends. Each needs a spec revision and an owner decision; no requirement above waits for it.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-SQ01 | J-SQ01, coach block | squad tables, `GET/PUT …/squad`, `activities.squads.set` | 1 | TEST-SQ01 | AC-SQ01 |
| REQ-SQ02 | J-SQ02, session page, calendar | `persons[].calledUp` | 1 | TEST-SQ02 | AC-SQ02 |
| REQ-SQ03 | J-SQ02 | `calledUpChildren` | 1 | TEST-SQ02 | AC-SQ03 |
| REQ-SQ04 | J-SQ03 | `lifts.calledUp`, DD-SQ10 | 1 | TEST-SQ03 | AC-SQ04 |
| REQ-SQ05 | J-SQ04 | `activities.squad.sent`, notification types, push entries | 2 | TEST-SQ06 | AC-SQ05 |
| REQ-SQ06 | — | club tables, person data export, isolation inventory | 1 | TEST-SQ04, TEST-SQ05 | AC-SQ06 |
| REQ-SQ07 | J-SQ05, coach block | `lastSquad` on `GET/PUT …/squad` | 3a | TEST-SQ07 | AC-SQ07 |
| REQ-SQ08 | J-SQ05, share text | `activities.shareText` | 3a | TEST-SQ08 | AC-SQ08 |

## Rollout, Migration, and Rollback

- One additive migration (two tables), applied by the deploy after the owner's yes; no backfill, no feature flag: until a coach sends a squad nothing changes for anyone (DD-SQ04).
- Rollback: revert the code; the tables stay unused (no reader); a later down-migration drops them. Lifts fall back to the whole group automatically because the seam is no longer registered; the DD-SQ10 change is harmless without it.

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| A family reads "Not called up" as a judgement | upset guardians | shown only to the own family; neutral wording; a club that does not want it simply never sends squads | accepted |
| Coach forgets to update after a late change | wrong lifts circle | change allowed until kick-off; status line shows the time of the last send | low |
| Lifts already agreed for a child later left out | a seat taken by a child not playing; without DD-SQ10 the family would get 404 on its own lift | DD-SQ10 keeps the family in the circle; the guardian sees "Not called up" and can cancel the lift; TEST-SQ03 | low |
| An in-club 403 on the squad read raises the platform toast | a red "Access denied" for a coach of another group | `nullWhenForbidden` around the read | none |
| Concurrent sends by coach and assistant | lost update | version check, 409 with reload | none |
| A child leaves the group after being called up | stale member row | read-time intersection with the roster; never shown | none |
| Calendar read cost | slower calendar | one indexed query per calendar read by occurrence ids | low |

## Acceptance Criteria

- [x] **AC-SQ01** — A session coach sends a squad of a match session from a phone in ≤3 taps plus ticks; a stale send answers 409; a training session or a started match refuses. — evidence: #1927, PR #1933; `activities/TEST-SQ01-coach-sends-squad` (375 px, axe).
- [x] **AC-SQ02** — After sending, a guardian sees "Called up"/"Not called up" for each own child on the session page and the calendar; before sending, nothing changes. — evidence: #1927, PR #1933; `activities/TEST-SQ02-guardians-see-call-up`.
- [x] **AC-SQ03** — With R15 `consented`, no child left out of the squad appears in another guardian's called-up list. — evidence: #1927, PR #1933; `activities/TEST-SQ02-guardians-see-call-up`.
- [x] **AC-SQ04** — The lifts circle and transport view of a match with a squad contain only the squad's families, the staff and families already holding a lift or request there; such a family still opens and cancels its lift; trainings unchanged. — evidence: #1927, PR #1933; `lifts/TEST-SQ03-lifts-narrow-to-squad`.
- [x] **AC-SQ05** — Each called-up child's guardians get exactly one call-up notice per send that adds the child, and one withdrawal per removal; push in category `attendance`. — evidence: #1928, PR #1943; `activities/TEST-SQ06-call-up-notices` (in the app and by push in the test mode; the phase 2 exit gate's push received on a real test device in both languages is the owner's device check and is not claimed here).
- [x] **AC-SQ06** — A club B session id answers 404 to club A on both routes and a club B person id 422 with no data; squads are exported and deleted with the club and appear in the person's data export. — evidence: #1927, PR #1933; `activities/TEST-SQ04-squad-refusals`, the `ISSUE-628` isolation inventory (`/api/activities/occurrences/[id]/squad`), `activities/TEST-SQ05-squads-export-and-deletion`.
- [x] **AC-SQ07** — "Copy the last call-up" ticks the group's last sent squad before the session, leaves out and counts players no longer in the group, and stores nothing until the coach sends. — evidence: #2057; `activities/TEST-SQ07-copy-last-squad` (375 px).
- [x] **AC-SQ08** — The share text of a session with a sent squad gives its size and no names; without a squad, on a training and on a cancelled session it is unchanged. — evidence: #2057; `activities/TEST-SQ08-share-text-squad-count`.
- [x] Every listed surface uses the shared components and tokens with loading, empty, error, conflict, keyboard, a11y, 375 px, light and dark states. — evidence: axe at 375 px in light and dark in `activities/TEST-SQ01-coach-sends-squad` and `TEST-SQ02-guardians-see-call-up`.
- [x] Every affected API and UI path has self-contained integration coverage and `yarn verify` passes. — evidence: `activities/TEST-SQ01`, `SQ02`, `SQ04`, `SQ05`, `SQ06`, `lifts/TEST-SQ03`, `ISSUE-628`; `yarn verify` green on PRs #1933 and #1943.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md` (club tables, isolation probes, post-commit effects, no ORM relations), `.ai/guides/spec-delivery.md`, `om-spec-writing` |
| Data models, APIs, events, UI, and tests are internally consistent | pass | traceability table |
| Every workflow completes end to end without a catch-all integration phase | pass | J-SQ01…J-SQ04 across phases 1–2 |
| Platform-native reuse and extension points were chosen before custom code | pass | Reuse map; DI seam `lifts.calledUp`, notification dispatch, push allow-list |
| UI contracts identify references, canonical components, and theme/state coverage | pass | UI section |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | phases 1–2 |
| Open Questions answered and Ask First items approved | pass | Q-SQ01…Q-SQ03 Ask First approved and Q-SQ04…Q-SQ12 resolved with the recommended answers by the owner on 2026-12-22 (PR #1886); L-SQ01 stays on the batched lawyer list and gates nothing in code |

Verdict: `Ready for implementation — every Ask First item approved and every open question resolved on 2026-12-22 (PR #1886); build phase 1, then phase 2, after E53 and E54`.

## Open Questions

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-SQ01 | ⚠ **Ask First:** add the two tables `activities_squads` and `activities_squad_members` to `activities` with one additive migration (DD-SQ01–DD-SQ03)? | Władek Kuć | phase 1 | **Approved 2026-12-22** (owner decision on PR #1886): yes, in `activities`, no new module |
| Q-SQ02 | ⚠ **Ask First:** add the routes `GET`/`PUT /api/activities/occurrences/{id}/squad`, the command `activities.squads.set`, the event `activities.squad.sent`, the additive calendar field `persons[].calledUp`, the registration of `lifts.calledUp` and the DD-SQ10 change in `lifts`? | Władek Kuć | phase 1 | **Approved 2026-12-22** (owner decision on PR #1886): yes, as specified |
| Q-SQ03 | ⚠ **Ask First:** add the notification types `activities.called_up` and `activities.call_up_withdrawn` (in-app), registered for the push category `attendance`? An e-mail as well? | Władek Kuć | phase 2 | **Approved 2026-12-22** (owner decision on PR #1886): yes, in-app and push; no e-mail (activities notices are in-app only today) |
| Q-SQ04 | A draft squad visible only to staff before sending? | Władek Kuć | phase 1 | **Resolved 2026-12-22** (owner decision on PR #1886): no (DD-SQ05) |
| Q-SQ05 | Which activity types take a squad? | Władek Kuć | phase 1 | **Resolved 2026-12-22** (owner decision on PR #1886): `match`, `sparring`, `tournament` (as `SQUAD_ACTIVITY_TYPES`); `competition` later on request |
| Q-SQ06 | Does a squad change declarations (e.g. hide the declaration for a child not called up, or count a called-up child as "yes")? | Władek Kuć | phase 1 | **Resolved 2026-12-22** (owner decision on PR #1886): no; declarations stay as they are, the picker only shows them |
| Q-SQ07 | A reserve list ("on standby")? | Władek Kuć | no | **Resolved 2026-12-22** (owner decision on PR #1886): no, phase 3 at earliest |
| Q-SQ08 | What happens to lifts and requests of a child removed from the squad? | Władek Kuć | phase 1 | **Resolved 2026-12-22** (owner decision on PR #1886): they stay and stay reachable (DD-SQ10: the family stays in the circle); no automatic cancel or flag; the lifts spec may later subscribe to `activities.squad.sent` |
| Q-SQ09 | A separate feature `activities.squads.manage` instead of `activities.coach`? | Władek Kuć | phase 1 | **Resolved 2026-12-22** (owner decision on PR #1886): no (DD-SQ07) |
| Q-SQ10 | Can the coach withdraw a sent squad (back to "whole group")? | Władek Kuć | phase 1 | **Resolved 2026-12-22** (owner decision on PR #1886): no in phase 1; the coach ticks everyone instead |
| Q-SQ11 | A short note to the squad (meeting point, kit)? | Władek Kuć | no | **Resolved 2026-12-22** (owner decision on PR #1886): no; the session's gathering time, place and the thread already carry it, and free text would need the audit and push rules |
| Q-SQ12 | Departure and data export: keep squad rows on a person's departure (no deletion in the undoable hand-over, DD-SQ11) and list the person's call-ups in their data export? | Władek Kuć | phase 1 | **Resolved 2026-12-22** (owner decision on PR #1886): yes |
| Q-SQ13 | ⚠ **Ask First (spec revision):** phase 3a — "copy the last squad of this group" (no migration) and the squad count in the session's share text? | Władek Kuć | no | **Approved 2026-12-27** (owner decision recorded on #2057): these two only, with the spec revision; the other phase 3 items stay later |
| L-SQ01 | ⚠ Lawyer (light, batched): R15 covers showing called-up names to consenting families; "not called up" shown only to the own family needs no consent? | lawyer via Władek Kuć | no | open — stays on the batched lawyer list (owner, 2026-12-22, PR #1886); gates nothing in code |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-22-vereino-match-call-up/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row). Never add rows to this section.
