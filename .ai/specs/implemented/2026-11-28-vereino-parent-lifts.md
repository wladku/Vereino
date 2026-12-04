# Parent lifts to sessions: offers, requests, two-sided acceptance and the coach's transport view

**Date**: 2026-11-28
**Status**: Implemented (2026-11-29, #923) — Q-LF01…Q-LF03 and Q-LF05…Q-LF12 decided by default 2026-11-28 (`## Default applied` on #919, owner's rule of 2026-11-26); Q-LF04 open, blocks only switching lifts on at a real club

> Related: #919 (this story, E32-S01), epic #918, decision D46 (`research/decisions/D-046-parent-lifts-to-sessions.md`, PR #917), the brief rows A09 (guardians arrange lifts and want to see who is called up), D09 (announcements with a "share to group" text, no messenger integration: Vereino works alongside the group chat), R15 (`showCalledUpChildren`, D-022), DD-29 (name as "Anna K."), DD-39 (guardians' contacts), DD-40 (member agent channel), D-034 (club B ids answer 404), D29 (phone first). Reused: `activities.occurrenceFacts` (`activities/services/occurrence-facts.ts`), the group roster (`groups.directory.rosterOn`), `people.personDirectory` (`activeGuardians`, `findUserIds`), the self consents of `people` (`people/lib/member-rules.ts` `SELF_CONSENT_KINDS`, `people/commands/self.ts`), `publicPersonName` (`people/lib/member-rules.ts`), the club settings command `club_core.settings.update` (`club_core/commands/settings.ts`) with its form `club_core/components/ClubSettingsForm.tsx`, the foundation dispatch (`foundation/services/dispatch.ts`, in-app + e-mail), the club jobs (`declareClubJobs`, `clubJobWorker`), the departure and data-export contributors (`people/services/departure.ts`, `people/services/data-export.ts`), `registerClubDataContributor`, the session page `activities/components/club/ClubSessionPage.tsx` and its staff spot `vereino:club:occurrence:sections`, the Today page spot `vereino:club:today:sections` (`people/components/club/ClubTodayPage.tsx`). Identifiers: decisions `LF-D01…`, requirements `REQ-LF01…`, tests `TEST-LF01…`, acceptance `LF-AC-01…`, questions `Q-LF01…`.

## TLDR

Guardians already arrange lifts to trainings, matches and tournaments in the group chat, which cannot show free seats or which children still have no transport (A09, D46). This spec adds a new module `lifts` that a club administrator switches on for the whole club ("Przewozy rodziców", off by default). Each guardian then joins with a self consent ("Biorę udział w przewozach"). Per session and direction, a driver (a consenting guardian, or the session's coach or assistant) offers 1–8 seats with a general pickup place, and a guardian asks for a seat for one or more of their children, either to one offer or openly to the session's circle. A lift exists only after two-sided acceptance, so no child rides without their guardian's acceptance; seats never overbook and a child has at most one lift per session and direction. Phone numbers appear only to the two sides of an agreed lift. A coach and the section coordinator see a Transport tab with cars, passengers and present children without a lift. Vereino works alongside the group chat (D09): it offers a summary to paste there, and has no chat of its own. The spec makes A09's need concrete.

## Problem Statement

- Two guardians interviewed on 2026-10-23 arrange lifts with other families in the group chat and value it; one wants to see who else is called up; three families rotate driving to training (A09). A parent interview reported on 2026-11-28 raised the same need for trainings, matches and tournaments, in both directions (D46).
- In the chat, free seats and the children who still have no transport are lost between messages; a coach on match day counts cars by asking in the chat. The owner adds that coaches sometimes drive children to away trips themselves.
- Vereino today knows each session's group, roster, staff, place, time, cancellation and move, and each family's guardianships, but nothing about lifts. A09 also warns that showing other children raises data-minimisation and consent questions, so the feature must be opt-in per club and per family and must keep children's data to the minimum.
- What must not get worse: arranging lifts in the group chat (D09). Vereino does not replace the chat and offers no messaging of its own.

## Overview and Success Measures

- **Primary outcome:** at a pilot club with lifts on, the share of the circle's present children on away matches and tournaments with an agreed lift in Vereino within the first month (no threshold set by the owner; measured from agreed lifts against present attendance; D46 revisits after the first month).
- **Leading indicators:** number of families that turned on `joinLifts` per club; offers and requests per session; share of requests that end agreed; time from request to agreement; the "Bez transportu" count at session start.
- **Baseline:** unknown — lifts are arranged only in the group chat today. Measurement plan: the counts above from the `lifts` tables and the audit log, aggregated without names.
- **Market / product reference:** Spond and TeamSnap offer carpool sign-ups on an event (driver lists seats, parents claim them, visible to the whole team). Heja and the group chat rely on free text. Adopted: seats per event and direction, a driver list on the event, a share text. Rejected: open claim of a seat without the driver's acceptance and team-wide visibility of names and phones — D46 needs two-sided acceptance and phones only after agreement because a child is involved. Rejected: fuel-cost splitting, live location and in-app chat (out of scope).

## Goals

- **REQ-LF01** — A club administrator switches lifts on and off for the whole club in the panel (B-P1); while off, nobody sees anything of lifts and every lifts route refuses; switching off closes open offers and requests and notifies both sides of future agreed lifts, after a confirmation naming how many families it affects; the change is in the audit log.
- **REQ-LF02** — Each guardian turns on the self consent `joinLifts` in the profile (M-P6), with a short text on who sees what; adult participants consent for themselves; without it a person neither sees lifts nor is seen.
- **REQ-LF03** — A driver offers seats on a session (direction to, from or both; 1–8 seats; a general pickup place up to 80 characters; a pickup time; a note up to 200 characters), edits it (seats only down to seats taken) and withdraws it; withdrawing returns its passengers' requests to open.
- **REQ-LF04** — A guardian asks for a seat for one or more of their children who take part in the session (direction, pickup place, a message up to 200 characters), addressed to one offer or open to the circle; an adult participant asks for themselves; the requester withdraws it.
- **REQ-LF05** — A lift is agreed only when the driver accepts a request to their offer, or the guardian accepts a driver's proposal ("Mogę zabrać") to an open request; either may decline; no child is placed in a car without the guardian's acceptance; seats taken never exceed seats offered and a child has at most one active request or lift per session and direction, under concurrent use.
- **REQ-LF06** — The circle of a session is the consenting guardians and adult participants of its group's participants plus the session's staff; for matches and tournaments it is the whole group, read through a contract that a later call-up feature narrows; before agreement the circle sees only the child's first name and last-name initial and the driver's or requester's name; phone numbers only to the two sides of an agreed lift.
- **REQ-LF07** — Offers and requests close at the session start; a cancelled session cancels its lifts; a moved session marks its agreed lifts "Termin się zmienił, potwierdź" until both sides confirm; both sides are notified; lift data is deleted 30 days after the session.
- **REQ-LF08** — Guardians, adult participants and the session's staff see on the session page (M-P1) free seats per direction, offers, open requests and their own lift, offer or ask through the sheets (M-P2), see their agreed lift with the other side's phone and **Zadzwoń** (M-P3), and copy a summary for the group chat.
- **REQ-LF09** — The Today page (M-P4) shows a tile with the next lift and the decisions waiting for the user.
- **REQ-LF10** — The two sides receive in-app and e-mail notifications: the driver a new request; the guardian an acceptance, a decline or a proposal; both a withdrawal, a cancellation or a moved session; a new open request goes to the session's staff and to drivers with an open offer in that direction only.
- **REQ-LF11** — Guardians, adult participants and staff acknowledge a private-arrangement notice once before their first offer or request.
- **REQ-LF12** — A teenager with an account sees their own agreed lift (driver, place, time) and cannot offer, ask, accept or decline.
- **REQ-LF13** — The lifts data of a departing or erased person is erased, is part of the person's data export, and is part of the club export and deletion; cross-club access answers like an unknown id.
- **REQ-LF14** — The session's coach and assistants and the section coordinator see a Transport tab on the session (M-P5): cars with their passengers, present children without a lift per direction, open requests, no phone numbers.
- **REQ-LF15** — The staff session list shows a "Bez transportu" count per upcoming session with lifts on.

## Non-goals

- Building anything in this PR (design only).
- Coach-selected call-ups (a separate spec); lifts read "who is called up" through a contract so that spec can narrow the circle (LF-D05).
- Standing lifts across a series of sessions, reading lifts through the member agent channel (DD-40) — phase 3, each needing its own spec revision.
- Fuel-cost sharing or payments between parents, insurance, live car tracking, a chat in the app, club-organised transport (a club bus).
- A driver's car, plate or licence data; children's seats or booster requirements (the note carries them if a family wants).

## Proposed Solution

1. **Club switch** — `club_core_club_settings.lifts_enabled` (boolean, default `false`) edited only by `club_core.manage` through the existing `club_core.settings.update` command (B-P1, the club settings form). Every lifts route checks it first and answers 404 `lifts_disabled` while off; every lifts widget renders nothing; the profile consent is hidden. Turning it off: the form first calls `GET /api/lifts/impact` and shows "This closes N open offers and requests and cancels M agreed lifts of K families. Both sides are notified." On save, `club_core` emits its existing `club_core.settings.updated`; the `lifts` subscriber reads the current setting and, when lifts are off and anything is still open, closes every open offer and request, cancels every future agreed lift and notifies both sides (post-commit, idempotent). Because it reads the current value instead of a transition, an action-log undo that turns lifts off cleans up the same way, and the daily `lifts` job repeats the same reconciliation so nothing stays open while lifts are off. Undo that turns lifts back on does not reopen what was closed (LF-D08).
2. **Family consent** — a fourth self consent `joinLifts` on `people_persons` (`join_lifts_at`, like `share_contact_with_coaches`), turned on in `/club/profile` (M-P6) by a guardian or an adult participant for themselves, with a club-editable wording (`CONSENT_TEXT_KEYS`). It is a consent of the person, not per child: a guardian who joins takes part for all their wards. Withdrawing it ends the person's participation: `people` emits `people.persons.self_consent_withdrawn` `{ personId, kind }` and `lifts` withdraws their open offers and requests and ends their future agreed lifts with a notice to the other side.
3. **Offers** — `lifts_offers`, one row per session and direction; "both" in the sheet creates two rows in one command, each with its own seats. The driver is the caller's own person: a consenting guardian or adult participant in the circle, or a coach or assistant of the session (LF-D03). Seats 1–8; `seats_taken` is kept in the row with a database check `seats_taken <= seats`. The pickup place is free text up to 80 characters, prefilled with the session's place for "from"; the sheet says "a general place, never a home address" (no validation can enforce that). Editing seats below `seats_taken` answers 409 `lifts_seats_below_taken`. Withdrawing sets the offer `withdrawn` and returns each agreed or addressed request on it to `open` (circle) with a notice to the guardian.
4. **Requests** — `lifts_requests` (one guardian, one session, one direction, optional target `offer_id`) with `lifts_request_children` (the guardian's wards who are on the session's roster; for an adult participant the person themselves). A partial unique index on `(organization_id, occurrence_id, direction, passenger_person_id) where active` enforces one active request or lift per child, session and direction (`active` = status `open`, `proposed` or `agreed`).
5. **Acceptance** — request statuses: `open` → (`proposed` →) `agreed` | `withdrawn` | `closed` | `cancelled`; an `open` request has an audience: `offer` (seen only by that driver), `circle` (seen by the circle) or `returned` (seen only by the requester's family). An addressed request is open to one driver: the driver accepts (agreed) or declines; a decline, a driver ending an agreed lift and the withdrawal of the offer return the request to `open` with audience `returned` (LF-D09): the guardian is notified and chooses **Wyślij do innego kierowcy**, **Wyślij do wszystkich** or **Wycofaj** — nothing is published to the circle without the guardian's choice. An open circle request gets "Mogę zabrać" from a driver with an offer in that direction (the sheet creates one if they have none, Q-LF06): status `proposed` with `proposed_offer_id`; the guardian accepts (agreed) or declines (back to `open`, audience `circle`). A request is accepted whole: every passenger needs a free seat, else 409 `lifts_seats_full` (the sheets list only offers with enough free seats for the chosen children). Accepting locks the offer row (`SELECT … FOR UPDATE`) in the command's transaction, checks free seats and the child's uniqueness, then increments `seats_taken` with a targeted update that leaves the offer's `updated_at` alone (the version covers only the driver-editable fields, so an acceptance never makes the driver's next edit conflict); the check constraint and the unique index are the database backstop (409 `lifts_seats_full`, 409 `lifts_passenger_taken`).
6. **Circle and visibility** — the *eligible* people of a session are the active guardians of its minor participants, its adult participants and its staff; an eligible person without `joinLifts` sees only the consent prompt (no lifts data) and is invisible to others; anyone not eligible gets 404. The circle is computed per session, never stored: the session's group roster on its date (`groups.directory.rosterOn` through the `lifts.calledUp` seam, LF-D05), their active guardians who consented (`joinLifts`), adult participants who consented, and the session's staff (assigned coach, the group's coaches and assistants). The section coordinator sees the Transport tab, not the circle's view. Names before agreement: "Anna K." for a child (`publicPersonName`), the driver's or requester's display name. Phones: only in `GET /api/lifts/my` and the occurrence view's `myLifts`, for the counterpart of an agreed lift, through a new `people.personDirectory.phonesOf(scope, personIds)` read; the first reveal of a counterpart's phone per lift and viewer is written to the action log (`lifts.audit.phone_revealed`, ids only), as `sharedContacts` audits a coach's contact reads.
7. **Session changes** — the session's `startAt` closes the session for lifts lazily: every write answers 409 `lifts_session_closed` and the views show "Zamknięte". `activities.occurrence.cancelled` → every offer and request of the session `cancelled`, both sides notified. `activities.occurrence.updated` with a `time` or `place` change → every agreed lift flagged `needs_confirmation` with both `driver_confirmed_at` and `guardian_confirmed_at` cleared; each side confirms or ends the lift; both sides notified. A daily club job deletes the rows of sessions that ended more than 30 days ago.
8. **Screens** — member UI (Tailwind, `@vereino/ui`, phone first, D29): M-P1 section on `/club/occurrences/[id]` through a new member spot, M-P2 sheets, M-P3 my lift, M-P4 Today tile, M-P5 Transport tab through the existing staff spot, M-P6 consent in the profile; B-P1 a field in the club settings form. The "Copy a summary for the group chat" button builds a text in the browser from the M-P1 data (D09 share-text pattern).
9. **Notifications** — through the foundation dispatch (in-app + e-mail templates of `lifts`), each with an idempotency key `lifts:<event>:<requestId|offerId>:<version>`.
10. **Private-arrangement notice** — the first offer, request, proposal or acceptance of a person asks them to acknowledge a short notice (text per club locale; the wording and the legal basis are Q-LF04, ⚠ lawyer). The acknowledgement is stored per person with the notice version; a new version asks again.

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| LF-D01 A new module `lifts` | lifts own their invariants (seats, one lift per child) and lifecycle, read session, roster and family facts through contracts, and can be switched off without touching `activities` | add the tables to `activities` | `activities` would carry family-to-family data and consents it does not own; a later removal or Enterprise split is harder |
| LF-D02 Circle computed, not stored | the roster, guardianships, consents and staff change; a stored circle goes stale and needs its own sync | a `lifts_circle_members` table filled on session generation | stale data, a second source of truth |
| LF-D03 Staff drive as themselves | coaches drive in practice (the owner); a coach or assistant of the session offers without `joinLifts`, acknowledges the notice that their phone goes to the agreed families | require `joinLifts` from staff too | staff are not guardians in `people` consent terms; Q-LF05 asks the owner |
| LF-D04 Seats in the offer row, locked on acceptance, check constraint + partial unique index | prevents overbooking and double lifts under concurrent acceptance with one row lock, and the database refuses anything the code misses | count passengers on read; optimistic lock only | a count-then-insert race overbooks; an `updated_at` conflict would refuse unrelated edits (so seat counting does not bump the version) |
| LF-D05 "Who is called up" through an optional DI seam `lifts.calledUp` | D46: matches and tournaments use the whole group until call-ups exist; a call-up module registers the seam and narrows the circle without changing `lifts` | read the roster directly | the call-up spec would have to edit `lifts` |
| LF-D06 Phones only through a new `people.personDirectory.phonesOf` read for the two sides of an agreed lift | keeps phones in `people`, encrypted; the agreed lift is the authorisation | copy the phone into the lift row | duplicates encrypted personal data and goes stale |
| LF-D07 Lazy close at session start | no job needed; every write compares `now` with `startAt` | a job closing offers at start | a minute-level job per club for a check that costs one comparison |
| LF-D08 Switching off closes, switching on does not reopen | closing notifies families; silently reopening after an undo would surprise them | reopen on undo | confusing, and the notices were already sent |
| LF-D09 A request the driver declines or drops returns to the guardian (`open`, audience `returned`), who chooses another driver, everyone, or withdrawal | the guardian still needs a seat and need not retype; the child's name and place are not published to the circle without the guardian's choice | publish it to the circle automatically; end the request | automatic publishing shares a child's data without the guardian's choice; ending it costs the family a retype |
| LF-D10 The chat summary is built in the browser, no names of children | D09 share text; data minimisation (A09) | server-rendered text with children's names | a group chat is outside the club's control |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Lifts on | `club_core_club_settings.lifts_enabled = true` | `club_core` | every lifts route 404 `lifts_disabled`; widgets render nothing |
| Session | an `activities` occurrence (`OccurrenceFact`): group, section, `type`, `status`, `startAt`, `endAt`, `placeLabel`, coach | `activities` | unknown or other-club id: 404 |
| Open session | `status = 'planned'` and `now < startAt` | `activities` facts | writes 409 `lifts_session_closed` |
| Direction | `to` (to the session) or `from` (back home); "both" exists only in the offer sheet and creates two offers | `lifts` | — |
| Participant | a person with a `participant` membership in the session's group on its date, narrowed by `lifts.calledUp` when registered | `groups` roster | — |
| Staff of the session | the occurrence's `coachPersonId` and the group's `coach` and `assistant` memberships on the session date | `activities`, `groups` | — |
| Consenting person | `people_persons.join_lifts_at` is set | `people` | 403 `lifts_consent_required` on writes; reads show the consent prompt |
| Eligible | active guardians of the session's minor participants + its adult participants + the session's staff | computed in `lifts/services/circle.ts` | not eligible: the session reads as unknown (404) |
| Circle | the eligible people who consented (`joinLifts`), plus the staff | computed in `lifts/services/circle.ts` | eligible without consent: 200 with the consent prompt and no lifts data; writes 403 `lifts_consent_required` |
| Driver | the person of an offer: a consenting member of the circle or a staff member of the session | `lifts_offers.driver_person_id` | 404 `lifts_not_in_circle` |
| Offer | seats for one session and direction; statuses `open`, `withdrawn`, `closed` (switch off), `cancelled` (session cancelled); an offer stays visible as "Zamknięte" after start | `lifts_offers` | — |
| Seats | `1 ≤ seats ≤ 8`; `0 ≤ seats_taken ≤ seats`; free = `seats − seats_taken`; `seats_taken` counts children of agreed requests | `lifts_offers` | 409 `lifts_seats_full`, 409 `lifts_seats_below_taken` |
| Request | one requester (a guardian, or an adult participant for themselves), one session, one direction, 1..n passengers, optional target offer | `lifts_requests`, `lifts_request_children` | — |
| Request status | `open` (audience `offer`: waiting for that driver; `circle`: waiting for a proposal; `returned`: declined or dropped by a driver, waiting for the guardian's choice), `proposed` (a driver proposed, waiting for the guardian), `agreed`, `withdrawn` (by the requester), `closed` (switch off or consent withdrawn), `cancelled` (session cancelled) | `lifts_requests` | invalid transition 409 `lifts_invalid_transition` |
| Lift | a request in status `agreed` with `offer_id` set | `lifts_requests` | — |
| One lift per child | at most one `open`, `proposed` or `agreed` request per (session, direction, passenger) | partial unique index | 409 `lifts_passenger_taken` |
| Needs confirmation | an agreed lift whose session moved after agreement; `needs_confirmation = true` until both sides confirm | `lifts_requests` | the lift stays agreed; neither side is forced |
| Notice acknowledged | a row in `lifts_notice_acknowledgements` for the person and the current notice version | `lifts` | 409 `lifts_notice_required` on the first write |
| Retention | rows of sessions with `endAt < now − 30 days` are deleted daily | `lifts` club job | idempotent |
| Pickup place | free text, 1–80 characters, trimmed, on offers and requests; never a home address (stated in both sheets, not validated) | `lifts` | 400 |
| Note / message | free text, 0–200 characters | `lifts` | 400 |
| Pickup time | a time of day on the session date (club zone); for `to` before `startAt`, for `from` at or after `endAt − 30 min` | `lifts` | 400 `lifts_pickup_time_invalid` |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Club administrator | switch lifts on/off, see the impact | own club | `club_core.manage` |
| Section coordinator | see the Transport tab and counts | coordinator grant `sectionId` | `lifts.transport.view` |
| Coach / assistant of the session | everything a driver does on that session; Transport tab and counts | coach grant `groupId` / `occurrenceId` | `lifts.use`, `lifts.transport.view` |
| Guardian (consenting) | see the circle view of their wards' sessions; offer; ask for their wards; accept/decline; see their agreed lifts with the counterpart's phone | guardian grant (wards) ∩ circle | `lifts.use` |
| Adult participant (consenting) | as a guardian, for themselves | `self` grant ∩ circle | `lifts.use` |
| Minor participant with an account (teen) | see their own agreed lift: driver's name, place, time (Q-LF07) | `self` grant | `lifts.use` (writes refuse 403 `lifts_minor_read_only`) |
| Anyone else | nothing | — | 403 without the feature, 404 outside scope |

`lifts.use` is granted to the `member` and `coach` roles (`packages/core/src/roles.ts`), `lifts.transport.view` to `coach` and `coordinator` (the session page renders the staff spot only for a coach or coordinator reader, `ClubSessionPage.tsx`), through role defaults and the setup sync. Scope comes from `commandContextForRequest` / `trustedScopeOf`; no system-scope operation is added. Record-level checks are scope grants (`authorizeScoped`) plus the circle and the lifts-on check, never role names.

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Offers, requests, lifts, notice acknowledgements | app-own | `lifts` (new, Q-LF01) | own entities | the new invariant |
| Session facts, cancel and move | reuse | `activities` | `activities.occurrenceFacts` (DI), events `activities.occurrence.cancelled` / `.updated` | existing contract |
| Declared presence for the Transport tab | extend (additive) | `activities` | new method `occurrenceFacts.declaredPresent(scope, occurrenceId)` → person ids with `declared = yes` or `actual = present` | no attendance table read across modules |
| Member section on the session page | extend (additive) | `activities` | new injection spot `vereino:club:occurrence:member-sections` (all `as` views); the staff spot `vereino:club:occurrence:sections` hosts M-P5 | today the only spot renders for staff only |
| "Bez transportu" count on the staff session list | extend (additive) | `activities` | new injection spot `vereino:club:sessions:row-badges` with `{ occurrenceId }` | the list belongs to `activities` |
| Roster | reuse | `groups` | `groups.directory.rosterOn` behind `lifts.calledUp` | — |
| Guardianships, names | reuse | `people` | `people.personDirectory.activeGuardians`, `findPersons`, `findUserIds` | — |
| Self consent `joinLifts` | extend | `people` | `SELF_CONSENT_KINDS`, column, `/api/people/me`, profile switch, `CONSENT_TEXT_KEYS` | the existing consent mechanism |
| Consent withdrawn | extend (additive) | `people` | new event `people.persons.self_consent_withdrawn` | lifts reacts post-commit |
| Phones | extend (additive) | `people` | new `people.personDirectory.phonesOf(scope, personIds)` | phones stay encrypted in `people` |
| Club switch | extend | `club_core` | `lifts_enabled` column, `clubCoreSettings.get`, settings form field, existing event `club_core.settings.updated` | settings and their audit exist |
| Notifications | reuse | `foundation` dispatch, platform notifications | `dispatch.enqueue` + `publish`, `registerEmailTemplate` | in-app + e-mail exist |
| Retention job | reuse | `foundation` club jobs | `declareClubJobs`, `clubJobWorker` | — |
| Erasure, data export, club export/delete | reuse | `people`, `foundation` | `people.departure.lifts`, `people.dataExport.lifts`, `registerClubDataContributor` | closed lists gain `lifts` |
| Audit | reuse | platform action log | command `buildLog` | — |

## Architecture and Data Flow

```text
B-P1 club settings form -> GET /api/lifts/impact -> confirm -> club_core.settings.update (lifts_enabled=false)
     -> action log; event club_core.settings.updated -> lifts subscriber (lifts now off?): close + notify (dispatch)
M-P6 /club/profile -> PUT /api/people/me { joinLifts } -> people.persons.update_self -> people_persons.join_lifts_at
     (withdrawn) -> event people.persons.self_consent_withdrawn -> lifts subscriber: withdraw/end + notify
M-P1 /club/occurrences/[id] (member spot) -> GET /api/lifts/occurrences/{id}
     -> lifts circle (occurrenceFacts, lifts.calledUp -> groups roster, personDirectory, consents, staff)
M-P2 sheets -> POST /api/lifts/offers | /requests | /requests/{id}/{accept|decline|propose|accept-proposal|decline-proposal|withdraw|confirm}
     -> lifts commands (row lock on the offer) -> lifts_offers / lifts_requests / lifts_request_children
     -> lifts.* events -> notifications subscriber -> foundation dispatch (in-app + e-mail)
activities.occurrence.cancelled | .updated(change: time|place) -> lifts subscribers -> cancel / flag + notify
club job lifts.purge (daily) -> lifts.purge_expired -> delete rows of sessions ended > 30 days
M-P5 staff spot -> GET /api/lifts/occurrences/{id}/transport (+ occurrenceFacts.declaredPresent)
row badge spot -> GET /api/lifts/transport/counts?occurrenceIds=…
```

- **Module boundaries:** `lifts` owns every lifts row and command. It reads `activities`, `groups`, `people` and `club_core` only through their DI contracts and events; no ORM relation crosses a module (ids only). The other modules gain additive contracts (two spots, one read in `activities`; one read and one event in `people`; one column and one event in `club_core`) and never import `lifts`.
- **Extension points:** injection spots for every member surface (M-P1, M-P4, M-P5, row badges, the profile consent is `people`'s own switch); `people.departure.*` and `people.dataExport.*` contributors; `lifts.calledUp` optional seam.
- **Alternatives considered:** LF-D01 (tables in `activities`), LF-D02 (stored circle).
- **Compatibility:** all additive. Existing settings, consents and session routes keep their behaviour; `/api/people/me` gains an optional `joinLifts` field (BC: additive response and input field, `BACKWARD_COMPATIBILITY.md` tier of member routes); the new events and spots are new contract surfaces (Q-LF12).

## User Journeys

### Journey J-LF01 — The administrator switches lifts on and off

1. `backend/club/settings` → section "Przewozy rodziców" → switch on → **Zapisz**. The form shows a short explanation and a reminder that the private-arrangement notice must be approved first (Q-LF04).
2. Members now see the consent in the profile; nothing else until families consent.
3. Switching off: the form loads `GET /api/lifts/impact` and asks "Zamknąć przewozy? N ofert i próśb zostanie zamkniętych, M uzgodnionych przewozów (K rodzin) zostanie odwołanych. Obie strony dostaną powiadomienie." → **Wyłącz**. 409 on a stale form (optimistic lock) → reload prompt.

### Journey J-LF02 — A guardian joins and asks for a seat

1. `/club/profile` → "Biorę udział w przewozach" with the text "Inne rodziny z grup Twoich dzieci i trenerzy zobaczą Twoje imię i nazwisko oraz imię i inicjał dziecka. Numer telefonu zobaczy tylko kierowca albo rodzic, z którym uzgodnisz przewóz." → on.
2. `/club/occurrences/[id]` → "Przewozy" (M-P1): free seats per direction, offers, open requests. **Poproś o miejsce** → sheet (M-P2): children on the roster (checkboxes), direction, pickup place, message, "do kierowcy" (an offer) or "do wszystkich" → first time: the notice → **Wyślij**.
3. The driver accepts → the guardian gets a notification; M-P3 shows the driver, place, time, phone and **Zadzwoń**.
4. Failures: seats gone meanwhile (409 → "Miejsca się skończyły — wyślij prośbę do wszystkich?"), child already has a lift (409), session started (409 "Zamknięte"), consent missing (the section shows the consent prompt with a link to the profile).

### Journey J-LF03 — A driver offers and answers

1. M-P1 → **Oferuję miejsca** → sheet: direction (Na zajęcia / Z powrotem / W obie strony), seats 1–8, pickup place (prefilled for "from"), time, note → **Opublikuj**.
2. A request to the offer → notification → M-P1 "Do decyzji" → **Akceptuj** / **Odrzuć**.
3. An open request in the circle → **Mogę zabrać** → the guardian accepts or declines.
4. Edit seats down to seats taken; **Wycofaj ofertę** → confirmation "Pasażerowie (N) wrócą do listy próśb" → their requests return to open, guardians notified.

### Journey J-LF04 — The session moves or is cancelled

1. The coach moves the session's time → each agreed lift shows "Termin się zmienił, potwierdź" to both sides; each taps **Potwierdzam** or **Rezygnuję**; both sides notified of each step.
2. The coach cancels the session → every lift of it shows "Odwołane"; both sides notified.

### Journey J-LF05 — The coach checks transport before an away match

1. `/club/occurrences/[id]` → tab "Transport" (M-P5): per direction, cars (driver, seats, passengers "Anna K."), "Bez transportu" (present children without a lift), open requests. No phones.
2. The staff session list shows "Bez transportu: 3" on the session row.

## UI and Interaction Contracts

Closest references: `activities/components/club/ClubSessionPage.tsx` (session page, member shell, sections and tabs), `people/components/club/ClubTodayPage.tsx` (Today tiles), `people/components/club/ClubProfilePage.tsx` (`MemberSwitchField` consents), the D09 share-text dialog of `activities` (copy text), `club_core/components/ClubSettingsForm.tsx` (`CrudForm` fieldset, `coachMayCancel` boolean precedent) with `.ai/guides/backend-ui.md`. Member surfaces use Tailwind + `@vereino/ui` (no `@open-mercato/ui/backend/*` in `packages/ui`), phone first (375 px), semantic tokens, both locales, light and dark. Reference fields are pickers backed by scoped sources: children (the requester's wards on the roster, from the occurrence view), offers (the open offers of the session, from the occurrence view); no raw ids.

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| M-P1 "Przewozy" section on `/club/occurrences/[id]` (spot `vereino:club:occurrence:member-sections`, also rendered for staff above M-P5) | free seats per direction, offers, open requests, my lift, "Do decyzji", **Oferuję miejsca**, **Poproś o miejsce**, **Kopiuj podsumowanie dla grupy** | `GET /api/lifts/occurrences/{id}` | `ClubSessionPage` sections | member shell, `@vereino/ui` cards, `Button`, live region for copy | loading, lifts off (renders nothing), no consent (prompt + link to profile), notice not acknowledged (shown on first action), empty ("Nikt jeszcze nie oferuje miejsc"), closed ("Zamknięte"), cancelled, error + retry | REQ-LF06, REQ-LF08 |
| M-P2 offer sheet / request sheet / proposal sheet | create and edit offers; create requests; propose | `POST/PUT /api/lifts/offers…`, `POST /api/lifts/requests…` | D09 share dialog, session declaration sheet | `@vereino/ui` sheet/dialog, form controls with labels, counters for 80/200 chars | idle, submitting, validation errors per field, 409 seats full / passenger taken / closed / version conflict (reload), notice step | REQ-LF03, REQ-LF04, REQ-LF05, REQ-LF11 |
| M-P3 my lift (card in M-P1 and in M-P4 click-through) | driver/guardian, place, time, children, counterpart's phone, **Zadzwoń** (`tel:`), **Potwierdzam** / **Rezygnuję** after a move, **Wycofaj** | `GET /api/lifts/my`, `POST /api/lifts/requests/{id}/{confirm|withdraw}` | `GuardianContacts.tsx` (contact display) | card, `Button` as link `tel:` | agreed, needs confirmation, cancelled, closed, teen read-only (no phone, no actions) | REQ-LF05, REQ-LF07, REQ-LF08, REQ-LF12 |
| M-P4 Today tile (spot `vereino:club:today:sections`) | next lift (session, direction, time, driver/children) and "Do decyzji: N" | `GET /api/lifts/my?summary=today` | `activities.injection.club-today` | Today tile | renders nothing when lifts off, no consent, or nothing upcoming; loading skeleton; error hides the tile | REQ-LF09 |
| M-P5 "Transport" tab (staff spot `vereino:club:occurrence:sections`) | cars with passengers per direction, "Bez transportu" list, open requests; no phones | `GET /api/lifts/occurrences/{id}/transport` | training's section on the same spot | tab panel (by role), list rows | loading, lifts off (renders nothing), empty ("Brak ofert i próśb"), all covered (only when at least one child is present and nobody owes an attendance answer), "Bez odpowiedzi o obecności" list, nobody confirmed yet, nobody present, error (#974) | REQ-LF14 |
| Row badge on the staff session list (spot `vereino:club:sessions:row-badges`) | "Bez transportu: N" for upcoming sessions | `GET /api/lifts/transport/counts?occurrenceIds=` (one batch per list page) | existing row tags of the list | `Tag` with a status variant (never `brand`) | hidden when 0, lifts off or no feature; a second badge "Bez odpowiedzi o obecności: N" counts the children without an attendance answer (#974) | REQ-LF15 |
| M-P6 consent in `/club/profile` | "Biorę udział w przewozach" switch with the who-sees-what text | `PUT /api/people/me { joinLifts }` | `MemberSwitchField` consents | existing profile form | hidden when lifts off; saving; error; withdrawing asks for confirmation when the person has agreed future lifts ("N uzgodnionych przewozów zostanie odwołanych") | REQ-LF02 |
| B-P1 `backend/club/settings` field "Przewozy rodziców" | switch on/off with confirmation on off | `PUT /api/club_core/settings`, `GET /api/lifts/impact` | `coachMayCancel` in `ClubSettingsForm` | `CrudForm` fieldset, confirm dialog | saving, impact loading, confirm, 409 conflict, error | REQ-LF01 |

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Guardian / adult participant | Today → session → Przewozy | M-P4 Today tile | Today → tile or session → **Poproś o miejsce** (3 taps) |
| Coach / assistant | Today / sessions → session → Przewozy, Transport | row badge on the session list | sessions → session → Transport (2 taps) |
| Coordinator | sessions → session → Transport | row badge | as coach |
| Administrator | panel → Club → Settings → Przewozy rodziców | — | settings → switch → save |

| Surface / widget | Empty state guidance and action | Responsive behavior | Keyboard / focus behavior |
|---|---|---|---|
| M-P1 | "Nikt jeszcze nie oferuje miejsc. Zaoferuj miejsca albo poproś o miejsce." with both buttons | single column at 375 px; directions as two stacked blocks | buttons in reading order; copy announces "Skopiowano" in a live region |
| M-P2 | — | full-height sheet at 375 px | focus to the first field; Escape closes; errors linked to fields with `aria-describedby` |
| M-P3 | a counterpart without a phone in their profile (a guardian or a coach): "Brak numeru telefonu — skontaktuj się przez wiadomości klubu", no phone and no **Zadzwoń** (#976) | card | **Zadzwoń** is a real `tel:` link |
| M-P5 | "Brak ofert i próśb na te zajęcia." | lists stack per direction | tab chosen by role (lesson `tabs-primitives-drop-data-testid`) |

```text
M-P1 (375 px)                                   M-P5 Transport (staff)
┌───────────────────────────────┐               ┌───────────────────────────────┐
│ Przewozy                      │               │ Na zajęcia   2 auta · 6 miejsc │
│ Na zajęcia: 3 wolne miejsca   │               │  Jan Kowalski (4) Ola N., Ida P.│
│ Z powrotem: 1 wolne miejsce   │               │  Trener Adam (2) Max W.        │
│ ── Twój przewóz ──            │               │ Bez transportu (3)             │
│ Na zajęcia · Jan Kowalski     │               │  Zoe K., Leo M., Tom S.        │
│ 16:30 parking przy szkole     │               │ Otwarte prośby (1)             │
│ [Zadzwoń]                     │               │  Ewa M. dla Leo M. · Z powrotem│
│ ── Oferty ──                  │               └───────────────────────────────┘
│ Jan K. · Na zajęcia · 2 wolne │
│ ── Prośby ──                  │
│ Ewa M. dla Leo M. [Mogę zabrać]│
│ [Oferuję miejsca] [Poproś]    │
│ [Kopiuj podsumowanie dla grupy]│
└───────────────────────────────┘
```

Illustrative static mockups (placeholder data, not the final design; the owner's low-fidelity mockup of 2026-11-28 is not in the repository): [M-P1 / M-P3](../assets/vereino-parent-lifts/mockup-01-m-p1-m-p3-session-lifts.png), [M-P2 / M-P4](../assets/vereino-parent-lifts/mockup-02-m-p2-m-p4-sheets-today.png), [M-P5 / M-P6 / B-P1](../assets/vereino-parent-lifts/mockup-03-m-p5-m-p6-b-p1-staff-consent-setting.png); HTML sources beside them.

- **Chat summary text** (LF-D10, Q-LF08): "Przewozy — {activity} {date} {time}\nNa zajęcia: {driver} {free}/{seats} wolne, zbiórka {place} {time}; …\nZ powrotem: …\nOtwarte prośby: {n}. Szczegóły w Vereino: {session link}" — no children's names, no phones.
- **Localization:** `lifts.*` in `lifts/i18n/en.json` and `pl.json`; `people.club.profile.consents.joinLifts`; `club_core.settings.fields.liftsEnabled`; e-mails in the recipient's locale (DD-34).
- **Design-system and theming:** semantic tokens only; status tags use status variants (agreed = success, needs confirmation = warning, cancelled = neutral/destructive), never `brand`; verify light and dark, contrast, 375 px.

## Data Models

All `lifts` entities extend `ScopedEntityBase` (`id`, `tenant_id`, `organization_id`, `created_at`, `updated_at`, `deleted_at`); `updated_at` is the optimistic-lock version of every editable row. Free-text fields go into the module's encryption map (S-standards: free text about people is encrypted at rest).

### `lifts_offers` (`LiftOffer`)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `occurrence_id` | UUID | `(organization_id, occurrence_id, direction, status)` | no | `activities` id, no relation |
| `group_id`, `section_id` | UUID | scope targets for grants | no | snapshot from `OccurrenceFact` |
| `session_end_at` | timestamptz | `(organization_id, session_end_at)` for the purge | no | snapshot, refreshed on move |
| `direction` | text `to`/`from` | in the index | no | immutable |
| `driver_person_id` | UUID | `(organization_id, driver_person_id)` | no | caller's person; immutable |
| `driver_kind` | text `family`/`staff` | — | no | at creation |
| `seats` | smallint | check `1..8` | no | ≥ `seats_taken` |
| `seats_taken` | smallint default 0 | check `0 ≤ seats_taken ≤ seats` | no | changed only by accept/withdraw/end in a locked transaction |
| `pickup_place` | text ≤ 80 | — | encrypted | required |
| `pickup_time` | text `HH:MM` | — | no | session date, club zone |
| `note` | text ≤ 200, nullable | — | encrypted | — |
| `status` | text `open`/`withdrawn`/`closed`/`cancelled` | in the index; partial unique `(organization_id, occurrence_id, direction, driver_person_id) where status = 'open'` | no | transitions in commands only; one open offer per driver, session and direction (409 `lifts_offer_exists`) |
| `pair_id` | UUID, nullable | — | no | links the two offers of "both" (display only) |

### `lifts_requests` (`LiftRequest`)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `occurrence_id`, `group_id`, `section_id`, `session_end_at` | as above | `(organization_id, occurrence_id, direction, status)` | no | snapshots |
| `direction` | `to`/`from` | — | no | immutable |
| `requester_person_id` | UUID | `(organization_id, requester_person_id)` | no | guardian or adult participant |
| `target_offer_id` | UUID, nullable | — | no | the addressed offer (same module); null = circle |
| `proposed_offer_id` | UUID, nullable | — | no | set by "Mogę zabrać" |
| `offer_id` | UUID, nullable | `(organization_id, offer_id)` | no | set when agreed |
| `pickup_place` | text ≤ 80 | — | encrypted | — |
| `message` | text ≤ 200, nullable | — | encrypted | — |
| `status` | text (see vocabulary) | in the index | no | — |
| `audience` | text `offer`/`circle`/`returned` | — | no | who sees an `open` request (vocabulary) |
| `needs_confirmation` | boolean default false | — | no | set on a move of an agreed lift |
| `driver_confirmed_at`, `guardian_confirmed_at` | timestamptz, nullable | — | no | cleared on a move; both set → `needs_confirmation = false` |
| `decided_at`, `decided_by_person_id` | nullable | — | no | last transition |

### `lifts_request_children` (`LiftPassenger`)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `request_id` | UUID | FK within `lifts` | no | — |
| `passenger_person_id` | UUID | partial unique `(organization_id, occurrence_id, direction, passenger_person_id) where active` | no | a ward of the requester on the roster, or the adult requester |
| `occurrence_id`, `direction` | denormalised from the request | in the unique index | no | immutable |
| `active` | boolean | in the unique index predicate | no | true while the request is `open`/`proposed`/`agreed` |

### `lifts_notice_acknowledgements` (`LiftNoticeAck`)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `person_id` | UUID | unique `(organization_id, person_id, notice_version)` | no | — |
| `notice_version` | text | — | no | current version in `lifts/lib/notice.ts` |
| `acknowledged_at` | timestamptz | — | no | kept while the person is a member; erased on departure |

### Changes in other modules

- `people_persons.join_lifts_at` (timestamptz, nullable) — `consentColumn('join_lifts')`.
- `club_core_club_settings.lifts_enabled` (boolean, not null, default `false`).

Migrations (Ask First, Q-LF02): one in `lifts` (four tables), one in `people`, one in `club_core`; each generated with `yarn db:generate`, scoped and reviewed, applied only after approval. Retention: the purge job hard-deletes rows (offers, requests, passengers) of sessions with `session_end_at < now − 30 days`; acknowledgements stay while the person is in the club. No `lifts` data enters the audit snapshots beyond ids and statuses (no free text, no phone).

## API, Command, and Error Contracts

All routes are custom guarded command routes in `lifts/api/**` (not `makeCrudRoute`: every write is a state transition with its own checks), each with per-method `metadata` and `openApi`; every route first checks lifts on (`404 lifts_disabled`), then the feature, then — on writes — that the caller is not a minor (403 `lifts_minor_read_only`), then scope and eligibility (404), then consent (403 `lifts_consent_required`). Writes send `updatedAt` of the row they change (409 `version_conflict` on mismatch); accept/propose additionally rely on the offer row lock. Error codes in `lifts/lib/error-codes.ts`, thrown from `lifts/api/errors.ts` (S6.7).

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| `GET` | `/api/lifts/occurrences/{id}` | `lifts.use` | — | `{ session: { id, startAt, closed, cancelled, place }, consent: { granted }, noticeAcknowledged, directions: { to: { freeSeats }, from: {...} }, offers: [{ id, direction, driverName, freeSeats, seats, pickupPlace, pickupTime, note, mine, updatedAt }], openRequests: [{ id, direction, requesterName, passengers: ["Anna K."], pickupPlace, message, mine, updatedAt }], decisions: [...], myLifts: [{ requestId, direction, driverName, passengers, pickupPlace, pickupTime, counterpartPhone, needsConfirmation, status }], myWardsOnRoster: [{ personId, name }] }` | 404 (disabled, unknown, outside circle), 403 | REQ-LF06, 08 |
| `POST` | `/api/lifts/offers` → `lifts.offers.create` | `lifts.use` | `{ occurrenceId, direction: to|from|both, seats, pickupPlace, pickupTime, note? }` | 201 `{ ids }`, `lifts.offer.created` | 400, 403 `lifts_consent_required` / `lifts_minor_read_only`, 404 `lifts_not_in_circle`, 409 `lifts_session_closed` / `lifts_notice_required` / `lifts_offer_exists` (one open offer per driver, session, direction) | REQ-LF03 |
| `PUT` | `/api/lifts/offers/{id}` → `lifts.offers.update` | `lifts.use`, own offer | `{ seats?, pickupPlace?, pickupTime?, note?, updatedAt }` | 200, `lifts.offer.updated`; a change of place or time flags each agreed lift on the offer `needs_confirmation` with the driver's side confirmed, so the guardian must confirm or end it (no child rides at a place or time the guardian did not accept) | 409 `lifts_seats_below_taken`, `version_conflict`, `lifts_session_closed` | REQ-LF03 |
| `POST` | `/api/lifts/offers/{id}/withdraw` → `lifts.offers.withdraw` | `lifts.use`, own offer | `{ updatedAt }` | 200, `lifts.offer.withdrawn`; requests on it → `open` | 409 | REQ-LF03 |
| `POST` | `/api/lifts/requests` → `lifts.requests.create` | `lifts.use` | `{ occurrenceId, direction, passengerPersonIds[], pickupPlace, message?, targetOfferId? }` | 201 `{ id }`, `lifts.request.created` | 400, 403, 404 (child not a ward on the roster, offer not in the session), 409 `lifts_passenger_taken` / `lifts_session_closed` / `lifts_notice_required` | REQ-LF04 |
| `POST` | `/api/lifts/requests/{id}/withdraw` → `lifts.requests.withdraw` | requester or any consenting active guardian of a passenger | `{ updatedAt }` | 200, `lifts.request.withdrawn`; seats freed | 409 | REQ-LF04 |
| `POST` | `/api/lifts/requests/{id}/accept` → `lifts.requests.accept` | driver of the target offer | `{ updatedAt }` | 200, `lifts.lift.agreed` | 409 `lifts_seats_full` / `lifts_passenger_taken` / `lifts_invalid_transition` | REQ-LF05 |
| `POST` | `/api/lifts/requests/{id}/decline` → `lifts.requests.decline` | driver of the target offer | `{ updatedAt }` | 200, `lifts.request.declined` (request → `open`, audience `returned`) | 409 | REQ-LF05 |
| `POST` | `/api/lifts/requests/{id}/propose` → `lifts.requests.propose` | `lifts.use`, a driver in the circle | `{ offerId? , newOffer?: {seats, pickupPlace, pickupTime, note?}, updatedAt }` | 200, `lifts.request.proposed` | 409 `lifts_seats_full`, `lifts_invalid_transition` | REQ-LF05 |
| `POST` | `/api/lifts/requests/{id}/accept-proposal` / `decline-proposal` | requester or consenting guardian of a passenger | `{ updatedAt }` | 200, `lifts.lift.agreed` / `lifts.proposal.declined` | 409 as accept | REQ-LF05 |
| `POST` | `/api/lifts/requests/{id}/end` → `lifts.lifts.end` | driver (drops the passengers: request → `open`, audience `returned`) or guardian (withdraws) | `{ updatedAt }` | 200, `lifts.lift.ended` | 409 | REQ-LF03, 07 |
| `POST` | `/api/lifts/requests/{id}/confirm` → `lifts.lifts.confirm` | either side | `{ updatedAt }` | 200, `lifts.lift.confirmed` | 409 `lifts_invalid_transition` | REQ-LF07 |
| `GET` | `/api/lifts/my` | `lifts.use` | `summary=today?` | `{ items: [lift view as myLifts + session], decisionsWaiting, total, page, pageSize, totalPages }` | 404 disabled | REQ-LF08, 09, 12 |
| `POST` | `/api/lifts/notice` → `lifts.notice.acknowledge` | `lifts.use` | `{ version }` | 200 | 409 `lifts_notice_outdated` | REQ-LF11 |
| `GET` | `/api/lifts/occurrences/{id}/transport` | `lifts.transport.view` + coach/coordinator/admin scope | — | `{ attendance: { present, unanswered: ["Tola K."] }, directions: { to: { cars: [{ driverName, seats, passengers: ["Anna K."] }], withoutLift: ["Zoe K."], openRequests: [...] }, from: {...} } }` | 404 | REQ-LF14 |
| `GET` | `/api/lifts/transport/counts` | `lifts.transport.view` | `occurrenceIds` (≤ 100) | `{ items: [{ occurrenceId, withoutLift: { to, from, children }, unanswered }] }` | ids outside scope omitted | REQ-LF15 |
| `GET` | `/api/lifts/impact` | `club_core.manage` | — | `{ openOffers, openRequests, agreedFutureLifts, families }` | 403 | REQ-LF01 |
| command | `lifts.purge_expired` | club job | scope | `{ deleted }` | idempotent | REQ-LF07 |
| `PUT` (existing) | `/api/club_core/settings` | `club_core.manage` | `+ liftsEnabled?` | existing `club_core.settings.updated` | 409 version | REQ-LF01 |
| `PUT` (existing) | `/api/people/me` | member | `+ joinLifts?` | `people.persons.self_consent_withdrawn` on withdrawal | — | REQ-LF02 |

"Without lift" for a direction = present participants (`declaredPresent`) without an `agreed` request in that direction; for adult participants likewise.

Isolation probes in `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/lifts.json` (`foreign-id` for every `{id}` route with `$B:liftOffer` / `$B:liftRequest` / `$B:occurrence`, `read` for lists and counts) with records in `seed-lifts.ts`; a club B id answers 404 (D-034).

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| `lifts.request.created` (to an offer) | lifts | notifications subscriber | driver: "Nowa prośba o miejsce" | dispatch idempotency key per request + version |
| `lifts.request.created` (to the circle) | lifts | notifications subscriber | session staff + drivers with an `open` offer in that direction (not the requester) | as above |
| `lifts.lift.agreed` | lifts | notifications | the other side (guardian when the driver accepted; driver when the guardian accepted a proposal) | as above |
| `lifts.request.declined`, `lifts.request.proposed`, `lifts.proposal.declined` | lifts | notifications | guardian / driver | as above |
| `lifts.offer.withdrawn`, `lifts.lift.ended`, `lifts.request.withdrawn` (agreed) | lifts | notifications | the other side(s) | as above |
| `activities.occurrence.cancelled` | activities | `lifts/subscribers/session-cancelled.ts` | all offers/requests of the session `cancelled`; both sides of agreed lifts notified; open requesters and drivers notified | idempotent (status check); restored sessions do not restore lifts |
| `activities.occurrence.updated` with `change.kinds` ∋ `time`, `place` or `gathering` (the last only for `to` lifts) | activities | `lifts/subscribers/session-moved.ts` | agreed lifts flagged, snapshots refreshed, both sides notified "Termin się zmienił, potwierdź" | idempotent by event + request version; silent events ignored |
| `club_core.settings.updated` (existing) with lifts now off | club_core | `lifts/subscribers/lifts-disabled.ts` | close open, cancel future agreed, notify both sides | idempotent (reads the current value; covers undo); repeated by the daily job |
| `people.persons.self_consent_withdrawn` (new, `kind = joinLifts`) | people | `lifts/subscribers/consent-withdrawn.ts` | withdraw the person's open offers and requests, end future agreed lifts, notify the other side | idempotent |
| daily club job `lifts.purge` | foundation club jobs | `lifts.purge_expired` | delete rows of sessions ended > 30 days ago | idempotent |
| `people.departure.lifts` / erasure | people | lifts contributor | preview: counts; apply: withdraw + end future lifts; erase: delete the person's rows and acknowledgements | per the `DepartureContributor` contract |
| `people.dataExport.lifts` | people | lifts contributor | the person's offers, requests and acknowledgements (own data only, no other family's names) | — |

Every command writes an action-log entry (`lifts.audit.*`) with ids, statuses and the acting role, no free text and no phone; transitions are not undoable through the action log (they notify other people), except the club switch, which is the settings command's own undo. E-mail templates (`optOut: 'never'`, transactional; Q-LF11): `lifts.request_new`, `lifts.request_open`, `lifts.agreed`, `lifts.declined`, `lifts.proposed`, `lifts.ended`, `lifts.session_cancelled`, `lifts.session_moved`, `lifts.disabled`.

## Security, Privacy, and Compliance

- **Authorization:** feature gates `lifts.use` and `lifts.transport.view`; record-level scope through grants plus the circle; the driver/guardian side checked per transition; never role names. A coach cannot place a child: only the requester or a consenting active guardian of a passenger may create a request or accept a proposal.
- **Tenant isolation:** scope from the session; every query filtered by `tenant_id` + `organization_id`; ids of another club or outside the circle answer 404; the isolation inventory covers every route.
- **Sensitive data:** children's names in the circle view as "Anna K."; phones only to the counterpart of an agreed lift via `phonesOf`, never in the transport view, the chat summary, notifications or the audit log; pickup place, note and message encrypted at rest; data deleted 30 days after the session; erasure and export contributors. Lift notifications and e-mails name no child and carry no free text or phone ("Nowa prośba o miejsce na {activity} {date}" and a link), so nothing about a child outlives the 30-day deletion in an inbox or the in-app notification list.
- **Consent and legal basis:** participation rests on the family's `joinLifts` consent (assumed basis; ⚠ Q-LF04 for the lawyer, together with the private-arrangement notice text). The club switch stays off until the club has the approved notice.
- **Abuse and failure modes:** a home address typed as the pickup place (the sheet warns; the place is visible only in the circle and deleted after 30 days); spam requests (one active request per child, session and direction; rate limit per user on writes); overbooking and double lifts (row lock + check + partial unique index); enumeration of sessions (404 outside the circle); stale views (version checks, 409 with reload).

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-LF01 | integration (panel) | club, admin; lifts off | open a session page and call every lifts route as a member; admin switches on; with one agreed lift and one open request, admin switches off | off: no section, routes 404 `lifts_disabled`; impact counts shown in the confirm; after off: offer/request closed, agreed lift cancelled, both sides notified; action-log entry | REQ-LF01 |
| TEST-LF02 | integration (375 px) | lifts on; guardian G1 with child C1 in group | G1 opens a session without consent, turns on `joinLifts` in the profile, returns; then withdraws with an agreed lift | consent prompt, then section visible; withdrawing ends the lift and notifies the driver | REQ-LF02 |
| TEST-LF03 | integration | consenting guardian driver D, coach K of the session | D offers "both" 3 seats; offers again for `to` (duplicate); edits seats; changes the pickup time with an agreed passenger; K offers 2 `to` and withdraws it; D withdraws with a passenger | two offers; duplicate 409 `lifts_offer_exists`; seats below taken 409; time change flags the lift until the guardian confirms; withdrawals return the requests to `open`/`returned` (not visible to the circle), guardians notified | REQ-LF03 |
| TEST-LF04 | integration | G1 (two children on the roster), adult participant A | G1 asks for both children to D's offer; asks again for C1 same direction; A asks for themselves to the circle; G1 asks for a child not on the roster | request created; second 409 `lifts_passenger_taken`; open request visible; 404 for the foreign child; G1 withdraws and the child can be asked for again | REQ-LF04 |
| TEST-LF05 | integration + concurrency | offer with 1 free seat; two addressed requests | D accepts both in parallel; D declines a third; G3 sends it to everyone; driver E proposes, G3 declines the proposal, F proposes, G3 accepts; D ends an agreed lift; a request for two children meets one free seat | exactly one agreed, the other 409 `lifts_seats_full`; declined request is `returned` and invisible to the circle until G3 publishes it; declined proposal back to `circle`; accepted proposal agreed; ended lift `returned`; two children on one seat 409; `seats_taken ≤ seats` holds | REQ-LF05 |
| TEST-LF06 | integration | match session; guardians consenting and not; another group's guardian | each reads `GET /api/lifts/occurrences/{id}` | consenting guardians and staff see "Anna K." names; non-consenting eligible guardians get 200 with the prompt and no data and are invisible to others; other group 404; phones only in the agreed sides' `myLifts`, first reveal in the action log | REQ-LF06 |
| TEST-LF07 | integration | agreed lifts on sessions S1, S2, S3 | start S1 (clock), cancel S2, move S3; run the purge with S1 ended 31 days ago | writes on S1 409 closed; S2 lifts cancelled, both notified; S3 flagged until both confirm; S1 rows deleted | REQ-LF07 |
| TEST-LF08 | UI (375 px, en/pl, light/dark) | as TEST-LF05 | M-P1 → offer sheet → request sheet → M-P3 → copy summary | sections, sheets, **Zadzwoń** `tel:` link, copied text has no children's names or phones; axe clean | REQ-LF08 |
| TEST-LF09 | UI | an agreed lift tomorrow and a decision waiting | open Today | tile shows the next lift and "Do decyzji: 1"; hidden when lifts off | REQ-LF09 |
| TEST-LF10 | integration (mail capture) | as TEST-LF05 | each transition and an open request | in-app + e-mail to the expected recipients only (staff + drivers with an open offer in that direction for an open request) | REQ-LF10 |
| TEST-LF11 | integration | new guardian | first offer without acknowledgement, then acknowledge | 409 `lifts_notice_required`, then 201 | REQ-LF11 |
| TEST-LF12 | integration | teen with an account, passenger of an agreed lift | read `/api/lifts/my`, try to request | sees driver, place, time, no phone; writes 403 `lifts_minor_read_only` | REQ-LF12 |
| TEST-LF13 | security + erasure | club A and B; departing guardian with lifts | isolation probes; departure preview/apply; data export; club export/delete | B ids 404; rows withdrawn/erased; export holds own lifts only; club tables listed | REQ-LF13 |
| TEST-LF14 | UI (375 px, en/pl, light/dark) | session with cars, present children without lift, open requests | coach, coordinator open the Transport tab; a guardian tries the route | cars, passengers, "Bez transportu", open requests, no phones; guardian 403 | REQ-LF14 |
| TEST-LF15 | integration | three upcoming sessions | coach opens the session list | badge "Bez transportu: N" per row; hidden when 0 or lifts off | REQ-LF15 |

Unit tests (100 % coverage, `lifts/lib/**`): the transition table, seat arithmetic, circle composition from facts, pickup time rules, the chat summary builder, the name shortening reuse, the purge cutoff; `people` and `club_core` rule changes likewise.

## Implementation Phases

### Phase 1 — Offers, requests, acceptance, consent, club switch, notifications, chat summary

- **Depends on:** answers to Q-LF01…Q-LF03, Q-LF05…Q-LF12 (given by default on 2026-11-28, see Open Questions); Q-LF04 (notice text) blocks only switching lifts on at a real club, not the build (placeholder text behind the switch).
- **Outcome:** a club switches lifts on; families consent, offer, ask, agree and see the counterpart's phone; session changes and the purge work; everything notifies.
- **Why this order / value delivered:** the guardians' need of A09/D46 in full; the coach's view builds on its data.
- **Deliverables:** module `lifts` (registered in `src/modules.ts` and `vereino-modules.json`), entities + migration, commands and routes above, circle service, error codes, ACL + role defaults, subscribers, club job, dispatch templates, departure/export/club-data contributors, isolation inventory + seed; `people`: `join_lifts_at` + migration, consent kind, profile switch, `phonesOf`, `self_consent_withdrawn` event; `club_core`: `lifts_enabled` + migration, form field (the existing `club_core.settings.updated` carries the change); `activities`: member spot on the session page; M-P1…M-P4, M-P6, B-P1; i18n en/pl.
- **Independent slices / estimated commits:** (a) `people` + `club_core` additions; (b) `lifts` data, commands, routes; (c) subscribers, job, notifications; (d) member UI; (e) contributors and isolation — about 10 commits.
- **Requirements closed:** REQ-LF01…REQ-LF13
- **Tests:** TEST-LF01…TEST-LF13
- **Validation:** `yarn db:generate` (reviewed, applied only after approval), `yarn generate`, `yarn verify`, `yarn test:integration:vereino --filter TEST-LF01` (one id per run, each of TEST-LF01…13)
- **Exit gate:** tests green; M-P1…M-P4, M-P6 at 375 px, en/pl, light/dark, console clean; B-P1 in both themes.

### Phase 2 — The coach's Transport tab and counts

- **Depends on:** Phase 1 exit gate
- **Outcome:** coaches and coordinators see transport per session and the "Bez transportu" count on the session list.
- **Why this order / value delivered:** match-day overview for staff, built on phase 1 data.
- **Deliverables:** `activities`: `occurrenceFacts.declaredPresent`, row-badge spot on the staff session list; `lifts`: transport and counts routes, M-P5 widget on the staff spot, row badge widget; isolation probes; i18n.
- **Independent slices / estimated commits:** (a) contracts + routes; (b) widgets — about 3 commits.
- **Requirements closed:** REQ-LF14, REQ-LF15
- **Tests:** TEST-LF14, TEST-LF15
- **Validation:** `yarn generate`, `yarn verify`, `yarn test:integration:vereino --filter TEST-LF14`, then `TEST-LF15`
- **Exit gate:** both green; 375 px, en/pl, light/dark.

### Phase 3 — Later (not specified here)

- Standing lifts across a series of sessions; the call-up module registering `lifts.calledUp`; reading lifts through the member agent channel (DD-40, read-only first, under its rules). Each needs its own spec revision and owner decision; no requirement of this spec waits for it.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-LF01 | J-LF01, B-P1 | `lifts_enabled`, `/api/lifts/impact`, `club_core.settings.updated` | 1 | TEST-LF01 | LF-AC-01 |
| REQ-LF02 | J-LF02, M-P6 | `join_lifts_at`, `/api/people/me`, `self_consent_withdrawn` | 1 | TEST-LF02 | LF-AC-02 |
| REQ-LF03 | J-LF03, M-P2 | `lifts_offers`, offer routes | 1 | TEST-LF03 | LF-AC-03 |
| REQ-LF04 | J-LF02, M-P2 | `lifts_requests`, `lifts_request_children` | 1 | TEST-LF04 | LF-AC-04 |
| REQ-LF05 | J-LF02, J-LF03 | accept/decline/propose routes, row lock, unique index | 1 | TEST-LF05 | LF-AC-05 |
| REQ-LF06 | M-P1 | circle service, `phonesOf`, `lifts.calledUp` | 1 | TEST-LF06 | LF-AC-06 |
| REQ-LF07 | J-LF04 | subscribers, purge job | 1 | TEST-LF07 | LF-AC-07 |
| REQ-LF08 | M-P1…M-P3 | occurrence view, `/api/lifts/my` | 1 | TEST-LF08 | LF-AC-08 |
| REQ-LF09 | M-P4 | `/api/lifts/my?summary=today` | 1 | TEST-LF09 | LF-AC-09 |
| REQ-LF10 | all | dispatch templates | 1 | TEST-LF10 | LF-AC-10 |
| REQ-LF11 | M-P2 | `lifts_notice_acknowledgements`, `/api/lifts/notice` | 1 | TEST-LF11 | LF-AC-11 |
| REQ-LF12 | M-P3 | `/api/lifts/my` (self, minor) | 1 | TEST-LF12 | LF-AC-12 |
| REQ-LF13 | — | contributors, isolation inventory | 1 | TEST-LF13 | LF-AC-13 |
| REQ-LF14 | J-LF05, M-P5 | transport route, `declaredPresent` | 2 | TEST-LF14 | LF-AC-14 |
| REQ-LF15 | J-LF05, row badge | counts route, row spot | 2 | TEST-LF15 | LF-AC-15 |

## Rollout, Migration, and Rollback

Three additive migrations (`lifts` tables, `people_persons.join_lifts_at`, `club_core_club_settings.lifts_enabled` default `false`), generated and reviewed in phase 1 and applied only after the owner approves them (Q-LF02). Nothing changes for any club until its administrator switches lifts on, which waits for the approved notice (Q-LF04). Rollback per club: switch off (closes and notifies). Rollback of the release: remove the `lifts` module from `src/modules.ts`; the spots render nothing, the consent column and the setting stay unused; dropping the tables is a later migration. Observability: counts per club from the tables, dispatch failures in the existing dispatch log.

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| A child put in a car without the guardian's acceptance | safety, trust | only the requester or a consenting guardian of the passenger creates or accepts; TEST-LF05 | none by design |
| Overbooking under concurrent acceptance | two families expect the same seat | row lock + check constraint + unique index; TEST-LF05 | none |
| Home address typed as a pickup place | privacy | sheet warning, 80-char limit, circle-only, 30-day deletion | accepted |
| Families see other children's names while R15 is `'none'` | privacy | only consenting families see "Anna K."; Q-LF10 asks the owner | owner decision |
| The club is blamed for a lift incident | legal, reputation | private-arrangement notice (lawyer, Q-LF04); club switch off by default | legal review |
| Notification noise for drivers on open requests | disengagement | only drivers with an open offer in that direction | low |
| Module adds contract surfaces in three modules | coupling | all additive, events and DI only, listed in Q-LF12 | low |
| Moved session with nobody confirming | a stale lift | the flag stays visible on both sides and in the Transport tab | accepted |

## Acceptance Criteria

- [x] **LF-AC-01** — With lifts off, no lifts surface shows and every lifts route answers 404; the administrator switches on and off; off shows the affected families count, closes open offers and requests, cancels future agreed lifts, notifies both sides and is in the audit log. — PR #926, `lifts/TEST-LF01-club-switch.spec.ts`
- [x] **LF-AC-02** — A guardian or adult participant without `joinLifts` sees only the consent prompt and is not visible to others; turning it on in the profile shows the section; withdrawing ends their lifts with notices. — PR #926, `lifts/TEST-LF02-consent.spec.ts`, `lifts/TEST-LF06-circle-and-phones.spec.ts`
- [x] **LF-AC-03** — A consenting guardian and the session's coach offer 1–8 seats per direction with place, time and note; seats cannot go below seats taken; withdrawing returns passengers' requests to open. — PR #926, PR #930, `lifts/TEST-LF03-offers.spec.ts`
- [x] **LF-AC-04** — A guardian asks for one or more of their children on the roster, to an offer or to the circle; a second active request for the same child and direction is refused. — PR #926, PR #981, `lifts/TEST-LF04-requests.spec.ts`
- [x] **LF-AC-05** — A lift exists only after the driver accepts or the guardian accepts a proposal; concurrent acceptances never exceed the seats. — PR #926, PR #988, `lifts/TEST-LF05-acceptance.spec.ts`
- [x] **LF-AC-06** — The circle sees "Anna K." and names only; people outside the circle get 404; phones appear only to the two sides of an agreed lift. — PR #926, `lifts/TEST-LF06-circle-and-phones.spec.ts`
- [x] **LF-AC-07** — After the session start writes are refused; a cancelled session cancels its lifts; a moved one flags them until both confirm; both sides are notified; rows are gone 30 days after the session. — PR #926, PR #988, `lifts/TEST-LF07-session-changes.spec.ts`
- [x] **LF-AC-08** — M-P1, M-P2 and M-P3 work at 375 px in en and pl, light and dark; the copied summary holds no children's names or phones. — PR #926, PR #975, PR #981, `lifts/TEST-LF08-session-lifts-ui.spec.ts`
- [x] **LF-AC-09** — The Today tile shows the next lift and decisions waiting, and nothing when lifts are off. — PR #926, `lifts/TEST-LF09-today-tile.spec.ts`
- [x] **LF-AC-10** — Each transition notifies exactly the listed recipients in app and by e-mail. — PR #926, PR #988, `lifts/TEST-LF10-notifications.spec.ts`
- [x] **LF-AC-11** — The first write of a person requires the notice acknowledgement. — PR #926, `lifts/TEST-LF11-notice.spec.ts`, `lifts/TEST-LF02-consent.spec.ts`
- [x] **LF-AC-12** — A teenager with an account sees their lift without phones and cannot write. — PR #926, `lifts/TEST-LF12-teen.spec.ts`
- [x] **LF-AC-13** — Club B ids answer 404 on every lifts route; departure, erasure, data export and club export/delete include lifts. — PR #926, `lifts/TEST-LF13-departure-export-erasure.spec.ts`, `foundation/ISSUE-628-cross-club-isolation.spec.ts`
- [x] **LF-AC-14** — The coach, assistant and coordinator see cars, passengers, present children without a lift and open requests, no phones, at 375 px in both locales and themes. — PR #930, PR #975, PR #986, `lifts/TEST-LF14-transport-tab.spec.ts`
- [x] **LF-AC-15** — The staff session list shows "Bez transportu: N" per upcoming session. — PR #930, PR #975, `lifts/TEST-LF15-without-lift-counts.spec.ts`
- [x] Every listed surface uses the canonical shell/components, shared API helpers, semantic tokens, and complete loading, empty, error, conflict, keyboard, accessibility, responsive, light-mode, and dark-mode states. — PR #926, PR #975, PR #986, PR #1067 (#1035); `lifts/TEST-LF01-club-switch.spec.ts`, `lifts/TEST-LF02-consent.spec.ts`, `lifts/TEST-LF08-session-lifts-ui.spec.ts`, `lifts/TEST-LF09-today-tile.spec.ts`, `lifts/TEST-LF14-transport-tab.spec.ts`
- [x] Every affected API and UI path has self-contained integration coverage and `yarn verify` passes. — PR #926, PR #930, PR #943, PR #975, PR #981, PR #986, PR #988; `lifts/TEST-LF01-club-switch.spec.ts` … `lifts/TEST-LF16-write-rate-limit.spec.ts`, `foundation/ISSUE-628-cross-club-isolation.spec.ts`; `yarn verify` passed on PR #926 and PR #930

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md`, `.ai/guides/spec-delivery.md`, `SPEC-000-template.md`, om-spec-writing, om-auto-write-spec |
| Data models, APIs, events, UI, and tests are internally consistent | pass | traceability table |
| Every workflow completes end to end without a catch-all integration phase | pass | phases 1–2; phase 3 holds no requirement |
| Platform-native reuse and extension points were chosen before custom code | pass | reuse map (occurrence facts, roster, person directory, self consents, settings command, dispatch, club jobs, contributors) |
| UI contracts identify references, canonical components, and theme/state coverage | pass | UI contracts table |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | phases |

Verdict: `Ready — Q-LF01…Q-LF03 and Q-LF05…Q-LF12 decided by default on 2026-11-28 (the owner may override before #920 merges); Q-LF04 waits for the lawyer and blocks only switching lifts on at a real club`.

## Ask First items for the owner

Per `AGENTS.md` → Ask First, none of these was to be built before the owner approved it in the questions below: the new module `lifts` (Q-LF01); the three migrations (Q-LF02); the new consent kind `joinLifts` (Q-LF03); the club setting `lifts_enabled` (Q-LF02); the additive contract changes in `activities`, `people` and `club_core` and the new features (Q-LF12). All of them are approved by the `## Default applied` comment on #919 (2026-11-28, under the owner's rule of 2026-11-26); an `## Owner decision` comment before #920 merges overrides it. The migrations are still generated, reviewed and shown to the owner in the phase 1 PR before they are applied (`AGENTS.md`: a commit that touches migrations is Ask First). The private-arrangement notice and the legal basis stay open for the lawyer (Q-LF04): phase 1 ships a placeholder notice and `lifts_enabled` stays off at every real club until the lawyer approves the text.

## Open Questions

Each question carries the recommended default. Anything beyond these answers (another table, column, module or dependency) is Ask First again.

The lawyer item (Q-LF04) is batched into the owner's single lawyer consultation together with every other legal question of Vereino ([owner decision on #918, 2026-12-02](https://github.com/wladku/Vereino/issues/918#issuecomment-7339063266)); building, testing and staging use the drafted default texts, and the gate stays as written: lifts are not switched on at a real club before the lawyer's answer.

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-LF01 | Approve a new module `lifts` (LF-D01) for offers, requests and their statuses? Alternative: tables in `activities`. | Władek Kuć | phases 1, 2 | decided by default 2026-11-28 (`## Default applied` on #919; the owner may override with `## Owner decision` before #920 merges): the new module `lifts` |
| Q-LF02 | Approve the three migrations: `lifts` (four tables), `people_persons.join_lifts_at`, `club_core_club_settings.lifts_enabled` default `false`? | Władek Kuć | phases 1, 2 | decided by default 2026-11-28 (`## Default applied` on #919; the owner may override with `## Owner decision` before #920 merges): approve all three as specified |
| Q-LF03 | Approve the new self consent `joinLifts` ("Biorę udział w przewozach"), given per person (not per child), with a club-editable wording, and its who-sees-what text in J-LF02? | Władek Kuć | phase 1 | decided by default 2026-11-28 (`## Default applied` on #919; the owner may override with `## Owner decision` before #920 merges): approve as written |
| Q-LF04 | ⚠ The private-arrangement notice text and the legal basis of the processing (the family's consent assumed) — needs the lawyer. | Władek Kuć + lawyer | no | open, left for the owner and the lawyer by the default of 2026-11-28 (blocks switching lifts on at a real club, not the build) — recommended: build with a placeholder text behind the switch; the switch stays off until the lawyer approves the text |
| Q-LF05 | Do the session's coach and assistants drive without the `joinLifts` consent (acknowledging the notice, which says their phone goes to the agreed families), or must they consent like a guardian? | Władek Kuć | phase 1 | decided by default 2026-11-28 (`## Default applied` on #919; the owner may override with `## Owner decision` before #920 merges): staff drive without the consent, with the notice (LF-D03) |
| Q-LF06 | When a driver without an offer in that direction taps "Mogę zabrać", does the sheet create the offer in the same step? | Władek Kuć | phase 1 | decided by default 2026-11-28 (`## Default applied` on #919; the owner may override with `## Owner decision` before #920 merges): yes, the sheet asks for seats, place and time and creates the offer |
| Q-LF07 | What does a teenager with an account see of their lift? | Władek Kuć | phase 1 | decided by default 2026-11-28 (`## Default applied` on #919; the owner may override with `## Owner decision` before #920 merges): driver's name, pickup place and time; no phone numbers, no actions |
| Q-LF08 | What does the chat summary contain? | Władek Kuć | phase 1 | decided by default 2026-11-28 (`## Default applied` on #919; the owner may override with `## Owner decision` before #920 merges): drivers' names, free seats per direction, pickup places and times, the number of open requests and a link to the session; no children's names, no phones |
| Q-LF09 | After a moved session, what happens when a side does not confirm? | Władek Kuć | phase 1 | decided by default 2026-11-28 (`## Default applied` on #919; the owner may override with `## Owner decision` before #920 merges): the lift stays agreed and flagged on both sides and in the Transport tab; no automatic cancellation |
| Q-LF10 | In a club with R15 `showCalledUpChildren = 'none'` (the default), may consenting families see other children as "Anna K." in lifts? | Władek Kuć | phase 1 | decided by default 2026-11-28 (`## Default applied` on #919; the owner may override with `## Owner decision` before #920 merges): yes, only between families who consented to lifts (the consent text says so); non-consenting families' children appear only in the staff Transport tab |
| Q-LF11 | Lift e-mails are transactional (`optOut: 'never'`, the only option the dispatch supports today); in-app always. Acceptable, or wait for per-user e-mail preferences? | Władek Kuć | phase 1 | decided by default 2026-11-28 (`## Default applied` on #919; the owner may override with `## Owner decision` before #920 merges): transactional now; preferences later |
| Q-LF12 | Approve the additive contract changes outside `lifts`: `activities` spots `vereino:club:occurrence:member-sections` and `vereino:club:sessions:row-badges` and the read `occurrenceFacts.declaredPresent`; `people.personDirectory.phonesOf` and event `people.persons.self_consent_withdrawn`; the `lifts` subscriber on the existing `club_core.settings.updated`; `lifts` added to the departure and data-export contributor lists; features `lifts.use` (member, coach) and `lifts.transport.view` (coach, coordinator)? | Władek Kuć | phases 1, 2 | decided by default 2026-11-28 (`## Default applied` on #919; the owner may override with `## Owner decision` before #920 merges): approve |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-11-28-vereino-parent-lifts/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row). Never add rows to this section.
