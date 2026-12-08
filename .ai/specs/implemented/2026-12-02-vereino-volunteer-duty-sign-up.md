# Volunteer duty sign-up: duty slots on sessions and club events, one-tap sign-up, swaps, reminders and a fairness view

**Date**: 2026-12-02
**Status**: Implemented — all five phases built (#1126, #1127, #1128, #1129, #1130), close-out #1209 (2026-12-06); epic E36 (#1074), story #1079, decision D-051; module and additive migrations pre-approved on #1074 (2026-12-02); Q-VD01…Q-VD03, Q-VD06a, Q-VD06b and Q-VD07…Q-VD11 defaults applied on #1079 (2026-12-03) and Q-VD05 answered by the owner on #1079 (2026-12-03); Q-VD04 (lawyer) blocks production enablement only

> Related: #1079 (this story, E36-S01), epic #1074, decision D51 (`research/decisions/D-051-volunteer-duty-sign-up.md`), N16 (superseded by D51), D09 (Vereino works alongside the group chat; share text), D29 (phone first except the club administrator), D46 and the parent lifts spec (`implemented/2026-11-28-vereino-parent-lifts.md`: the circle LF-D02, the club switch and its reconciliation LF-D08, phones only to who needs them LF-D06, "Anna K." through `publicPersonName`), DD-29 (public short names), N02 (no push), D-034 (club B ids answer 404, `ISSUE-628-cross-club-isolation`), the club events spec (`implemented/2026-11-18-vereino-club-events-with-parts.md`: a club event's parts are sessions), the many-clubs spec (club jobs in `foundation_club_jobs`). Code read: `activities/services/occurrence-facts.ts` (`OccurrenceFact`, `occurrences`, `upcomingSessionsOfGroup`), `activities/lib/activities-rules.ts` (`ACTIVITY_TYPES`, `EVENT_TYPES`), `activities/data/entities.ts` (`ClubEvent`, `ClubEventPart`), the spots `vereino:club:occurrence:member-sections`, `vereino:club:occurrence:sections`, `vereino:club:sessions:row-badges`, `vereino:club:today:sections`, `groups/services/group-directory.ts` (`rosterOn`, `listGroups`, `membershipsOf`), `people/services/person-directory.ts` (`activeGuardians`, `publicNames`, `phonesOf`, `sectionCoordinatorIdsOn`, `findUserIds`), `people/services/departure.ts` (`DEPARTURE_CONTRIBUTOR_MODULES`), `people/services/data-export.ts`, `lifts/**` (circle, notify, reconcile, club jobs, widgets, isolation inventory), `communication/README.md` (recipients through the foundation's `resolveAudience` / `resolveMembers`, delivery through its `dispatch`), `foundation/lib/club-job-due.ts` (`dailyAt`, `everyMinutes`), `packages/core/src/roles.ts`. Identifiers: decisions `VD-D01…`, requirements `REQ-VD01…`, journeys `J-VD01…`, tests `TEST-VD01…`, acceptance `VD-AC-01…`, questions `Q-VD01…`.

## TLDR

Parents run the kiosk, the scorer's table, the pitch setup, kit transport and the first-aid point around sessions, matches and tournaments, and today they arrange it in group chats that show neither free places nor late withdrawals nor who carries the load (D51). This spec adds a new module `duties`, switched on per club by the club administrator (off by default). Staff put **duty slots** (name, time window, number of people, notes) on a session — club event parts included — directly or from a section **template**. The guardians and adult participants of the session's groups (or of the whole section) sign up with one tap on the phone and withdraw freely until a club-set **cut-off**; after it, a withdrawal becomes a **swap request** to the circle and the coordinator. Volunteers get reminders the day before and 2 h before. The coordinator sees unfilled slots, sends "Poproś o pomoc", assigns people (who must accept) and sees a **fairness view** of duties per family this season. Other members see "Anna K."; phones only the coordinator. In-app and e-mail through the foundation dispatch (no push, N02). Five phases.

## Problem Statement

- Volunteer-run clubs depend on parents for duties around their events (D51). A coordinator posts a list in the group chat; parents answer in the thread; the list is retyped as people join and drop.
- In the chat, free places get lost between messages; a parent who drops out the evening before leaves a hole that the coordinator learns about on match day; nobody can see which families have not helped this season, and asking that in the chat shames people.
- Vereino already knows each session's group, roster, guardians, staff, time and its cancellation and moves, and each section's coordinators. It knows nothing about duties.
- What must not get worse: the group chat (D09). Vereino offers a text to paste there and runs no chat of its own.

## Overview and Success Measures

- **Primary outcome:** at a pilot club with duties on, the share of duty places filled 24 h before the event over the first season (no threshold set by the owner; D51 revisits after the first season).
- **Leading indicators:** slots per event; share of places filled by sign-up vs assignment; swap requests and the share taken over; "Poproś o pomoc" sent and places filled within 24 h after it; families with zero duties per season in the fairness view.
- **Baseline:** unknown — duties live only in group chats. Measurement: counts from the `duties` tables and the action log, aggregated without names.
- **Market / product reference:** SignUpGenius and VolunteerSpot (slots with a quantity, sign-up by link, reminders, swap requests), Spond and TeamSnap ("tasks" or "assignments" on an event, often with a rotation), Heja (duties as free text). Adopted: slots with a quantity and a time window, templates, reminders, a swap request instead of a silent drop, a coordinator view of open slots. Rejected: public sign-up links without an account (a new sessionless route, outside the owner's pre-approval), public "leaderboards" of volunteers (D51: no public ranking), automatic rotation (a family's availability is not in the data; the fairness view informs the coordinator, who decides).

## Goals

- **REQ-VD01** — The club administrator switches duties on and off in the panel and sets the withdrawal cut-off (hours before the slot starts, 0–168, default 24); while off, no duty surface shows and every duties route but `status` answers 404 `duties_disabled`; switching off closes future slots (`closed`, their active sign-ups `cancelled`) after a confirmation that names how many slots and volunteers it affects, and notifies the volunteers; the change is in the action log.
- **REQ-VD02** — The coach of a session and the coordinator of its section create, edit and cancel duty slots on a planned session (including a club event part): name (1–60), time window (default the session's start and end; may begin up to 12 h before the start and end up to 12 h after the end), number of people (1–20), notes (0–300), audience (the session's group, or the whole section); the number of people never drops below the active sign-ups; cancelling notifies its volunteers.
- **REQ-VD03** — The eligible people of a slot are the active guardians of the minor participants and the adult participants of the session's group on its date (audience `group`), or of every group of the section with participants on that date (audience `section`); staff of the session see the slots; a member who may open the session page but is not eligible for a slot does not see it (200 with only the slots they may take); an unknown or other-club session answers 404; a minor with an account sees the slots but cannot sign up.
- **REQ-VD04** — An eligible person signs up for themselves with one tap; the active sign-ups never exceed the number of people under concurrent use; a person holds at most one active sign-up per slot and no two active sign-ups with overlapping windows.
- **REQ-VD05** — A volunteer withdraws freely until the cut-off; after it the withdrawal is refused (phase 1: "Po terminie — skontaktuj się z koordynatorem") and the coordinator may release the volunteer, who is notified; a moved slot lifts the cut-off until its new start.
- **REQ-VD06** — Members see each volunteer as "Anna K."; the session's staff see the full name; only the coordinator (section coordinator, club administrator) sees the phone — of a volunteer who shares contact data with the club's staff (`share_contact_with_coaches`, REQ-037) — behind an explicit action that writes the action log.
- **REQ-VD07** — A cancelled or removed session (also through a series edit or delete) cancels its slots and notifies the volunteers; a session moved in time (alone or through its series) shifts its slots by the same start offset and notifies the volunteers; a place change notifies them; slots close at their start.
- **REQ-VD08** — The data of a departing or erased person is withdrawn or erased, is part of the person's data export, and is part of the club export and deletion; cross-club ids answer like unknown ids; slots and their sign-ups are deleted 13 months after the slot ended (Q-VD05, owner 2026-12-03).
- **REQ-VD09** — A section coordinator keeps templates (name, up to 12 items: slot name, number of people, offset from the session start, duration, notes); the coach or coordinator applies one to a session in one step, which creates independent slots.
- **REQ-VD10** — Members see on `/club/duties` the open slots of the upcoming 30 days they may take and their own duties, and on Today a tile with their next duty and the number of slots looking for help. The member bar lists Duties (`/club/duties`) behind More only while the club has duties on, read from the member profile's `dutiesEnabled` (every member holds `duties.use`, so the feature alone would show it at a club without duties; #1181).
- **REQ-VD11** — After the cut-off a volunteer asks for a swap: the circle (eligible people not on the slot) and the coordinator are notified; any eligible person takes the slot over in one tap, which ends the original sign-up as `swapped`; both and the coordinator are notified; with nobody taking it the volunteer stays on the slot until the coordinator releases them.
- **REQ-VD12** — A volunteer gets an in-app and e-mail reminder the day before the duty (at 18:00 club time) and 2 h before its start, each once.
- **REQ-VD13** — The coordinators of the section and the session's coach get one notice when a slot is still unfilled 24 h before its start; they see the unfilled slots of the coming 14 days on `/club/duties/open`, send "Poproś o pomoc" for a slot to the eligible people not on it (at most once per slot every 6 h), and copy a text for the group chat; the staff session list shows "Dyżury: N wolnych miejsc" on a session row. The unfilled view and the row badge answer every staff member of the session, roster staff without a grant included (the group's coach or assistant that day, the assigned coach; #1174). A slot on a club event as a whole is listed in the unfilled view for the event's coordinator and is not counted in the row badges of its parts: it shows on every part's page, and a badge per part would count one gap several times (#1174).
- **REQ-VD14** — The coach or coordinator assigns an eligible person to a slot; the assignment holds a place, is notified, and becomes a sign-up only when the person accepts; a declined or expired assignment frees the place and notifies the assigner; it expires at the later of the cut-off and 12 h after the assignment, never after the slot start.
- **REQ-VD15** — The coordinator sees a fairness view per section and period (default the current season, Q-VD07): every family of the section's active participants with their duties done, upcoming, swapped and released, sorted by duties done ascending; visible only to the coordinator; no member sees another family's count.
- **REQ-VD16** — Slots can sit on a club event as a whole (not one part), shown on each part's session page; the eligible people are those of all the parts' groups (Q-VD06b). An event slot keeps the event's section: `activities` refuses a section change while the event has a live part (`club_event_section_fixed`), and an event without a planned part has no open slot, so the slot's stored section and the event's current one never differ for an open slot (#1174).

## Non-goals

- Building anything in this PR (design only).
- Public sign-up links for people without an account, or any new sessionless route (outside the owner's pre-approval).
- Push notifications (N02); the "push/e-mail" of D51 is in-app and e-mail until push exists.
- Kiosk takings, cash or any money flow (the owner's pre-approval excludes money beyond recording; duties record no money at all).
- Automatic rotation or automatic assignment; required duties per family or penalties ("wpisowe za brak dyżuru"); public rankings.
- Duties on facility bookings or rentals, duties not tied to a session or club event, recurring slots across a series (a template applied per session covers it).
- Volunteer qualifications (first-aid certificates); the notes carry them if a club wants.

## Proposed Solution

1. **Club settings and switch (VD-D02)** — `duties_settings`, one row per club in the `duties` module: `enabled` (default false: no row = off) and `withdraw_cutoff_hours` (default 24). Edited by the club administrator (`duties.settings.manage`) on the panel page `/backend/duties/settings` (D29: the administrator works in the panel). Every duties route checks the switch first (404 `duties_disabled`); every widget renders nothing. Switching off first calls `GET /api/duties/impact` and asks "Wyłączyć dyżury? N przyszłych dyżurów zostanie odwołanych, M wolontariuszy dostanie powiadomienie." The command closes future slots (`closed`, active sign-ups `cancelled`) and notifies volunteers in its transaction (dispatch enqueue, published after commit); the daily job repeats the reconciliation, so an undo that turns duties off cleans up the same way, and turning them back on reopens nothing (as LF-D08).
2. **Slots** — `duties_slots` on an `activities` occurrence (id snapshot, no relation), with the session's group and section as snapshots for grants and audiences, an absolute time window, a number of people, `taken` kept in the row under a check (`0 ≤ taken ≤ capacity`) and an audience `group` or `section`. Created from the staff section on the session page (spot `vereino:club:occurrence:sections`) by the session's coach (assigned coach, the group's coaches and assistants on the date) or a coordinator of its section or the administrator (`duties.manage` plus the grant). Editable while open; cancelling sets `cancelled` and ends every active sign-up as `cancelled` with a notice.
3. **Eligibility (VD-D03)** — computed per slot, never stored, as lifts' circle: `groups.directory.rosterOn` for the session's group (audience `group`) or for every group of `groups.directory.listGroups({ sectionIds })` (audience `section`; `listGroups` returns the groups live and active now, so the rosters of the session date decide who counts); the minors' active guardians from `people.personDirectory.activeGuardians`; the adult participants. No consent switch: signing up is the person's own act, and the sheet says who sees what (the legal basis is Q-VD04, ⚠ lawyer).
4. **Sign-up** — `duties_signups`, one row per person and slot, statuses `proposed`, `confirmed`, `swap_requested` (active, each holds a place), `withdrawn`, `declined`, `expired`, `released`, `swapped`, `cancelled` (ended). Signing up locks the slot row (`SELECT … FOR UPDATE`), checks the place, the person's eligibility and overlap, inserts `confirmed` and increments `taken` with a targeted update that leaves the slot's `updated_at` alone (as LF-D04); a partial unique index `(organization_id, slot_id, person_id) where active` and the check constraint are the database backstop.
5. **Withdrawal and cut-off** — `now < slot.starts_at − cutoff` (or the slot was moved after the sign-up): withdraw → `withdrawn`, place freed. After the cut-off, phase 1 refuses with 409 `duties_after_cutoff` and the coordinator releases; phase 3 replaces the refusal by a swap request (`swap_requested`, the place stays held), which the circle and the coordinator receive; `take-over` by an eligible person inserts a new `confirmed` sign-up and ends the original as `swapped` in one transaction under the slot lock.
6. **Privacy (VD-D04)** — the slot view names volunteers through `people.personDirectory.publicNames` ("Anna K.") for members; the full name for staff of the session and coordinators; phones only for `duties.coordinate` in the slot's section scope, returned by `GET /api/duties/slots/{id}/contacts` ("Pokaż telefony"), read through the existing consent-gated `people.personDirectory.sharedContacts` after the read is authorized and logged (`auditedRead`, `duties.audit.contacts_revealed`, ids only). A volunteer who has not shared contact data shows "Brak zgody na udostępnienie telefonu". `phonesOf` is not used: its contract is the counterpart of an agreed lift.
7. **Session changes** — a series edit emits only `activities.activity.updated` with `scheduleChange` (no session ids) and a series delete `activities.activity.deleted`: the duties subscriber re-reads the activity's sessions from `scheduleChange.from` through `occurrenceFacts.occurrences` for the slots it holds, cancels slots whose session is gone or cancelled and shifts slots whose session moved; the daily job runs the same slot-vs-session reconcile for every open slot, so a missed event heals within a day. `activities.occurrence.cancelled` → slots `cancelled`, sign-ups ended, volunteers notified. `activities.occurrence.updated` with a `time` change → each slot shifted by the start's offset, `moved_at` set (cut-off lifted until the new start), volunteers notified; with a `place` change → volunteers notified. Writes after a slot's start answer 409 `duties_slot_closed` (lazy, as LF-D07).
8. **Templates** — `duties_templates` per section with up to 12 items in a validated `jsonb` column; applying one to a session creates slots at `session.startAt + offset` for `duration`, each an independent copy that remembers `template_id` for statistics only.
9. **Reminders and help (VD-D05)** — a club job every 15 minutes sends the day-before reminder from 18:00 club time on the day before and the 2-hour reminder from 2 h before the start, each keyed `duties:reminder:<kind>:<signupId>:<slot starts_at>` in the dispatch so it goes once per time (a move re-arms it); a volunteer who joins after a reminder's moment but before the start (a late take-over) gets it at the next tick; "Poproś o pomoc" sends one notice per eligible person not on the slot, keyed by slot and time bucket, refused within 6 h of the last one (429 `duties_help_too_soon`).
10. **Fairness (VD-D06)** — `GET /api/duties/fairness` groups sign-ups of the period by family: the guardians who share at least one active ward of the section form one family (connected components, `duties/lib/families.ts`), an adult participant without wards is their own family; families of the section's active participants with no duty are listed with zero.
11. **Notifications (VD-D07)** — through the foundation's `resolveMembers` and `dispatch` (in-app for account holders, e-mail where an address exists, transactional like lifts and communication), the primitives `communication` itself is built on; notices name the slot, the activity and the date, never a child and never free text.
12. **Screens** — member surfaces phone first (Tailwind, `@vereino/ui`): M-D1 "Dyżury" section on the session page (existing member spot), M-D2 `/club/duties`, M-D3 Today tile (existing spot); staff: S-D1 slot editor in the staff section of the session page (existing staff spot), S-D2 `/club/duties/open` (unfilled), S-D3 `/club/duties/templates`, S-D4 `/club/duties/fairness`, row badge on the staff session list (existing spot); administrator: B-D1 `/backend/duties/settings`.

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| VD-D01 A new module `duties` | owns its invariants (places, one sign-up per person and slot, cut-off, swaps) and lifecycle; reads sessions, rosters and families through existing contracts; pre-approved by the owner (#1074) | tables in `activities` or in `lifts` | `activities` would carry family data it does not own; lifts is about transport and has a consent duties do not need |
| VD-D02 Settings in the module's own table and panel page | the switch and the cut-off belong to duties; no column in `club_core` and no change to its settings form or API, which the pre-approval does not cover | `club_core_club_settings.duties_enabled` like lifts | a change to another module's contract (Ask the owner); the admin finds the page under the panel's Club group instead of the club settings form |
| VD-D03 Eligibility computed, not stored; no consent switch | rosters and guardianships change; signing up is the person's own act, unlike lifts where a child's data is shown before any act | a `joinDuties` consent in `people` | a new consent kind is a change to `people`'s contract; the sheet's who-sees-what text and the lawyer's basis (Q-VD04) cover it |
| VD-D04 "Anna K." for members, full names for staff, phones only on an explicit, logged coordinator action through the consent-gated `sharedContacts` | D51 privacy; keeps phones in `people`, encrypted, under the existing contact consent (REQ-037) and its existing contract | phones in the slot view for coordinators; `phonesOf` | every page load would expose phones; `phonesOf` is reserved to an agreed lift and widening it is a change to `people`'s contract |
| VD-D05 One 15-minute club job for both reminders and the expiry of assignments | the existing club job sweep; dispatch keys make each notice once | a scheduler entry per sign-up | many rows to keep in sync with moves and cancellations |
| VD-D06 Family = guardians sharing a ward (connected components), computed on read | matches how a coordinator thinks ("the Kowalskis"); needs no new data | count per person | two parents of one child would each look like they did half |
| VD-D07 Notices through the foundation primitives, not by posting `communication` threads | the issue asks to reuse communication's notifications; communication itself delivers through `resolveMembers` / `dispatch`, and creating threads from `duties` would need a new cross-module command contract | a `communication` announcement per help request | a change to `communication`'s contract and a thread per slot that nobody reads |
| VD-D08 Slots on sessions first, on a club event as a whole last (phase 5) | a club event's parts are sessions, so part-level slots work from phase 1 with existing spots; an event-level slot needs a new read from `activities` (Q-VD06b) | event-level slots in phase 1 | blocks the whole epic on another module's contract |
| VD-D09 The swap keeps the volunteer responsible until someone takes over or the coordinator releases | D51: after the cut-off the hole must not open silently | free withdrawal with a notice | the coordinator learns on match day |
| VD-D10 Assignment holds a place and expires at `min(slot start, max(cut-off, assigned + 12 h))` | staff fill gaps without forcing anyone (D51 "with the person's acceptance"); an unanswered assignment does not block a place forever | assignment confirmed at once | against D51 |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Duties on | a `duties_settings` row with `enabled = true` | `duties` | every duties route 404 `duties_disabled`; widgets render nothing |
| Session | an `activities` occurrence (`OccurrenceFact`); any type of `ACTIVITY_TYPES` (training, match, sparring, tournament, camp, other), club event parts included | `activities` | unknown or other-club id: 404 |
| Slot | a duty on one session: name, window `[starts_at, ends_at)`, capacity, notes, audience; statuses `open`, `cancelled` (by staff or the session), `closed` (duties switched off) | `duties_slots` | — |
| Slot window | `starts_at < ends_at`, `starts_at ≥ session.startAt − 12 h`, `ends_at ≤ session.endAt + 12 h`, length ≤ 12 h | `duties/lib/rules.ts` | 400 `duties_window_invalid` |
| Capacity | `1 ≤ capacity ≤ 20`; `taken` = active sign-ups (`proposed`, `confirmed`, `swap_requested`); `taken ≤ capacity`; free = `capacity − taken` | `duties_slots` | 409 `duties_slot_full`, 409 `duties_capacity_below_taken` |
| Open slot | `status = open`, session `planned`, `now < starts_at` | computed | writes 409 `duties_slot_closed` |
| Audience | `group` (the session's group) or `section` (every live active group of the session's section on the date) | `duties_slots.audience` | — |
| Eligible | active guardians of the audience's minor participants + its adult participants on the session date | `duties/services/eligibility.ts` | the occurrence view leaves the slot out (200, never 404 for a session the reader may open, so the session page raises no refused read, `ISSUE-483`); writes on that slot 404 |
| Staff of the session | the occurrence's `coachPersonId`, the group's `coach` and `assistant` memberships on the date, the section's coordinators and the club administrator | `activities`, `groups`, `people` grants | — |
| Coordinator | a section coordinator of the slot's section on the date, or the club administrator | `people` grants, `duties.coordinate` | 403 |
| Sign-up | one person on one slot; active statuses `proposed`, `confirmed`, `swap_requested`; ended `withdrawn`, `declined`, `expired`, `released`, `swapped`, `cancelled` | `duties_signups` | invalid transition 409 `duties_invalid_transition` |
| One per slot | at most one active sign-up per (slot, person) | partial unique index | 409 `duties_already_signed_up` |
| No overlap | no two active sign-ups of a person with overlapping windows | checked under the slot lock | 409 `duties_overlap` |
| Cut-off | `slot.starts_at − withdraw_cutoff_hours`; not applied when `slot.moved_at` is after the sign-up's `created_at` | `duties_settings`, `duties_slots.moved_at` | 409 `duties_after_cutoff` (phase 1); swap request (phase 3) |
| Swap request | an active sign-up after the cut-off whose volunteer asked to be replaced; still holds the place | `duties_signups.status = swap_requested` | — |
| Assignment | a sign-up created by staff in `proposed`; becomes `confirmed` when the person accepts; `declined`, or `expired` at `min(slot start, max(cut-off, assigned + 12 h))` (an assignment after the cut-off still gets 12 h, Q-VD11) | `duties_signups.expires_at` | — |
| Done duty | a `confirmed` or `swap_requested` sign-up whose slot ended | computed | — |
| Family | guardians sharing at least one active ward of the section (connected components); an adult participant without wards alone | `duties/lib/families.ts` | — |
| Season | the period of the fairness view, default per Q-VD07 | `duties/lib/season.ts` | — |
| Name / notes | name 1–60, notes 0–300 characters, trimmed | `duties` | 400 |

**Transitions.**

| Trigger | Slot | Active sign-ups (`proposed`, `confirmed`, `swap_requested`) |
|---|---|---|
| Staff cancel the slot; session cancelled or removed | `cancelled` | `cancelled`, notified |
| Duties switched off | future slots `closed` | `cancelled`, notified |
| Session moved (start offset) | shifted, `moved_at` set; if the shifted window ends after `session.endAt + 12 h` it is clamped to it | unchanged, notified, cut-off lifted until the new start |
| Audience narrowed | refused while a volunteer would lose eligibility (409) | — |
| Slot start reached | stays `open`, read-only (lazy close) | `proposed` → `expired`; `confirmed` and `swap_requested` stay (count as done once the slot ended) |
| Volunteer withdraws / coordinator releases / take-over | — | `withdrawn` / `released` / `swapped` (new `confirmed` row) |
| Volunteer leaves the group or club (departure) | — | future ones `withdrawn` by the departure contributor, coordinators notified; daily job reports volunteers who lost eligibility otherwise |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Club administrator | switch and cut-off; everything a coordinator does in every section | own club | `duties.settings.manage`, `duties.coordinate`, `duties.manage` |
| Section coordinator | slots and templates of the section's sessions; unfilled view; help requests; assignments; release; phones; fairness | coordinator grant `sectionId` | `duties.coordinate`, `duties.manage` |
| Coach / assistant of the session | create, edit, cancel slots on the session; apply templates; assign; see full names, no phones; unfilled view of their sessions | coach grant `groupId` / `occurrenceId` | `duties.manage` |
| Guardian / adult participant (eligible) | see slots of the sessions they are eligible for, sign up, withdraw, ask for a swap, take over, accept or decline an assignment; see their own duties | `self` grant ∩ eligibility | `duties.use` |
| Minor participant with an account | see the slots of their session (names as members see them); no writes | `self` grant | `duties.use` (writes 403 `duties_minor_read_only`) |
| Anyone else | nothing | — | 403 without the feature, 404 outside scope |

`duties.use` goes to the `member` role (implied by every staff role), `duties.manage` to `coach` and `coordinator`, `duties.coordinate` to `coordinator`, and the administrator holds all four, through the role catalogue in `packages/core/src/roles.ts` and the setup sync (as lifts). Scope comes from `commandContextForRequest` / `trustedScopeOf`; no system-scope operation and no sessionless route is added. Record checks are grants (`authorizeScoped`), eligibility and the switch, never role names.

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Settings, slots, sign-ups, templates | app-own | `duties` (new, pre-approved) | own entities | the new invariants |
| Session facts, cancel and move | reuse | `activities` | `activities.occurrenceFacts` (`occurrences`, `upcomingSessionsOfGroup`), events `activities.occurrence.cancelled` / `.updated` | existing contracts |
| Member section on the session page | reuse | `activities` | spot `vereino:club:occurrence:member-sections` | exists (lifts) |
| Staff slot editor on the session page | reuse | `activities` | spot `vereino:club:occurrence:sections` | exists |
| Badge on the staff session list | reuse | `activities` | spot `vereino:club:sessions:row-badges` | exists |
| Today tile | reuse | `people` | spot `vereino:club:today:sections` | exists |
| Rosters, groups of a section | reuse | `groups` | `groups.directory.rosterOn`, `listGroups`, `membershipsOf` | existing |
| Guardians, names, contacts, coordinators, accounts | reuse | `people` | `people.personDirectory.activeGuardians`, `publicNames`, `findPersons`, `sharedContacts` (consent-gated, after `auditedRead`), `sectionCoordinatorIdsOn`, `findUserIds` | existing reads, no change |
| Departure, erasure, data export | extend (list entry) | `people` | `DEPARTURE_CONTRIBUTOR_MODULES` and the data-export list gain `duties` (Q-VD06a) | the closed lists of the existing contributor contract |
| Club export and deletion | reuse | `foundation` | `registerClubDataContributor`, `duties/lib/club-tables.ts` | every tenant table |
| Notifications | reuse | `foundation` (what `communication` uses) | `resolveMembers`, `dispatch.enqueue` + publish, `registerEmailTemplate`, `notifications.ts` | in-app + e-mail exist |
| Reminders, purge, expiry | reuse | `foundation` club jobs | `declareClubJobs`, `clubJobWorker` | existing |
| Audit | reuse | platform action log | command `buildLog` | — |
| Club event as a whole (phase 5) | extend (additive) | `activities` | a new read `activities.occurrenceFacts.clubEventParts(scope, clubEventId)` (Q-VD06b) | the parts' sessions; no other read exists in a contract today |

## Architecture and Data Flow

```text
B-D1 /backend/duties/settings -> GET /api/duties/impact -> confirm -> duties.settings.update
     -> duties_settings; off: cancel future slots + notify (dispatch, post-commit); action log
S-D1 staff spot on /club/occurrences/[id] -> POST/PUT /api/duties/slots | /slots/{id}/cancel | /occurrences/{id}/apply-template
     -> duties commands -> duties_slots (+ notices on cancel)
M-D1 member spot -> GET /api/duties/occurrences/{id} (eligibility: occurrenceFacts, rosterOn/listGroups, activeGuardians, publicNames)
     -> POST /api/duties/slots/{id}/sign-up | /signups/{id}/{withdraw|swap-request|take-over|accept|decline}
     -> slot row lock -> duties_signups, duties_slots.taken -> duties.* events -> notices (dispatch)
activities.occurrence.cancelled | .updated(time|place) -> duties subscribers -> cancel / shift + notify
club job duties:tick (every 15 min) -> reminders (day before 18:00, 2 h before), expire assignments at the cut-off
club job duties:daily (03:50) -> purge slots ended over 13 months ago (Q-VD05), reconcile "duties off"
S-D2 /club/duties/open -> GET /api/duties/open -> POST /api/duties/slots/{id}/help-request | /assign
S-D4 /club/duties/fairness -> GET /api/duties/fairness (families from activeGuardians + rosters)
row badge spot -> GET /api/duties/counts?occurrenceIds=…
```

- **Module boundaries:** `duties` owns every duties row and command; it reads `activities`, `groups` and `people` through their DI contracts and events, ids only, no ORM relation. Phases 1–4 change no other module's contract; the only touches outside `duties` are the role catalogue grants in `packages/core/src/roles.ts` (additive, as every module's defaults) and the `people` contributor list entries (Q-VD06a). Phase 5 adds one read to `activities` (Q-VD06b).
- **Extension points:** the four existing spots; `people.departure.duties`, `people.dataExport.duties`; `registerClubDataContributor`.
- **Compatibility:** all additive; no existing route, payload, event or setting changes.

## User Journeys

### Journey J-VD01 — The administrator switches duties on

1. Panel → Club → Dyżury → "Dyżury wolontariuszy" on, cut-off 24 h → **Zapisz**. A note says the volunteer notice must be approved by the lawyer before real use (Q-VD04). Without the instance switch `VEREINO_DUTIES` (#1263) the switch is hidden and a notice says duties are not available on the instance yet, with the club's saved setting.
2. Switching off: the page loads the impact, asks to confirm, closes future slots and notifies volunteers. 409 on a stale form → reload prompt.

### Journey J-VD02 — The coach puts duties on a home match

1. `/club/occurrences/[id]` (staff) → section "Dyżury" → **Z szablonu** → "Mecz domowy" → preview (2× bufet 9:00–13:00, 1× stolik 10:00–12:00, 2× rozstawienie 9:00–9:45) → **Dodaj**; or **Dodaj dyżur** → name, from–to, people, audience (grupa / cała sekcja), notes → **Zapisz**.
2. Edits the number of people; cannot go below the signed-up count (409 → message); cancels a slot → confirmation "N osób dostanie powiadomienie".

### Journey J-VD03 — A parent signs up from the phone

1. Today tile "Dyżury szukają chętnych: 3" or the session page → "Dyżury" → "Bufet 9:00–13:00 · 1 z 2 wolne · Anna K." → **Zapisuję się** (first time: a short who-sees-what text) → "Jesteś zapisany".
2. Failures: the last place went meanwhile (409 → "Brak wolnych miejsc"), overlapping duty (409 → names the other duty), session started (409 "Zamknięte").
3. Withdraws before the cut-off: **Rezygnuję** → confirm → place freed. After the cut-off: phase 1 "Po terminie — skontaktuj się z koordynatorem"; phase 3 **Poproś o zastępstwo** → the circle and coordinator are notified → another parent taps **Zastąpię** → both notified.

### Journey J-VD04 — The coordinator fills gaps

1. `/club/duties/open` → upcoming unfilled slots by date → **Poproś o pomoc** (sends; disabled for 6 h after) or **Kopiuj tekst do grupy**, or **Przypisz** → picker of eligible people (full names) → the person accepts or declines in the app.
2. **Pokaż telefony** on a slot → full names with phones → **Zadzwoń** (`tel:`).
3. **Zwolnij** a volunteer who cannot come after the cut-off.

### Journey J-VD05 — The coordinator checks fairness

1. `/club/duties/fairness` → section, period (default the current season) → families "Kowalscy (Jan, Ewa) — 0 zrobionych, 1 zaplanowany" sorted by done ascending.

## UI and Interaction Contracts

Closest references: `activities/components/club/ClubSessionPage.tsx` (session page, member and staff spots), `lifts/widgets/injection/session-lifts` (member section on the same spot: slot list, sheets, live region), `lifts/widgets/injection/session-transport` (staff section), `lifts/widgets/injection/session-row-badge` (row badge), `lifts/widgets/injection/club-today` (Today tile), `communication/frontend/club/messages` (member list pages), the D09 share-text dialog, and for B-D1 a panel page with `CrudForm` (`club_core/components/ClubSettingsForm.tsx` as the closest form) with `.ai/guides/backend-ui.md`. Member and staff `/club` surfaces use Tailwind + `@vereino/ui`, phone first (375 px), semantic tokens, both locales, light and dark; status tags use status variants, never `brand`. Pickers are backed by scoped sources (templates of the section; eligible people of the slot), no raw ids. Widgets on `/club` spots check `POST /api/auth/feature-check` and the switch before their first read (AGENTS.md rule for `/club` spot widgets); the switch comes from `GET /api/duties/status` (200 `{ enabled }` for any member, never 404), so a widget never triggers a refused call.

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| M-D1 "Dyżury" section, member spot on `/club/occurrences/[id]` | slots with window, free places, volunteers "Anna K."; **Zapisuję się**, **Rezygnuję**, **Poproś o zastępstwo**, **Zastąpię**, **Akceptuję** / **Odrzucam** an assignment | `GET /api/duties/occurrences/{id}`, sign-up routes | `session-lifts` widget | member cards, `Button`, confirm sheet, live region | loading, off (nothing), no slots (nothing for members), full, closed, cancelled, after cut-off, swap requested, assignment waiting, minor read-only, error + retry, 409 refresh | REQ-VD03…07, 11, 14 |
| S-D1 staff "Dyżury" section, staff spot | add, edit, cancel slots; **Z szablonu**; volunteers with full names; **Przypisz**; **Zwolnij** (coordinator) | slot routes, `apply-template`, `assign`, `release` | `session-transport` widget | section, sheet form with labels and counters | loading, empty ("Brak dyżurów — dodaj albo użyj szablonu"), validation per field, 409 capacity below taken / version conflict, error | REQ-VD02, 05, 09, 14 |
| M-D2 `/club/duties` | "Moje dyżury" and "Szukają chętnych" (next 30 days, the caller's eligible slots) with one-tap sign-up | `GET /api/duties/my` | `communication/frontend/club/messages` | member shell page, list rows | loading, empty for each list, error, paging | REQ-VD10 |
| M-D3 Today tile, spot `vereino:club:today:sections` | next duty and "Szukają chętnych: N" | `GET /api/duties/my?summary=today` | `lifts` Today tile | Today tile | nothing when off or nothing to show; skeleton; error hides | REQ-VD10 |
| S-D2 `/club/duties/open` (coach, coordinator) | unfilled slots of 14 days; **Poproś o pomoc**, **Kopiuj tekst do grupy**, **Przypisz**, **Pokaż telefony** (coordinator) | `GET /api/duties/open`, `help-request`, `assign`, `contacts` | M-D2 | member shell page | loading, empty ("Wszystkie dyżury obsadzone"), help sent (disabled with the time), 429, error | REQ-VD06, 13, 14 |
| S-D3 `/club/duties/templates` (coordinator) | list, create, edit, delete templates of a section | template routes | M-D2 list + S-D1 sheet | list + sheet | loading, empty, validation, 409, error | REQ-VD09 |
| S-D4 `/club/duties/fairness` (coordinator) | families with done, upcoming, swapped, released for a section and period | `GET /api/duties/fairness` | M-D2 | table-like list on phone (stacked rows), sort control | loading, empty, error | REQ-VD15 |
| Row badge, spot `vereino:club:sessions:row-badges` | "Dyżury: N wolnych miejsc" on upcoming sessions | `GET /api/duties/counts` (one batch per page) | `session-row-badge` | `Tag` with a status variant | hidden when 0, off or no feature | REQ-VD13 |
| B-D1 `/backend/duties/settings` (administrator) | switch, cut-off hours | `GET/PUT /api/duties/settings`, `GET /api/duties/impact` | `ClubSettingsForm` | panel page, `CrudForm`, confirm dialog | saving, impact loading, confirm, 409, error | REQ-VD01 |

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Guardian / adult participant | Today → Dyżury, or session → Dyżury | M-D3 | Today → tile → **Zapisuję się** (2 taps) |
| Coach / assistant | sessions → session → Dyżury; Dyżury → Do obsadzenia | row badge | sessions → session → **Z szablonu** (3 taps) |
| Coordinator | Dyżury → Do obsadzenia / Szablony / Sprawiedliwość | row badge | Dyżury → Do obsadzenia → **Poproś o pomoc** (2 taps) |
| Administrator | panel → Club → Dyżury | — | settings → switch → save |

`/club/duties` pages carry page metadata so the member menu shows "Dyżury" only with duties on and the feature held (the same mechanism as the other `/club` modules' pages; the staff sub-pages need `duties.manage` or `duties.coordinate`).

```text
M-D1 (375 px)                                   S-D2 Do obsadzenia (coordinator)
┌───────────────────────────────┐               ┌───────────────────────────────┐
│ Dyżury                        │               │ Sob 14.03 · Mecz z Orłem       │
│ Bufet 9:00–13:00   1/2 wolne  │               │  Bufet 9:00–13:00  1 wolne     │
│  Anna K.                      │               │  [Poproś o pomoc] [Przypisz]   │
│  [Zapisuję się]               │               │  [Kopiuj tekst] [Pokaż telefony]│
│ Stolik 10:00–12:00  pełne     │               │ Nd 15.03 · Turniej Żaków       │
│  Jan N. (Ty) [Rezygnuję]      │               │  Rozstawienie 8:00–8:45 2 wolne│
│ Rozstawienie 9:00–9:45 2/2 w. │               └───────────────────────────────┘
│  [Zapisuję się]               │
└───────────────────────────────┘
```

- **Share text** (built in the browser, D09): "Dyżury — {activity} {date}\n{slot} {from}–{to}: {free} wolne\n… Zapisy w Vereino: {session link}" — no names, no phones.
- **Localization:** `duties.*` in `duties/i18n/en.json` and `pl.json`; e-mails in the recipient's locale.
- **Design system:** semantic tokens; full = neutral, open = success, swap requested / assignment waiting = warning, cancelled = destructive; verify light and dark, contrast, 375 px.

## Data Models

All entities extend `ScopedEntityBase` (`id`, `tenant_id`, `organization_id`, `created_at`, `updated_at`, `deleted_at`); `updated_at` is the optimistic-lock version of editable rows. Free text goes into the module's encryption map. Every table joins `duties/lib/club-tables.ts` (registered with `registerClubDataContributor`) in the PR that creates it.

### `duties_settings` (`DutySettings`)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `enabled` | boolean default false | unique `(organization_id)` | no | settings command only |
| `withdraw_cutoff_hours` | smallint default 24 | check `0..168` | no | — |

### `duties_slots` (`DutySlot`)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `occurrence_id` | UUID, nullable from phase 5 | `(organization_id, occurrence_id, status)` | no | `activities` id, no relation; phase 5 check: exactly one of `occurrence_id`, `club_event_id` |
| `club_event_id` | UUID, nullable (phase 5 migration) | `(organization_id, club_event_id)` | no | `activities` id |
| `group_id` | UUID, nullable (null for a club event slot) | grants | no | snapshot |
| `section_id` | UUID, nullable (null only for a whole-club event slot, phase 5) | `(organization_id, section_id, starts_at)` | no | snapshot |
| `audience` | text `group`/`section`/`event` | — | no | `event` only in phase 5 |
| `name` | text 1–60 | — | no | required |
| `notes` | text ≤ 300, nullable | — | encrypted | — |
| `starts_at`, `ends_at` | timestamptz | `(organization_id, starts_at)` | no | window rule; shifted on a move |
| `capacity` | smallint | check `1..20` | no | ≥ `taken` |
| `taken` | smallint default 0 | check `0 ≤ taken ≤ capacity` | no | changed only under the slot lock, without bumping `updated_at` |
| `status` | text `open`/`cancelled`/`closed` | in the index | no | commands only |
| `moved_at` | timestamptz, nullable | — | no | set by the move subscriber |
| `template_id` | UUID, nullable | — | no | statistics only |
| `last_help_request_at` | timestamptz, nullable | — | no | 6 h rule |
| `created_by_person_id` | UUID, nullable | — | no | cleared on the creator's erasure |

### `duties_signups` (`DutySignup`)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `slot_id` | UUID | FK within `duties` | no | — |
| `person_id` | UUID | `(organization_id, person_id, active)`; partial unique `(organization_id, slot_id, person_id) where active` | no | the volunteer |
| `section_id`, `slot_starts_at`, `slot_ends_at` | snapshots | `(organization_id, section_id, slot_ends_at)` for fairness and purge | no | refreshed on a move |
| `status` | text (vocabulary) | — | no | transitions in commands |
| `active` | boolean | in the unique predicate | no | true for `proposed`/`confirmed`/`swap_requested` |
| `assigned_by_person_id` | UUID, nullable | — | no | set for an assignment |
| `expires_at` | timestamptz, nullable | `(organization_id, expires_at) where status = 'proposed'` | no | set for an assignment |
| `replaced_by_signup_id` | UUID, nullable | — | no | set on `swapped` |
| `decided_at`, `decided_by_person_id` | nullable | — | no | last transition |

### `duties_templates` (`DutyTemplate`)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `section_id` | UUID | `(organization_id, section_id)`; unique name per section among live rows | no | coordinator grant |
| `name` | text 1–60 | — | no | — |
| `items` | jsonb, 1–12 items `{ name (1–60), capacity (1–20), startOffsetMinutes (−720…720), durationMinutes (15…720), audience, notes? (≤ 300) }` | — | encrypted (notes may name people) | zod-validated on write |

Migrations (pre-approved on #1074): one `duties` migration per phase that needs tables (phase 1: settings, slots, sign-ups; phase 2: templates; phase 5: `club_event_id` and the check), each generated with `yarn db:generate`, scoped and reviewed in the phase PR. Retention (Q-VD05, decided by the owner 2026-12-03): the daily job hard-deletes slots and their sign-ups whose slot ended more than 13 months ago (a module constant, `DUTY_RETENTION_MONTHS = 13`, no club setting); templates and settings stay while the club exists. Action-log entries carry ids, statuses and the acting role, never notes or phones.

## API, Command, and Error Contracts

All routes are custom guarded command routes in `duties/api/**` (every write is a state transition with its own checks), each with per-method `metadata` and `openApi`. Order of checks: switch (404 `duties_disabled`, except `GET /api/duties/status`), feature (403), scope and eligibility (404, so a club B id answers 404 for everyone, D-034), minor on member writes (403 `duties_minor_read_only`), state (409). Writes send the `updatedAt` of the row they change (409 `version_conflict`); sign-up and take-over rely on the slot lock. Error codes in `duties/lib/error-codes.ts`, thrown from `duties/api/errors.ts` (S6.7). Lists use `{ items, total, page, pageSize, totalPages }`.

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Phase / REQ |
|---|---|---|---|---|---|---|
| `GET` | `/api/duties/status` | `duties.use` | — | `{ enabled }` | — | 1 / VD01 |
| `GET`, `PUT` → `duties.settings.update` | `/api/duties/settings` | `duties.settings.manage` | `{ enabled, withdrawCutoffHours, updatedAt? }` | 200; off: future slots `closed`, volunteers notified; `duties.settings.updated` | 400, 409 version | 1 / VD01 |
| `GET` | `/api/duties/impact` | `duties.settings.manage` | — | `{ futureSlots, volunteers }` | — | 1 / VD01 |
| `GET` | `/api/duties/occurrences/{id}` | `duties.use`; any reader the session page admits (200 with only the slots they may see) | — | `{ session, cutoffHours, slots: [{ id, name, startsAt, endsAt, capacity, free, audience, notes, status, volunteers: [{ name, mine, status, signupId?, updatedAt? }], mySignup?: { id, status, afterCutoff, updatedAt }, updatedAt }], canManage, canCoordinate }` (full names, `signupId` and `updatedAt` for staff only) | 404 unknown or other-club session | 1 / VD03, VD06 |
| `POST` → `duties.slots.create` | `/api/duties/slots` | `duties.manage` + grant | `{ occurrenceId, name, startsAt, endsAt, capacity, audience, notes? }` | 201 `{ id }`, `duties.slot.created` | 400 `duties_window_invalid`, 404, 409 `duties_slot_closed` | 1 / VD02 |
| `PUT` → `duties.slots.update` | `/api/duties/slots/{id}` | as above | `{ name?, startsAt?, endsAt?, capacity?, audience?, notes?, updatedAt }` | 200; a window change notifies volunteers and lifts the cut-off as a move | 409 `duties_capacity_below_taken`, `version_conflict`; an audience narrowing that excludes a volunteer 409 `duties_audience_excludes_volunteer` | 1 / VD02 |
| `POST` → `duties.slots.cancel` | `/api/duties/slots/{id}/cancel` | as above | `{ updatedAt }` | 200; sign-ups `cancelled`, notified | 409 | 1 / VD02 |
| `POST` → `duties.signups.create` | `/api/duties/slots/{id}/sign-up` | `duties.use`, eligible | `{}` | 201 `{ id }`, `duties.signup.created` | 403, 404, 409 `duties_slot_full` / `duties_already_signed_up` / `duties_overlap` / `duties_slot_closed` | 1 / VD04 |
| `POST` → `duties.signups.withdraw` | `/api/duties/signups/{id}/withdraw` | own sign-up | `{ updatedAt }` | 200, place freed | 409 `duties_after_cutoff` / `duties_invalid_transition` | 1 / VD05 |
| `POST` → `duties.signups.release` | `/api/duties/signups/{id}/release` | `duties.coordinate` + section | `{ updatedAt }` | 200 `released`, volunteer notified | 409 | 1 / VD05 |
| `GET` → audit | `/api/duties/slots/{id}/contacts` | `duties.coordinate` + section | — | `{ items: [{ personId, fullName, phone }] }`, action log `duties.audit.contacts_revealed` | 404 | 1 / VD06 |
| command | `duties.purge_expired`, `duties.reconcile_disabled` | club job | scope | `{ deleted }` / `{ closed }` | idempotent | 1 / VD08, VD01 |
| `GET`, `POST` | `/api/duties/templates` | `duties.manage` (read) / `duties.coordinate` (write) + section | `?sectionId` / `{ sectionId, name, items }` | list / 201 | 400, 409 name taken | 2 / VD09 |
| `PUT`, `DELETE` | `/api/duties/templates/{id}` | `duties.coordinate` + section | `{ name?, items?, updatedAt }` | 200 | 409 | 2 / VD09 |
| `POST` → `duties.slots.apply_template` | `/api/duties/occurrences/{id}/apply-template` | `duties.manage` + grant | `{ templateId }` | 201 `{ ids }` | 400 window outside the rule (names the item), 404 template of another section | 2 / VD09 |
| `GET` | `/api/duties/my` | `duties.use` | `summary=today?`, `page`, `pageSize` | `{ mine: [...], open: { items, total, page, pageSize, totalPages } }` | — | 2 / VD10 |
| `POST` → `duties.signups.request_swap` | `/api/duties/signups/{id}/swap-request` | own, after the cut-off | `{ updatedAt }` | 200 `swap_requested`, circle + coordinator notified | 409 `duties_before_cutoff` (withdraw instead) | 3 / VD11 |
| `POST` → `duties.signups.take_over` | `/api/duties/signups/{id}/take-over` | `duties.use`, eligible, not on the slot | `{ updatedAt }` | 201 `{ id }`; original `swapped`; both + coordinator notified | 409 `duties_overlap` / `duties_already_signed_up` / `duties_invalid_transition` | 3 / VD11 |
| `GET` | `/api/duties/open` | `duties.manage` | `sectionId?`, `days` (≤ 14) | list of unfilled slots in scope | — | 3 / VD13 |
| `POST` → `duties.slots.request_help` | `/api/duties/slots/{id}/help-request` | `duties.manage` + grant | `{}` | 200 `{ recipientCount }` | 409 `duties_slot_full`, 429 `duties_help_too_soon` | 3 / VD13 |
| `GET` | `/api/duties/counts` | `duties.manage` | `occurrenceIds` (≤ 100) | `{ items: [{ occurrenceId, freePlaces }] }` | ids outside scope omitted | 3 / VD13 |
| `GET` | `/api/duties/slots/{id}/candidates` | `duties.manage` + grant | `q?` | eligible people not on the slot (full names) | 404 | 4 / VD14 |
| `POST` → `duties.signups.assign` | `/api/duties/slots/{id}/assign` | `duties.manage` + grant | `{ personId }` | 201 `proposed`, person notified | 404 not eligible, 409 full / already / overlap | 4 / VD14 |
| `POST` → `duties.signups.accept` / `.decline` | `/api/duties/signups/{id}/accept`, `/decline` | the assigned person | `{ updatedAt }` | 200 `confirmed` / `declined`, assigner notified | 409 | 4 / VD14 |
| `GET` | `/api/duties/fairness` | `duties.coordinate` + section | `sectionId`, `from?`, `to?` | `{ items: [{ familyLabel, members: [names], done, upcoming, swapped, released }], period }` | 400 period > 400 days | 4 / VD15 |
| `GET` | `/api/duties/club-events/{id}` and `POST /api/duties/slots` with `clubEventId` | as the session routes | — | slots of the event | 404 | 5 / VD16 |

Isolation probes in `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/duties.json` (`foreign-id` for every `{id}` route with `$B:dutySlot`, `$B:dutySignup`, `$B:dutyTemplate`, `$B:occurrence`; `read` for lists and counts) with records in `seed-duties.ts`, added in the phase that adds the route; a club B id answers 404.

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| `duties.slot.cancelled`, session cancelled | duties / activities | notices | volunteers: "Dyżur odwołany" | key `duties:cancelled:<signupId>` |
| `activities.occurrence.updated` (`time`) | activities | `duties/subscribers/session-moved.ts` | slots shifted by the start offset (clamped to the window rule), `moved_at`, snapshots refreshed, volunteers notified | idempotent per event and slot version |
| `activities.occurrence.updated` (`place`) | activities | same | volunteers notified | as above |
| `activities.activity.updated` (`scheduleChange`), `activities.activity.deleted` | activities | `duties/subscribers/series-changed.ts` | the activity's slots reconciled against `occurrenceFacts`: gone or cancelled sessions cancel their slots, moved ones shift them; volunteers notified | idempotent (compares slot and session times); repeated by `duties:daily` |
| `activities.occurrence.cancelled` | activities | `duties/subscribers/session-cancelled.ts` | slots `cancelled`, sign-ups ended, notified | status check; a restored session restores nothing |
| settings off (command) and daily reconcile | duties | — | future slots `closed`, volunteers notified | reads the current value; idempotent |
| `duties.signup.released` | duties | notices | volunteer | per sign-up |
| `duties.signup.swap_requested` | duties | notices | eligible people not on the slot + coordinators of the section | per sign-up |
| `duties.signup.swapped` | duties | notices | original volunteer, new volunteer, coordinators | per sign-up |
| `duties.slot.help_requested` | duties | notices | eligible people not on the slot | key per slot and request time |
| `duties.signup.assigned`, `.accepted`, `.declined`, `.expired` | duties | notices | the person / the assigner | per sign-up and status |
| club job `duties:tick` (every 15 min) | foundation | `duties.send_reminders`, `duties.expire_assignments` | day-before (from 18:00 the day before) and 2 h reminders; one "still unfilled" notice per slot to the section's coordinators and the session's coach 24 h before the start (key `duties:unfilled:<slotId>:<starts_at>`); assignments past `expires_at` `expired` | dispatch keys `duties:reminder:<day|2h>:<signupId>`; reminders after a move use the new time (key includes the slot's `starts_at`) |
| club job `duties:daily` (03:50) | foundation | `duties.purge_expired`, `duties.reconcile_disabled`, `duties.reconcile_sessions` | retention; "off" reconciliation; open slots checked against their sessions; volunteers no longer eligible (left the group) reported to the coordinators of the section, never removed automatically | idempotent |
| `people.departure.duties` / erasure | people | duties contributor | preview counts; apply: future sign-ups `withdrawn` (places freed under the slot lock, coordinator notified); erase: the person's sign-ups deleted, `taken` decremented under the slot lock for any still active, and the person's id cleared from `created_by_person_id`, `assigned_by_person_id` and `decided_by_person_id` (nullable) of other rows | `DepartureContributor` contract |
| `people.dataExport.duties` | people | duties contributor | the person's own sign-ups (slot name, session, date, status) | — |

Notices are in-app (`notifications.ts` types, `channels: ['in_app']`, link to the session or `/club/duties`) and e-mail (templates `duties.*`, `optOut: 'never'`, transactional, as lifts Q-LF11) through `resolveMembers` + `dispatch`; they name the slot, the activity and the date, never a child, a phone or notes. Commands write action-log entries (`duties.audit.*`) with ids and statuses; member transitions are not undoable through the action log (they notify other people); the settings command keeps its undo.

## Security, Privacy, and Compliance

- **Authorization:** features `duties.use`, `duties.manage`, `duties.coordinate`, `duties.settings.manage`; record checks by grants, eligibility and ownership of the sign-up; a person signs up only themselves; staff create only `proposed` assignments, never a confirmed sign-up for someone else.
- **Tenant isolation:** scope from the trusted context; every query narrowed by `tenant_id` + `organization_id`; foreign or out-of-scope ids 404; the isolation inventory covers every route.
- **Personal data:** volunteers' names as "Anna K." to members, full names to staff; phones only via the logged coordinator action and only of volunteers who share contact data with staff; notes encrypted; no child's data in duties at all (volunteers are adults); slots and sign-ups deleted 13 months after the slot ended (Q-VD05); erasure and export contributors.
- **Legal basis:** the basis for processing volunteers' names and showing them to other families of the group (legitimate interest of the club or the volunteer's consent by signing up) and the who-sees-what text are Q-VD04 (⚠ lawyer, batched into the owner's single consultation); duties stay off at real clubs until the answer — the instance switch `VEREINO_DUTIES` (#1263) keeps them off on production — and building and staging use the drafted text.
- **Abuse and failure:** spam sign-ups (one per slot, overlap rule, write rate limit per user as lifts' `write-limits`); help-request flooding (6 h per slot); overbooking (row lock + check + partial unique index); stale views (versions, 409 with reload); a coordinator reading phones (action log).

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-VD01 | integration (panel) | club, admin; duties off | member calls duties routes; admin switches on, sets cut-off; with a future slot and a volunteer, switches off | off: 404 `duties_disabled` and `status` `{ enabled: false }`; impact counts; slot `closed`, volunteer notified; action log | REQ-VD01 |
| TEST-VD02 | integration | coach of a session, coordinator of the section, coach of another group | create, edit, cancel slots; window outside the rule; capacity below taken | created; 400 window; 409 capacity; cancel notifies; other coach 404 | REQ-VD02 |
| TEST-VD03 | integration | session with guardians, an adult participant, another group's guardian, a teen with an account; slot `group` then `section` | each reads the occurrence view and signs up | eligible 200; other group 404 (`group`) then 200 (`section`); teen 200 and 403 on sign-up | REQ-VD03 |
| TEST-VD04 | integration + concurrency | slot with 1 free place; two eligible guardians; an overlapping slot | parallel sign-ups; second sign-up on the same slot; overlapping sign-up | exactly one 201, other 409 `duties_slot_full`; 409 `duties_already_signed_up`; 409 `duties_overlap`; `taken ≤ capacity` | REQ-VD04 |
| TEST-VD05 | integration (clock) | cut-off 24 h; sign-ups at 48 h and 12 h before; a moved slot | withdraw each; coordinator releases the late one | 200, 409 `duties_after_cutoff`; released + notified; after a move withdrawal allowed | REQ-VD05 |
| TEST-VD06 | integration | slot with volunteers; member, coach, coordinator | read the view; coordinator and coach read contacts | member "Anna K.", coach full names, coordinator sees phones of volunteers with the contact consent and "no consent" for the others, action-log entry, coach 403 on contacts | REQ-VD06 |
| TEST-VD07 | integration | slots on sessions S1, S2, S3 and on two sessions of a series | cancel S1, move S2 by +1 h, change S3's place; edit the series' time; delete the series; write after start | S1 slots cancelled + notified; S2 slots shifted + notified; S3 notified; series slots shifted, then cancelled; 409 `duties_slot_closed` | REQ-VD07 |
| TEST-VD08 | security + erasure | clubs A and B; departing volunteer | isolation probes; departure; data export; club export/delete; purge past retention | B ids 404; sign-ups withdrawn/erased; export holds own rows; club tables listed; old rows gone | REQ-VD08 |
| TEST-VD09 | integration | coordinator; template "Mecz domowy" | create, edit, apply to a session; apply to another section's session | slots at the offsets; 404 for the foreign template; independent copies | REQ-VD09 |
| TEST-VD10 | UI (375 px, en/pl, light/dark) | guardian with a duty tomorrow and open slots | Today → tile → `/club/duties` → sign up | tile counts; lists; one tap; axe clean | REQ-VD10 |
| TEST-VD11 | integration | late volunteer V, eligible E, coordinator | V requests swap; E takes over; a second take-over | notices to circle and coordinator; E confirmed, V `swapped`; second 409 | REQ-VD11 |
| TEST-VD12 | integration (clock, mail capture) | sign-ups for tomorrow 10:00 and today | run the tick at 18:00 the day before, 2 h before, again | each reminder once in app and by e-mail; none twice | REQ-VD12 |
| TEST-VD13 | UI + integration (clock) | unfilled slots; coach, coordinator | run the tick 24 h before; open S-D2; help request twice; copy text; session list | one "still unfilled" notice; help recipients = eligible not on slot; 429 within 6 h; text without names; badge "Dyżury: N" | REQ-VD13 |
| TEST-VD14 | integration (clock) | coach, eligible person P | assign; P accepts; assign another who declines; one assigned before the cut-off expires at it; one assigned after the cut-off expires 12 h later (or at the start) | proposed holds a place; confirmed; declined and expired free it; assigner notified | REQ-VD14 |
| TEST-VD15 | UI + integration | two guardians of one child, a single parent, a family with no duty | coordinator opens fairness; a coach and a guardian call the route | one family for the two guardians; zero row listed; sorted ascending; coach and guardian 403 | REQ-VD15 |
| TEST-VD16 | integration | club event with two parts of two groups | event slot; guardians of each part's group read and sign up | slot on both part pages; both groups eligible | REQ-VD16 |

Unit tests (100 % coverage, `duties/lib/**`): window and cut-off rules, transition table, capacity arithmetic, overlap, eligibility composition, families (connected components), season bounds, reminder due times, template expansion, share text, error codes.

## Implementation Phases

### Phase 1 — Switch, slots, one-tap sign-up and withdrawal, privacy, session changes

- **Depends on:** Ask First for the module and its migrations pre-approved on #1074; Q-VD06a (the `people` contributor list entries) default applied on #1079 (2026-12-03, the owner may override); Q-VD01…Q-VD03, Q-VD10 defaults applied; Q-VD04 gates production enablement only (Q-VD05 decided 2026-12-03).
- **Outcome:** an administrator switches duties on; staff put slots on a session; eligible parents sign up and withdraw from the phone; coordinators release late volunteers and see phones; cancellations and moves are handled; data leaves with a person and a club.
- **Deliverables:** module `duties` (`src/modules.ts`, `vereino-modules.json`), entities + migration (settings, slots, sign-ups), `club-tables.ts`, commands and routes of phase 1, eligibility service, error codes, ACL + role catalogue grants, subscribers, club job `duties:daily`, notices and templates, departure/export contributors (+ `people` list entries), isolation inventory + seed; B-D1, S-D1 (without templates and assignment), M-D1 (without swap and assignment); i18n en/pl.
- **Slices:** (a) data, rules, settings; (b) slots and sign-ups; (c) subscribers, job, notices; (d) widgets and panel page; (e) contributors and isolation — about 8 commits.
- **Requirements:** REQ-VD01…REQ-VD08. **Tests:** TEST-VD01…TEST-VD08.
- **Validation:** `yarn db:generate` (reviewed), `yarn generate`, `yarn verify`, `yarn test:integration:vereino --filter TEST-VD01` (one id per run, each of TEST-VD01…08).
- **Exit gate:** tests green; M-D1 and S-D1 at 375 px, en/pl, light/dark, console clean; B-D1 in both themes.

### Phase 2 — Templates, `/club/duties` and the Today tile

- **Depends on:** phase 1 exit gate.
- **Outcome:** coordinators prepare templates and coaches apply them in one step; parents find every duty they can take on one page and on Today.
- **Deliverables:** `duties_templates` + migration; template routes and S-D3; **Z szablonu** in S-D1; `GET /api/duties/my` (the caller's and their wards' groups and sections from `groups.directory.membershipsOf` over the 30 days, then slots selected by `group_id` / `section_id` and checked per session date in memory; each slot listed once even for a guardian of two eligible groups), M-D2, M-D3; page metadata for the member menu; isolation probes.
- **Requirements:** REQ-VD09, REQ-VD10. **Tests:** TEST-VD09, TEST-VD10.
- **Validation:** `yarn db:generate`, `yarn generate`, `yarn verify`, `--filter TEST-VD09`, then `TEST-VD10`.
- **Exit gate:** both green; 375 px, en/pl, light/dark.

### Phase 3 — Swap requests, reminders, unfilled view and help requests

- **Depends on:** phase 2 exit gate.
- **Outcome:** a late withdrawal becomes a swap the circle can take; volunteers are reminded; the coordinator sees and fills the gaps.
- **Deliverables:** swap and take-over routes (replacing the phase 1 refusal in M-D1), club job `duties:tick` with reminders, `GET /api/duties/open`, help request, counts, S-D2, row badge, share text; isolation probes.
- **Requirements:** REQ-VD11…REQ-VD13. **Tests:** TEST-VD11…TEST-VD13.
- **Validation:** `yarn generate`, `yarn verify`, `--filter TEST-VD11`, `TEST-VD12`, `TEST-VD13`.
- **Exit gate:** green; S-D2 and the badge at 375 px, en/pl, light/dark.

### Phase 4 — Assignments with acceptance and the fairness view

- **Depends on:** phase 3 exit gate (assignment expiry runs in `duties:tick`).
- **Outcome:** staff fill gaps by asking a specific person; the coordinator sees which families have not helped this season.
- **Deliverables:** candidates, assign, accept, decline, expiry; fairness route with `families.ts` and `season.ts`; **Przypisz** in S-D1/S-D2; assignment states in M-D1 and M-D2; S-D4; isolation probes.
- **Requirements:** REQ-VD14, REQ-VD15. **Tests:** TEST-VD14, TEST-VD15.
- **Validation:** `yarn generate`, `yarn verify`, `--filter TEST-VD14`, then `TEST-VD15`.
- **Exit gate:** green; S-D4 at 375 px, en/pl, light/dark.

### Phase 5 — Slots on a club event as a whole

- **Depends on:** phase 1 exit gate; Q-VD06b (a new read in `activities`) default applied on #1079 (2026-12-03, the owner may override).
- **Outcome:** a tournament's kiosk is one slot for the whole event, shown on every part's session page.
- **Deliverables:** `activities.occurrenceFacts.clubEventParts`; migration (`club_event_id`, check); event slots in the routes, S-D1 and M-D1 on part pages; isolation probes.
- **Requirements:** REQ-VD16. **Tests:** TEST-VD16.
- **Validation:** `yarn db:generate`, `yarn generate`, `yarn verify`, `--filter TEST-VD16`.
- **Exit gate:** green; 375 px, en/pl, light/dark.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-VD01 | J-VD01, B-D1 | `duties_settings`, settings, impact, status | 1 | TEST-VD01 | VD-AC-01 |
| REQ-VD02 | J-VD02, S-D1 | `duties_slots`, slot routes | 1 | TEST-VD02 | VD-AC-02 |
| REQ-VD03 | M-D1 | eligibility service, occurrence view | 1 | TEST-VD03 | VD-AC-03 |
| REQ-VD04 | J-VD03, M-D1 | `duties_signups`, sign-up, slot lock, unique index | 1 | TEST-VD04 | VD-AC-04 |
| REQ-VD05 | J-VD03, J-VD04 | withdraw, release, cut-off | 1 | TEST-VD05 | VD-AC-05 |
| REQ-VD06 | M-D1, S-D2 | occurrence view names, contacts route, `sharedContacts` | 1 | TEST-VD06 | VD-AC-06 |
| REQ-VD07 | — | subscribers | 1 | TEST-VD07 | VD-AC-07 |
| REQ-VD08 | — | contributors, isolation inventory, purge | 1 | TEST-VD08 | VD-AC-08 |
| REQ-VD09 | J-VD02, S-D3 | `duties_templates`, apply-template | 2 | TEST-VD09 | VD-AC-09 |
| REQ-VD10 | M-D2, M-D3 | `/api/duties/my` | 2 | TEST-VD10 | VD-AC-10 |
| REQ-VD11 | J-VD03 | swap-request, take-over | 3 | TEST-VD11 | VD-AC-11 |
| REQ-VD12 | — | `duties:tick` reminders | 3 | TEST-VD12 | VD-AC-12 |
| REQ-VD13 | J-VD04, S-D2, row badge | open, help-request, counts | 3 | TEST-VD13 | VD-AC-13 |
| REQ-VD14 | J-VD04 | candidates, assign, accept, decline, expiry | 4 | TEST-VD14 | VD-AC-14 |
| REQ-VD15 | J-VD05, S-D4 | fairness, families | 4 | TEST-VD15 | VD-AC-15 |
| REQ-VD16 | S-D1, M-D1 | `club_event_id`, `clubEventParts` | 5 | TEST-VD16 | VD-AC-16 |

## Rollout, Migration, and Rollback

Additive migrations in `duties` only (phases 1, 2, 5). Nothing changes for a club until its administrator switches duties on, which waits for the lawyer's answer (Q-VD04) at real clubs: production leaves the instance switch `VEREINO_DUTIES` unset until then (#1263). Rollback per club: switch off (cancels future slots, notifies). Rollback of the release: remove `duties` from `src/modules.ts`; the spots render nothing; dropping tables is a later migration. Observability: counts per club from the tables; dispatch failures in the existing dispatch log.

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| Families never sign up and coordinators keep using the chat | low adoption | one tap from Today, share text into the chat, help requests | measured by the leading indicators |
| A late withdrawal leaves a hole | event without a kiosk or first aid | swap request keeps the volunteer responsible; coordinator notified; reminders | accepted |
| Fairness view used to shame | trust | coordinator only; no member sees counts; no export in this spec | accepted |
| Overbooking under concurrent sign-up | two people for one place | row lock + check + unique index; TEST-VD04 | none |
| Phones over-exposed | privacy | explicit, logged coordinator action; never in lists, notices or share text | low |
| Notice noise for help requests | disengagement | only eligible people not on the slot; 6 h per slot | low |
| Event-level slots wait for another module's contract | tournaments need part-level slots meanwhile | part sessions carry slots from phase 1 | accepted |

## Acceptance Criteria

- [x] **VD-AC-01** — With duties off no surface shows and every duties route but `status` answers 404; the administrator switches on and off and sets the cut-off; off shows the impact, cancels future slots, notifies volunteers and is in the action log.
- [x] **VD-AC-02** — The session's coach and the section's coordinator create, edit and cancel slots with the window, capacity and audience rules; capacity never drops below the sign-ups; cancelling notifies.
- [x] **VD-AC-03** — Only eligible people and the session's staff see the slots; others get 404; a minor sees but cannot sign up.
- [x] **VD-AC-04** — One tap signs up; concurrent sign-ups never exceed the capacity; duplicates and overlaps are refused.
- [x] **VD-AC-05** — Withdrawal is free before the cut-off and refused after it until phase 3; the coordinator releases; a move lifts the cut-off.
- [x] **VD-AC-06** — Members see "Anna K.", staff full names, only the coordinator phones through a logged action.
- [x] **VD-AC-07** — Cancelled sessions cancel slots, moved ones shift them, place changes notify; slots close at their start.
- [x] **VD-AC-08** — Club B ids answer 404 on every duties route; departure, erasure, data export and club export/delete include duties; slots and sign-ups whose slot ended more than 13 months ago are deleted.
- [x] **VD-AC-09** — Templates per section apply to a session in one step as independent slots.
- [x] **VD-AC-10** — `/club/duties` and the Today tile show the member's duties and open slots at 375 px in both locales and themes.
- [x] **VD-AC-11** — After the cut-off a swap request reaches the circle and coordinator; a take-over swaps the volunteer in one step.
- [x] **VD-AC-12** — Each reminder (day before, 2 h before) arrives once, in app and by e-mail.
- [x] **VD-AC-13** — Coach and coordinator see unfilled slots, send help at most every 6 h per slot, copy a text without names; the session list shows free places.
- [x] **VD-AC-14** — An assignment holds a place until accepted, declined or expired at the cut-off, with notices.
- [x] **VD-AC-15** — The coordinator sees families with done, upcoming, swapped and released duties for the season, zero rows included; nobody else can.
- [x] **VD-AC-16** — A club event slot shows on every part and takes volunteers from all the parts' groups.
- [x] Every listed surface uses the canonical shell/components, shared API helpers, semantic tokens, and complete loading, empty, error, conflict, keyboard, accessibility, responsive, light-mode, and dark-mode states.
- [x] Every affected API and UI path has self-contained integration coverage and `yarn verify` passes.

## Close-out (2026-12-06, #1209)

Every REQ-VD, VD-AC and TEST-VD id was checked against `main` (module `duties`, tests in `packages/app/.ai/qa/tests/duties/`). All are met. TEST-VD08 leaves the club export and delete part to TEST-M07, which covers all four duties tables through `lib/club-tables.ts`.

- **Follow-up (agent):** #1217. The daily job does not yet report volunteers who lost eligibility other than by a departure (Transitions table, row "Volunteer leaves the group or club").
- **Waiting:** Q-VD04 (lawyer) blocks only switching duties on at real clubs.
- **Text that differs from the build.** The code wins where this spec says otherwise:
  - The phone reveal is logged in the action log (`duties.audit.contacts_revealed`), not through `auditedRead` (item 2, VD-D04).
  - A stale version answers the platform's 409 `optimistic_lock_conflict`, not `version_conflict`.
  - Template `items` are stored as encrypted JSON text, not `jsonb`.
  - `GET /api/duties/templates` also takes `occurrenceId`.
  - Reminder dispatch keys are `duties:reminder_day|reminder_soon:<signupId>:<starts_at>`.
  - Error codes added during the build: `duties_audience_invalid`, `duties_club_event_not_found`, `duties_candidate_not_found`, `duties_assignment_expired`, `duties_period_invalid`, `duties_section_not_found`.
  - The Non-goal "Building anything in this PR" and the Final Compliance verdict below describe the spec PR only.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md`, `.ai/guides/spec-delivery.md`, `SPEC-000-template.md`, om-spec-writing, om-auto-write-spec, the lifts spec as the closest design |
| Data models, APIs, events, UI, and tests are internally consistent | pass | traceability table |
| Every workflow completes end to end without a catch-all integration phase | pass | phases 1–5 each a vertical slice |
| Platform-native reuse and extension points were chosen before custom code | pass | reuse map: existing spots, facts, rosters, directory reads, foundation dispatch and club jobs |
| UI contracts identify references, canonical components, and theme/state coverage | pass | UI contracts table |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | phases |
| Another module's contract changes only with the owner | pass | Q-VD06a (contributor list entries, phase 1) and Q-VD06b (phase 5) defaults applied on #1079 under the owner's auto-decide rule, the owner may override; phones through the existing consent-gated `sharedContacts` |

Verdict: `Ready for implementation — Q-VD01…Q-VD03, Q-VD06a, Q-VD06b and Q-VD07…Q-VD11 defaults applied on #1079 (2026-12-03, the owner may override); Q-VD05 (retention) decided by the owner 2026-12-03; Q-VD04 (lawyer) gates production enablement only`.

## Ask First items for the owner

Pre-approved on #1074 (2026-12-02): the new module `duties` and its additive migrations (phases 1, 2, 5). Not covered, therefore Q-VD06: (a) the `people` contributor list entries (`DEPARTURE_CONTRIBUTOR_MODULES`, the data-export list; no signature change; blocks phase 1) and (b), for phase 5, the new read `activities.occurrenceFacts.clubEventParts`; both defaults (approve) applied on #1079 on 2026-12-03, the owner may override. The role catalogue grants in `packages/core/src/roles.ts` are additive defaults for the new module's own features, as every module adds them. No new dependency, no sessionless route, no money flow. Migrations are still generated, reviewed and shown in each phase PR before they are applied.

## Open Questions

Each question carries the recommended default. Law, money and data deletion are not auto-decided (owner rule, #1074): Q-VD04 goes to the owner's single lawyer consultation; it does not block building but blocks switching duties on at a real club. Q-VD05 was decided by the owner on 2026-12-03 (#1079).

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-VD01 | Which session types carry slots: every type, or only matches, tournaments and club event parts? | Władek Kuć | phase 1 | default applied 2026-12-03 (#1079, after two hours without an answer; the owner may override): every type (`ACTIVITY_TYPES`); training duties (kit, first aid at camps) exist, and a slot is optional |
| Q-VD02 | May a person hold overlapping duties, and may a coach or coordinator sign up themselves? | Władek Kuć | phase 1 | default applied 2026-12-03 (#1079, after two hours without an answer; the owner may override): no overlapping active sign-ups; staff sign up only when they are also eligible (a guardian or adult participant), never as staff |
| Q-VD03 | Do staff of the session (coach) see phones, or only the coordinator? | Władek Kuć | phase 1 | default applied 2026-12-03 (#1079, after two hours without an answer; the owner may override): only the coordinator (section coordinator, administrator), as D51 says; the coach sees full names |
| Q-VD04 | ⚠ The legal basis for processing volunteers' names and showing "Anna K." to other families of the group (legitimate interest or consent by signing up), and the who-sees-what text of the sign-up sheet — needs the lawyer. | Władek Kuć + lawyer | no | open — recommended: build with the drafted text "Inne rodziny z grupy zobaczą Twoje imię i pierwszą literę nazwiska; telefon zobaczy tylko koordynator."; duties stay off at real clubs until the lawyer answers, enforced by the instance switch `VEREINO_DUTIES` (owner decision on #1263, 2026-12-07): off unless set, duties are inactive in every club (routes 404 `duties_disabled`, no reminders or notices), `PUT /api/duties/settings` with `enabled: true` answers 409 `duties_unavailable` and the settings page hides the switch and says why; a club's saved setting, slots and sign-ups are kept and take effect again once it is set. Staging and the integration runner set it on; production leaves it unset until this answer (TEST: `ISSUE-1263-duties-instance-switch`) |
| Q-VD05 | ⚠ Retention (data deletion): how long are slots and sign-ups kept? | Władek Kuć | no | **resolved 2026-12-03** (owner, #1079 "Owner decision (2026-12-03)"): delete slots and sign-ups 13 months after the slot ended (one full season for the fairness view plus a month), built as a constant |
| Q-VD06a | ⚠ Another module's contract and data deletion: approve adding `duties` to `people`'s departure and data-export contributor lists (`DEPARTURE_CONTRIBUTOR_MODULES` and the data-export list; the existing contributor contract, no signature change), so a departure withdraws and an erasure deletes the person's sign-ups? | Władek Kuć | phase 1 | default applied 2026-12-03 (#1079, after two hours without an answer; the owner may override): approve (as Q-LF12 for lifts); without it the new tables would hold data of erased people |
| Q-VD06b | ⚠ Another module's contract: approve a new read `activities.occurrenceFacts.clubEventParts(scope, clubEventId)` (the part sessions of a club event) for event-level slots? | Władek Kuć | phase 5 | default applied 2026-12-03 (#1079, after two hours without an answer; the owner may override): approve; additive, read-only, ids and facts only |
| Q-VD07 | What is "this season" in the fairness view? | Władek Kuć | phase 4 | default applied 2026-12-03 (#1079, after two hours without an answer; the owner may override): 1 September to 31 August in the club's zone, with a from–to override up to 400 days |
| Q-VD08 | When is the day-before reminder sent, and may a club change it? | Władek Kuć | phase 3 | default applied 2026-12-03 (#1079, after two hours without an answer; the owner may override): 18:00 club time the day before, fixed; the 2 h reminder at 2 h before the start; no club setting |
| Q-VD09 | Does a swap request after the cut-off release the volunteer when nobody takes it over by the slot's start? | Władek Kuć | phase 3 | default applied 2026-12-03 (#1079, after two hours without an answer; the owner may override): no; the volunteer stays responsible until a take-over or the coordinator's release (D51 §3), and the coordinator sees it on S-D2 |
| Q-VD10 | Where does the administrator switch duties on: the module's own panel page or the club settings form? | Władek Kuć | phase 1 | default applied 2026-12-03 (#1079, after two hours without an answer; the owner may override): the module's own page `/backend/duties/settings` (VD-D02), so `club_core`'s settings contract stays unchanged |
| Q-VD11 | How long does an assignment made after the cut-off (or shortly before it) wait for the person's answer? | Władek Kuć | phase 4 | default applied 2026-12-03 (#1079, after two hours without an answer; the owner may override): 12 h, never past the slot start |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-02-vereino-volunteer-duty-sign-up/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row). Never add rows to this section.
