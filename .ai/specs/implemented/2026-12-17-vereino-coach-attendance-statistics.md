# Vereino — attendance statistics for the coach and the guardian (E51, D-068)

**Date**: 2026-12-17
**Status**: Implemented — all three phases built (#1708, #1715, #1714), close-out #1766 (2026-12-20); spec story #1688, epic E51 #1687, decision D-068. Q-ST01…Q-ST11 answered and the Ask First item Q-ST12 approved as specified by the defaults applied on [#1687](https://github.com/wladku/Vereino/issues/1687#issuecomment-7805269532) (2026-12-17); Q-ST13 (lawyer list, `docs/compliance/legal-verification.md`) is open and blocks production enablement only.

> Use `om-spec-writing` for every new application, multi-module feature, or other non-trivial business slice. Keep every section below; write `N/A — {reason}` when a section does not apply. Change the status to `Ready for implementation` only after every blocking open question is resolved and the traceability table covers every requirement.

## TLDR

D-068 (owner, 2026-12-17) gives the coach a summary of the attendance they already take, and gives the guardian their own child's numbers. This spec designs that.

- **What is built:** read-only attendance statistics, computed on the fly from the attendance rows `activities` already keeps. No new table, no migration, no new module, no new dependency.
- **The coach (phone):**
  - a **group view**: this month, last month and the season, each as "82 % · 10 % excused", with the count of unsettled sessions next to it;
  - the **group's children**, each with their own numbers, sorted from the lowest, with a **fading flag** on a child below 50 % in the last 4 weeks (at least 3 sessions in that window);
  - a **Start card** on Today: this month across all their groups, the season average and the unsettled sessions, with a way to settle them.
- **The section coordinator and the club administrator** see the same views for their sections or the whole club, from one phone page that lists their groups.
- **The guardian** sees each of their own children's numbers on the child's page: this month, last month and the season with the excused share, and the sessions the child missed this month. Never other children, a group average, a ranking or the fading flag. An adult member, or a ward with an own account from 16 (D-022), sees their own numbers on the profile.
- **Counting (D-068 Q1–Q3):** trainings only; settled sessions only; late counts as present; an excused absence lowers the rate and its share is shown apart; the season follows the group's `groups` season, else September to August.
- **What is reused:** the session status and closing of the attendance list (`activities.attendance.mark`, E10-S07 #272); the excused rule `isExcused` (D-059) and the present-or-late rule of the PZPN export (`pzpnAttendanceStatus`); group seasons and memberships with dates (`groups`); the scope grants (`coach`, `coordinator`, `guardian`, `self`); existing features (`activities.reports.view`, `.reports.view_own`, `.attendance.declare`); the Today, group, ward and profile spots; section vocabulary (D-065).
- **Smallest coherent outcome (phase 1):** a coach opens one of their groups on the phone, sees this month, last month and the season, and the children sorted from the lowest with the fading flag.

## Problem Statement

- **Today.** A coach takes attendance at every training (E10-S07, #272) and guardians report absences ahead (D-059). The coach gets nothing back: no group summary, no per-child view. A coach with several groups does not notice a child who slowly stops coming from single attendance lists.
- **What exists.**
  - The PZPN attendance CSV for certified schools (D-050; `activities/lib/pzpn-export.ts`), a per-session export for an outside body, not a summary.
  - The administrator's E27-S03 indicators (`activities/lib/pilot-indicators.ts`): club-level pilot measures (lists closed within 24 h and others), not attendance rates.
  - `activitiesAttendanceSummary` (`activities/services/attendance-summary.ts`, #1646): sessions and present counts per group in a range, for the grant settlement. It has no excused share, no per-child rate and no season.
- **Why it matters.** A child who slowly stops coming is the first sign a family is leaving the club (D-068 *Context*). A guardian who sees their child's numbers can talk about it at home before the coach calls.

## Overview and Success Measures

- **Primary outcome:** coaches of the first production club open the group view at least once a week per group in the first month after release (D-068 *Revisit*).
- **Leading indicators:**
  - the share of trainings settled within 24 h (the existing E27-S03 indicator "attendance lists closed within 24 h") does not fall, and is expected to rise, because the unsettled count is shown next to every number;
  - the number of fading flags that disappear within 4 weeks (the child came back).
- **Baseline:** the E27-S03 "closed within 24 h" share of the pilot club before release; no attendance statistics exist today.
- **Market / product reference:** team-sport club apps commonly show a per-player attendance percentage for the season and a team percentage, often with a ranking. Adopted: per-child percentages, team percentage for staff, season as the long period. Rejected: rankings, leaderboards and a team average shown to parents (D-068 *Not in scope*), and counting matches (D-068 Q3).

## Goals

- **REQ-ST01** — A coach sees, for each group they coach, the attendance rate and the excused share for this month, last month and the season, and the count of unsettled sessions.
- **REQ-ST02** — A coach sees the group's children, each with their own rate and excused share for the same periods, sorted from the lowest.
- **REQ-ST03** — A child who meets the fading rule shows a fading flag in the coach's list. The flag only shows; it notifies nobody.
- **REQ-ST04** — A coach sees a Start card on Today: this month across all their groups, the season average and the unsettled count, with a way to settle each unsettled session.
- **REQ-ST05** — A section coordinator sees the group view and the children list of every group in their sections; the club administrator for every group of the club; both from one list of their groups.
- **REQ-ST06** — A guardian sees, per child and group, this month, last month and the season with the excused share, and the sessions the child missed this month, for their own children only.
- **REQ-ST07** — An adult member and a ward with an own account (D-022) see the same numbers about themselves.
- **REQ-ST08** — Every number follows one counting rule (trainings, settled sessions, membership window, late counts as present, excused lowers the rate) in every view.
- **REQ-ST09** — No caller reads statistics outside their scope; a club B id answers like an unknown id (D-034).

## Non-goals

- Match statistics, minutes played or results; any performance statistics of players (D-068 point 7).
- Rankings, scores of children, comparisons between children shown to guardians, a group average shown to guardians.
- Statistics across clubs, including in the guardian's "All clubs" view (D-054); operator statistics are D-060.
- Notifications about attendance (no push, e-mail or in-app message for the fading flag or a drop; Q-ST05, Q-ST09).
- Kept daily counts or any new table (Q-ST07); multi-season analysis and board reports (possible later Enterprise, D-068 Q5).
- A CSV or printable export of statistics; a panel (backend) report page (Q-ST06).
- Changing how attendance is taken, settled or excused.

## Proposed Solution

One read service in `activities`, `activitiesAttendanceStats`, computes every number from existing tables with two reads of its own per request (settled rows, unsettled sessions) plus one `groups.directory` read:

- `activities_occurrences` (status `done` = settled, `planned` with an end in the past = unsettled, `cancelled` = ignored), joined to `activities_activities` for `type = 'training'`;
- `activities_attendances` (`actual` = `present | late | absent`, plus the declaration columns `isExcused` reads);
- `groups_memberships` (role `participant`, `valid_from`, `valid_to`) and `groups_seasons`, read through the `groups.directory` service `activities` already uses (`activities/services/directory.ts`), to keep each child inside their membership window and to find each group's season.

The pure counting rules live in `activities/lib/attendance-stats.ts` (100 % unit coverage), which calls `isExcused` itself, so the excused rule has one implementation; the service keeps scope, time zone and reads. Four guarded `GET` routes under `/api/activities/attendance-stats/…` serve the coach, the coordinator and administrator, and the guardian or member. The phone screens are one new page `/club/attendance` (the list of the caller's groups), one new page `/club/attendance/groups/[groupId]` (group view and children list), and widgets on existing spots: the Start card on `vereino:club:today:sections`, the staff link to `/club/attendance` on `vereino:club:today:more`, the child's card on `vereino:club:ward:groups` and the own card on `vereino:club:profile:sections`. A link to the group view is added on the group page through `vereino:club:group:actions`.

This closes each problem: the coach gets the summary and the per-child list where they already work (Today, the group page); the fading flag points at the child to call; the unsettled count next to every number keeps the numbers honest and reminds the coach to settle; the guardian sees only their own child.

### Design Decisions and Alternatives

| ID | Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|---|
| DD-ST01 | Compute on the fly (one SQL read, counted in `lib`); no cache in v1 | The data is small (a coach with 15 groups of 25 children and 3 trainings a week reads about 45 000 attendance rows for a full season), the needed indexes exist, and the numbers must change the moment a list is settled | Kept daily counts in a new table, updated by a subscriber | A migration, a backfill, a consistency risk when a list is reopened or a mark changed, and an Ask First item, for no measured need. Revisit only if TEST-ST10 misses its budget (Q-ST07) |
| DD-ST02 | The service lives in `activities` | `activities` owns sessions, attendance and the excused rule; `groups` memberships and seasons are read through the `groups.directory` service (`GroupDirectory`), never an ORM relation or SQL join across modules | A new module `attendance_stats` | A module with no data of its own, only reads of another module's tables; more surface for nothing |
| DD-ST03 | Reuse existing features: `activities.reports.view_own` (coach), `activities.reports.view` (coordinator, administrator), `activities.attendance.declare` (guardian, member); record scope from the grants | No new ACL contract or role default; the grants already say which groups and persons a caller may see | New features `activities.attendance_stats.view` and `.view_own` | A new contract and new default-role grants for the same audience the report features already describe (Q-ST10) |
| DD-ST04 | A group's number pools every child's counted sessions (sum of attended ÷ sum of counted), not the mean of the children's rates | Every session of every child weighs the same; a child who joined in May does not weigh like one who came all season | Mean of per-child rates | Overweights children with few sessions |
| DD-ST05 | A child counts in a session only when they were a participant of the session's group on its day and the list has a mark for them | Newcomers and leavers count only inside their window (D-068 *Not decided*); trial guests marked on a list do not distort the group | Count every attendance row | Guests and children who left would lower the group |
| DD-ST06 | Phone pages for all three staff roles, no panel page in v1 | Coaches and coordinators work on the phone (D-029); one page serves the administrator too | A `/backend` report with `DataTable` | Two surfaces for one read; can follow as a panel report later (Q-ST06) |
| DD-ST07 | The guardian's card sits on the child's page; no Today card and no monthly summary in v1 | The child's page is where a guardian looks at one child; a monthly push would be a notification (Q-ST09) | Card on Today; a monthly message | Today is for actions; a message needs a notification type and consent wording |
| DD-ST08 | The fading rule is fixed in code in v1 (below 50 % in the last 28 days, at least 3 counted sessions) | No club has asked to change it; a club setting would need a column and a migration | A club setting | Defer until a club asks (Q-ST02) |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Training | A session whose activity has `type = 'training'` (`activities_activities.type`). Matches, sparrings, tournaments, competitions, camps and `other` never count (D-068 Q3) | `activities` | — |
| Settled session | A training session with `status = 'done'` (the list was closed with `complete: true`). The phone attendance page sends every unmarked participant as `absent` when closing (`attendance-sheet.ts`), but the server saves only the entries it receives (`commands/check-off.ts`), so a list closed through the API can leave participants without a mark. A reopened session (`done → planned`) is unsettled again | `activities_occurrences.status` | — |
| Unsettled session | A training session with `status = 'planned'` whose `end_at` is before now and whose `occurrence_date` is inside its group's season. A session not yet ended is neither settled nor unsettled; a cancelled session is neither; an older unsettled session (before the season) is not shown. The card, the group view and the list use this same rule | `activities_occurrences` | — |
| Counted session (of a child) | A settled training of group G on day D where the child holds a `participant` membership of G valid on D (`valid_from ≤ D` and `valid_to` empty or `≥ D`) and has an attendance row with `actual` set | `activities_attendances`, `groups_memberships` | A participant without a row or without `actual` in a settled session is not counted for that session (neither attended nor absent) |
| Attended | `actual` is `present` or `late` (late counts as present, as `pzpnAttendanceStatus` does) | `activities_attendances.actual` | — |
| Excused | `isExcused(row, startAt)` (`activities/lib/policy.ts`): a final "no" declared before the start (also written by an absence notice, D-059) and not marked present or late | `activities_attendances` | — |
| Attendance rate | attended ÷ counted, as a whole percent (half up). An excused absence is a counted session that is not attended, so it lowers the rate (D-068 Q2) | computed | No counted session → no rate; the UI shows "—" and "no settled trainings yet" |
| Excused share | excused ÷ counted, whole percent, shown beside the rate ("82 % · 10 % excused"); hidden when 0 | computed | — |
| Group rate | Pooled over the group's children: Σ attended ÷ Σ counted (DD-ST04). The same for "across my groups" and for a section | computed | — |
| Period: this month / last month | The calendar month of the club's time zone (`club_core_club_settings.timezone`, as `activitiesAttendanceSummary` uses), from its first day to today, and the whole previous month | `club_core` settings | — |
| Period: season | For a group with a `groups` season (`groups_groups.season_id`) that has started on or before today and spans at most 400 days, its `starts_on`…`ends_on`; otherwise 1 September … 31 August containing today in the club's time zone. Counted up to today | `groups_seasons` | A season that ended before today still shows its own whole range; a season that starts after today or is longer than 400 days falls back to the default |
| Season across groups (Start card, section, person) | Each group contributes its own season; the pooled number sums them | computed | — |
| Missed session (guardian view) | A counted session this month that is not attended, listed with its date, start time and group, marked "excused" when excused | computed | — |
| Fading flag | A child in a group is fading when, in the 28 days ending today, they have at least 3 counted sessions and fewer than half of them attended (exact: `2 × attended < counted`, not the rounded percent). Only children with an open membership today are evaluated. Excused absences count like elsewhere (Q-ST01). Shown only to staff of the group, never to the guardian or the child | computed | Fewer than 3 counted sessions → no flag (a newcomer is never fading) |
| Children list | The children with a `participant` membership of the group open today (`valid_to` empty or `≥ today`). A child who left is not listed, but their counted sessions stay in the group's numbers for the periods they were in. Sorted ascending by the rate of the selected period; children without a rate last; ties by display name | computed | — |
| Groups in scope | Live, active groups (`is_active`) of the caller's grants. An inactive group's past sessions are not shown in v1 | `groups` | — |
| Groups of a person (guardian, member view) | The groups where the person had a `participant` membership overlapping the season of that group, open or closed (a child who changed group mid-season sees both, each with its own numbers); found with `groups.directory.membershipsOf` | `groups` | — |
| SZSP status override | `szsp_status_override` (a coordinator's correction for the SZSP copy view) is ignored: the statistics follow the coach's mark and `isExcused`, as the coach's list does | `activities_attendances` | — |
| Words for roles | "coach", "child", "group", "training" follow the section's vocabulary (D-065; `useVocabularyT`, catalogue variants `__instruction`, `__classes`) | `@vereino/core` vocabulary | Default `sport` vocabulary |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Coach / instructor (incl. assistant) | group view, children list and fading flags of the groups they coach; Start card; their unsettled sessions | `coach` grant (`coachedGroupIds`: active `coach` or `assistant` memberships) | `activities.reports.view_own` (existing; coach role) |
| Section coordinator | the coach's views for every group of their sections; the list of those groups; unsettled sessions there | `coordinator` grant (`sectionId`) | `activities.reports.view` (existing; coordinator role) |
| Club administrator | the same for every group of the club, filterable by section | the club | `activities.reports.view` (existing; club admin role) |
| Guardian | their own wards' numbers and missed sessions, per group | `guardian` grant (active `people_guardianships`) | `activities.attendance.declare` (existing; member role) |
| Adult member; ward with an own account (16+, D-022) | their own numbers and missed sessions | `self` grant | `activities.attendance.declare` |
| Treasurer, facility staff, other members | nothing beyond their own numbers (each also holds the member role) | — | — |

A person who is both a coach and a guardian sees both views, each in its own scope. Scope is the session's tenant and organization (`resolveScope`, `foundation/services/scope-contract.ts`). Every group, section or person id in a path or query is read in that scope and checked against the caller's grants with `grantContaining`; a group, section or person outside the scope, including another club's id, answers **404** like an unknown id (D-034), never 403. No system-scope read is added. No role names are checked.

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Sessions, settled status, attendance marks | reuse | `activities` | own tables, read in the service | source of truth |
| Excused rule, present-or-late | reuse | `activities` (`isExcused`, the PZPN status rule) | pure functions in `lib/` | one rule for the coach's list, PZPN and statistics |
| Coached groups | reuse | `groups` (contract owned by `people`) | the coach grant built from `coachedGroupIds` (`resolveScope`) | the grant already lists them |
| Memberships with dates | reuse + extend | `groups` | `groups.directory`: existing `membershipsOf(personIds, window)` for the person view; one new additive read `participantPeriodsOf(groupIds, window)` returning (`groupId`, `personId`, `validFrom`, `validTo`) of `participant` memberships overlapping the window (Q-ST12) | no cross-module ORM relation or join |
| Seasons | reuse + extend | `groups` | the same new read also returns each group's season range (`seasonId`, `startsOn`, `endsOn`) or none | |
| Scope grants (coach, coordinator, guardian, self) | reuse | `people` / `foundation` | `resolveScope`, `grantContaining` | |
| Person display names in the children list | reuse | `people` | `people` directory service the attendance list already uses (`activities/services/directory.ts`) | |
| Club time zone | reuse | `club_core` | `clubCoreSettings` | |
| Vocabulary | reuse | `club_core`, `@vereino/ui` | `club_core.vocabulary`, `useVocabularyT` | |
| Today, group, ward, profile spots | reuse | `people`, `groups` | injection spots | |
| Statistics | app-own (read-only) | `activities` | new `activitiesAttendanceStats` service + routes | DD-ST02 |

## Architecture and Data Flow

```text
coach / coordinator / admin (phone) -> GET /api/activities/attendance-stats/{overview|groups|groups/:id}
guardian / member (phone)           -> GET /api/activities/attendance-stats/persons/:personId
        -> route: auth + feature, resolveScope, id check (404 outside scope)
        -> activitiesAttendanceStats (services/attendance-stats.ts)
              -> groups.directory: groups in scope, participant periods, season ranges
              -> one SQL read of activities_occurrences ⋈ activities_activities(type=training)
                                    ⋈ activities_attendances: one row per (settled session, person with a mark)
              -> lib/attendance-stats.ts: membership window, isExcused, rates, pooling, fading, sort
        <- JSON, cache-control: private, no-store
```

- **Module boundaries:** everything new is in `activities`. `groups` gains one additive read on `groups.directory` (`participantPeriodsOf`: participant periods and season range of given groups).
- **Queries:** per request, one `activities` read of the settled training sessions of the groups in the widest period needed (the earliest season start to today), joined to their live attendance rows with `actual` set, returning one small row per (session, person): `occurrence_id`, `group_id`, `occurrence_date`, `start_at`, `person_id`, `actual`, `declared`, `declaration_status`, `declared_at`; and one read of the unsettled sessions (id, group, `start_at`) in the same groups and range. `lib/attendance-stats.ts` then keeps a row only when the person has a `participant` period of that group containing `occurrence_date` (a child who left and came back has two periods; both count), applies `isExcused(row, start_at)` and sums per person, group and period. The membership window compares `occurrence_date` (the club-zone day of the session), never the date part of `start_at`. Live rows only: `deleted_at IS NULL` on sessions, activities and attendance rows, and live memberships. Indexes used: `activities_occurrences (organization_id, group_id, start_at)`, `activities_attendances (organization_id, occurrence_id)`. A coach with many groups is one read for all their groups, never one per group; the worst case of TEST-ST10 is about 45 000 rows of nine columns.
- **Bounds:** at most 200 groups per call (as `ATTENDANCE_SUMMARY_MAX_GROUPS`); an administrator of a larger club gets the section filter required (`422 attendance_stats_too_many_groups` with `field: sectionId`). A season longer than 400 days is not used (the default September–August season applies), so one read never spans more than 400 days.
- **Extension points:** the spots `vereino:club:today:sections`, `vereino:club:group:actions`, `vereino:club:ward:groups`, `vereino:club:profile:sections`; the widgets run `POST /api/auth/feature-check` before their first read (lesson `club-spot-widgets-hide-themselves-when-refused`).
- **Alternatives considered:** extending `activitiesAttendanceSummary` (#1646). Rejected: it answers a different question (present counts per session for grant settlement) with its own contract; the new service reuses its time-zone and bounds helpers instead.
- **Compatibility:** additive only. No existing route, event, entity or feature changes.

## User Journeys

### Journey J-ST01 — The coach checks a group (phone, 375 px)

1. The coach opens the group from "My groups" and taps **Attendance** (`vereino:club:group:actions`), or taps the group on the Start card.
2. `/club/attendance/groups/[groupId]` shows three tiles: this month, last month, the season ("82 % · 10 % excused"), and "2 trainings not settled" with a link.
3. Below, the children sorted from the lowest for the season (a switch selects this month or last month); a child with the fading flag shows "Fading — 1 of 4 in the last 4 weeks".
4. The coach taps a child: the row expands to the child's three periods and their missed sessions this month. No new page.
5. Failure: a group the coach does not coach (or another club's) answers 404 and the page shows "Group not found" with a link back. No settled trainings: tiles show "—" and "No settled trainings yet in this period".

### Journey J-ST02 — The coach settles from the Start card

1. Today shows "Attendance in my groups: 78 % this month · season 81 % · 3 trainings not settled".
2. Tapping "3 not settled" opens the list of those sessions (date, group); each opens the existing attendance page `/club/occurrences/[id]/attendance`.
3. After the coach closes the list, the card and the group view count the session at once (no cache).

### Journey J-ST03 — The coordinator or administrator looks across groups

1. `/club/attendance` lists the caller's groups (coach: their groups; coordinator: their sections' groups; administrator: all, with a section filter), each with this month, season and unsettled count, sorted by section then name.
2. A group opens J-ST01's page with the same rights for that group.

### Journey J-ST04 — The guardian looks at their child

1. On `/club/wards/[personId]` the card "Attendance" shows, per group of the child: this month, last month, the season with the excused share, and "Missed this month: 2" with the dates (excused ones marked).
2. Two guardians of the same child see the same card. A ward from 16 with an own account sees the same card about themself on the profile; an adult member too.
3. The card shows no group average, no other child, no rank and no fading flag. A child of another club is never shown: each club's ward page reads its own club only (D-054).
4. Failure: the read fails → the card shows a short error with "Try again"; no settled training → "No settled trainings yet".

## UI and Interaction Contracts

Closest references: `activities/frontend/club/coach/units/page.tsx` (coach's monthly report on the phone), `groups/components/club/ClubGroupPage.tsx` (group page), `activities/widgets/injection/club-today/widget.client.tsx` (Today card), `people/components/club/ClubWardPage.tsx` (ward page). These are member (`/club`) surfaces: Tailwind with shared `@vereino/ui` components and tokens (`.ai/guides/backend-ui.md`, frontend part); no `DataTable` or `CrudForm` (no admin page, no form). Reads go through the platform `apiCall` in react-query. The routes answer 403 only for a missing feature, which each widget checks first with `POST /api/auth/feature-check`; anything out of scope answers 404 and shows the not-found state, so no read lets a 403 reach react-query (lesson `query-error-with-403-status-raises-platform-toast`).

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| `/club/attendance/groups/[groupId]` (new) | group tiles, children list, period switch, expand a child, link to unsettled | `GET /api/activities/attendance-stats/groups/{groupId}`; no mutation | `coach/units/page.tsx` | club frame, `Card`, `StatusBadge` (status variants only), segmented period switch | loading, empty (no settled trainings), error + retry, not found (404), narrow width, keyboard, light/dark | REQ-ST01–03, ST05, ST08 |
| `/club/attendance` (new; linked from a widget on `vereino:club:today:more` for staff with `activities.reports.view` or `.view_own`) | list of the caller's groups with numbers; section filter (administrator) | `GET /api/activities/attendance-stats/groups` | `GroupsClubFrame` list | club frame, list rows, select | loading, empty ("You have no groups"), error, too many groups (filter required), no access | REQ-ST05 |
| Start card on `vereino:club:today:sections` (new widget) | this month across groups, season, unsettled count → unsettled list | `GET /api/activities/attendance-stats/overview` | `club-today` widget | `Card` | hidden without the feature or without coached groups; loading skeleton; error line | REQ-ST04 |
| Unsettled list (sheet from the card and the group page) | open a session's attendance page | the overview / group answer's `unsettled[]` | `club-today` session rows | list, links | empty hides the link | REQ-ST04 |
| "Attendance" action on `vereino:club:group:actions` (new widget) | link to the group view | feature check only | existing group actions | link button | hidden without rights | REQ-ST01 |
| Child card on `vereino:club:ward:groups` (new widget; renders only for the spot's `variant === 'section'`, not in the compact ward card on the profile, as `club-ward-absences` does) | child's numbers per group, missed sessions this month | `GET /api/activities/attendance-stats/persons/{personId}` | `ClubWardPage` | `Card` | loading, empty, error + retry | REQ-ST06 |
| Own card on `vereino:club:profile:sections` (new widget; hidden when the person has no participant membership in the season) | the same about oneself | same route with own person id | profile sections | `Card` | same | REQ-ST07 |

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Coach | Today → group → Attendance | Start card on Today | Today → tap a group on the card → group view (2 taps) |
| Coordinator / administrator | Today → "Attendance" link (`vereino:club:today:more`) → group | link widget on Today | Today → Attendance → group (2 taps) |
| Guardian | Today → child → Attendance card | child card on the ward page | Today → child (1 tap) |
| Adult member / ward 16+ | Profile → Attendance card | own card on the profile | Profile (1 tap) |

| Surface / widget | Empty state guidance and action | Responsive behavior | Keyboard / focus behavior |
|---|---|---|---|
| Group view | "No settled trainings yet in this period. Settle past trainings to see attendance." + link to unsettled | one column at 375 px; tiles wrap 3 → 1 | period switch is a radio group (arrow keys); child rows are buttons with `aria-expanded` |
| Start card | hidden when the coach has no groups | full width | card link is one focusable element; counts in text, not colour only |
| Child card | "No settled trainings yet." | full width | missed sessions as a list |

### `/club/attendance/groups/[groupId]` — Group attendance

```text
┌─────────────────────────────────────┐
│ ← U10 Eagles · Attendance           │
├─────────────────────────────────────┤
│ This month   Last month   Season    │
│ 78 %         84 %         81 %      │
│ 9 % excused  6 % excused  8 % exc.  │
│ ⚠ 2 trainings not settled  [Settle] │
├─────────────────────────────────────┤
│ Children   ( Month | Last | Season )│
│ ▸ Child A   38 %  · Fading          │
│ ▸ Child B   61 %  · 20 % excused    │
│ ▸ Child C   95 %                    │
│ ▸ Child D   —  (no settled yet)     │
└─────────────────────────────────────┘
```

- **Behavior:** the period switch changes the sort and the shown number; the fading flag does not depend on the switch. Expanding a child shows the three periods and the missed sessions this month. Numbers are read-only; there is no edit and no conflict state.
- **Responsive and accessibility:** each number is text with its label ("Season: 81 %, 8 % excused"); the fading flag is a `StatusBadge` with a warning status variant and a text label, never colour alone; the list has a heading and a count announced politely after loading.
- **Localization:** new keys under `activities.attendanceStats.*` in `en.json` and `pl.json`, with `__instruction` / `__classes` variants for keys that name the coach, the child, the group or the training. Percent formatting through `Intl.NumberFormat` of the locale.
- **Design-system and theming:** semantic tokens only; verified in light and dark mode at 375 px; no `brand` variant on text (lesson `tag-brand-variant-low-contrast`).

### Child card (ward page and profile)

```text
┌─────────────────────────────────────┐
│ Attendance                          │
│ U10 Eagles                          │
│ This month 78 % · Last month 84 %   │
│ Season 81 % · 8 % excused           │
│ Missed this month: 2                │
│  • Tue 9 Dec (excused)  • Thu 11 Dec│
└─────────────────────────────────────┘
```

## Data Models

N/A — no new entity, table, column or migration. The feature reads `activities_activities`, `activities_occurrences`, `activities_attendances`, `groups_groups`, `groups_seasons` and `groups_memberships` as they are. If TEST-ST10 shows the on-the-fly reads miss their budget, a kept-counts table is a later Ask First change (Q-ST07). No club tables list changes (`lib/club-tables.ts`); the club data export, the person data export and erasure are unaffected because nothing new is stored.

## API, Command, and Error Contracts

All routes are custom guarded `GET` routes in `activities/api/attendance-stats/**` with per-method `metadata` (`requireAuth`, `requireFeatures`) and `openApi`, answering `cache-control: private, no-store`. No command, no event, no mutation. Numbers are returned as counts (`counted`, `attended`, `excused`) plus rounded percentages, so the client never computes a rate.

A period block is `{ from, to, counted, attended, excused, ratePct | null, excusedPct | null }`.

| Method | Path | Auth and feature gate | Input | Success response | Errors | Requirement IDs |
|---|---|---|---|---|---|---|
| `GET` | `/api/activities/attendance-stats/overview` | auth + `activities.reports.view_own`; coach grant | — | `{ groups: n, thisMonth, season, unsettled: { total, items: [{ occurrenceId, groupId, groupName, startAt }] (≤ 20) } }` across the caller's coached groups | 401, 403 (no feature) | REQ-ST04 |
| `GET` | `/api/activities/attendance-stats/groups` | auth + `activities.reports.view` or `.view_own` | `sectionId?`, `page`, `pageSize` | `{ items: [{ groupId, groupName, sectionId, thisMonth, season, unsettledCount }], total, page, pageSize, totalPages }` (S6.4) for groups in the caller's grants | 401, 403, 404 (`sectionId` outside scope), 422 `attendance_stats_too_many_groups` (`field: sectionId`) | REQ-ST05 |
| `GET` | `/api/activities/attendance-stats/groups/{groupId}` | auth + `activities.reports.view` or `.view_own`; coach, coordinator or club grant for the group | — | `{ group: { id, name, sectionId, season: { from, to, source: 'season' \| 'default' } }, thisMonth, lastMonth, season, unsettled, children: [{ personId, displayName, thisMonth, lastMonth, season, last4Weeks, fading, missedThisMonth: [{ occurrenceId, startAt, excused }] }] }` | 401, 403, 404 (group unknown or outside scope) | REQ-ST01–03, ST05, ST08 |
| `GET` | `/api/activities/attendance-stats/persons/{personId}` | auth + `activities.attendance.declare`; `guardian` grant for the person or `self` | — | `{ person: { id }, groups: [{ groupId, groupName, thisMonth, lastMonth, season, missedThisMonth: [...] }] }` — no `fading`, no `last4Weeks`, no group numbers, no other person | 401, 403, 404 (not own ward or self) | REQ-ST06, ST07 |

Error codes `attendance_stats_too_many_groups` go into `activities/lib/error-codes.ts` and are thrown from `activities/api/errors.ts` (S6.7). Each route gets cross-club probes in `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/activities.json` (and records in `seed-activities.ts`). These routes are new Vereino contracts (additive, BC tier per `BACKWARD_COMPATIBILITY.md`; Q-ST12).

## Events, Jobs, Notifications, and Cross-Module Flows

N/A — no event, subscriber, job or notification in v1. The fading flag only shows (Q-ST05); the guardian gets no note when attendance drops (Q-ST09). Because nothing is cached, there is no invalidation: closing, reopening or editing a list shows in the next read.

## Security, Privacy, and Compliance

- **Authorization:** feature gates per route plus record scope from grants (`grantContaining`); never role names. The person route answers only for a ward of an active guardianship or the caller themself; the answer has no field about other children.
- **Tenant isolation:** every read is filtered by the session's `tenant_id` and `organization_id`; ids outside scope answer 404 (D-034); probes in the isolation inventory (TEST-ST08).
- **Sensitive data:** attendance and excused flags are personal data about children the club already holds. The statistics expose no notice category or note (D-059 keeps those for the coach's list); the guardian view shows only "excused", which the guardian reported. Nothing new is stored, so retention, the person data export and erasure need no change (an erased person's rows already go with `people.departure`). Reads are not written to the audit log, like the other attendance reads (Q-ST11).
- **Profiling:** the fading flag is an automated indicator about a child. It is shown only to the child's coaches, the section coordinator and the club administrator, has no effect of its own (no message, no restriction, no score kept) and is recomputed on every read; nothing is stored. Whether the club's information text must mention it goes to the batched lawyer list (Q-ST13).
- **Children and comparisons:** the guardian and the ward never receive the group's numbers, other children, a rank or the flag (D-068 point 6) — enforced by the response shape, not only by the UI (TEST-ST07).
- **Abuse and failure modes:** group and person ids are uuids checked in scope; the 200-group bound and the 400-day season bound prevent heavy queries; percentages are computed server-side.

## Integration Coverage

Unit tests (`activities/lib/attendance-stats.test.ts`, 100 % lines/branches/functions) pin every rule in the vocabulary table. Integration tests are self-contained (own club, groups, people, sessions created through the API):

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-ST01 | unit | fixtures of rows | `lib/attendance-stats.ts` | late = attended; excused lowers rate and is counted; matches, cancelled and planned sessions ignored; membership window; pooling; season fallback September–August; fading at 2 / 3 sessions and at exactly half (`2 × attended = counted` is not fading); sort; month edges in the club zone | REQ-ST03, ST08 |
| TEST-ST02 | integration (API) | one group, 4 children, 6 trainings (4 settled, 1 unsettled past, 1 future) + 1 settled match; one excused absence by notice; one late | coach `GET groups/{id}` | rates, excused share, unsettled = 1, match excluded, late counted | REQ-ST01, ST02, ST08 |
| TEST-ST03 | integration (API) | child joined the group mid-month; child left last week; child left and came back; a session closed through the API with one participant unmarked | coach `GET groups/{id}` | sessions outside each window not counted, both periods of the returning child counted; leaver not listed but counted in the group numbers; newcomer with < 3 sessions not flagged; the unmarked participant not counted for that session | REQ-ST03, ST08 |
| TEST-ST04 | integration (API) | a group with a `groups` season, a group without one, a group whose season starts next month; an unsettled session from before the season | `GET groups/{id}` | season ranges from the season, from 1 Sep, and the fallback for the future season; the old unsettled session is not counted | REQ-ST01, ST08 |
| TEST-ST05 | integration (UI, 375 px) | coach with two groups | Today card → group view → switch period → expand a child; reopen a session and settle it | card numbers; sort from lowest; fading badge text; numbers change after settling; axe clean; both locales | REQ-ST01–04 |
| TEST-ST06 | integration (API + UI) | coordinator of section S, administrator; a group outside S | `GET groups`, `GET groups/{id}`; `/club/attendance` | coordinator sees only S's groups, 404 for the other; administrator sees all, section filter works | REQ-ST05, ST09 |
| TEST-ST07 | integration (API + UI) | two guardians of child X, guardian of child Y, a ward 16+ with own account, an adult member | `GET persons/{X}` as each; ward page and profile card | both guardians get X; guardian of Y gets 404 for X; response has no `fading`, `last4Weeks`, group numbers or other persons; the ward and the adult member see their own card | REQ-ST06, ST07, ST09 |
| TEST-ST08 | security | club A and club B (isolation fixtures) | every new route with club B ids | 404, never 403 or data (`ISSUE-628-cross-club-isolation` inventory) | REQ-ST09 |
| TEST-ST09 | security | a member without guardianship, a coach of another group | `GET groups/{id}`, `GET persons/{id}` | 403 without feature, 404 outside grant | REQ-ST09 |
| TEST-ST10 | performance (integration) | coach with 15 groups × 25 children, 3 trainings a week for a full season | `GET overview`, `GET groups/{id}` | each answers in under 500 ms on the CI database (p95 over 5 calls) | REQ-ST04 |

## Implementation Phases

### Phase 1 — The coach's group view and children list

- **Depends on:** none (Q-ST01–Q-ST04, Q-ST10, Q-ST12 answered)
- **Outcome:** a coach opens Attendance from a group page and sees this month, last month, the season, the unsettled count and the children sorted from the lowest with the fading flag. Coordinators and administrators can open the same page for a group in their scope (by link from the group page).
- **Why this order / value delivered:** the per-child list is what catches a leaving child (D-068 point 2); it needs the whole counting core every later phase reuses.
- **Deliverables:** `activities/lib/attendance-stats.ts` (+ tests); `activities/services/attendance-stats.ts` registered in `di.ts`; the additive read `participantPeriodsOf` on `groups.directory` (participant periods and season ranges); `GET /api/activities/attendance-stats/groups/{groupId}`; page `/club/attendance/groups/[groupId]`; widget on `vereino:club:group:actions`; i18n en/pl with vocabulary variants; isolation inventory entries.
- **Independent slices / estimated commits:** pure rules + tests; service + route + inventory; page + widget + i18n (about 4 commits).
- **Requirements closed:** REQ-ST01 (without the Start card), REQ-ST02, REQ-ST03, REQ-ST08
- **Tests:** TEST-ST01, TEST-ST02, TEST-ST03, TEST-ST04, TEST-ST08 (group route), TEST-ST09 (group route), TEST-ST05 (group view part)
- **Validation:** `yarn generate`, `yarn verify`, `yarn test:integration:vereino --filter <TEST-ID>` per test
- **Exit gate:** the coach flow works at 375 px in both locales, light and dark; a club B group id answers 404.

### Phase 2 — Start card, unsettled list, coordinator and administrator list

- **Depends on:** Phase 1 exit gate (Q-ST06, Q-ST07 answered)
- **Outcome:** the coach's Today shows the Start card with the unsettled sessions to settle; coordinators and administrators open `/club/attendance` and see their groups.
- **Why this order / value delivered:** the card brings coaches to the numbers every day and drives settling; the list gives staff the view across groups.
- **Deliverables:** `GET overview`, `GET groups`; widget on `vereino:club:today:sections`; unsettled sheet; page `/club/attendance` and its link widget on `vereino:club:today:more`; TEST-ST10 fixture.
- **Independent slices / estimated commits:** overview route + card; groups route + list page; performance test (about 3 commits).
- **Requirements closed:** REQ-ST04, REQ-ST05
- **Tests:** TEST-ST05 (card part), TEST-ST06, TEST-ST08, TEST-ST09, TEST-ST10
- **Validation:** `yarn generate`, `yarn verify`, focused integration tests; grep older tests that assert the Today spots' content (lesson `changed-ui-contract-search-older-tests-for-testid`); `ISSUE-483` stays free of 403/404 on Today
- **Exit gate:** TEST-ST10 within budget; Today shows no refused call for a guardian or a member.

### Phase 3 — The guardian's and the member's view

- **Depends on:** Phase 1 exit gate (Q-ST08, Q-ST09 answered); independent of phase 2
- **Outcome:** a guardian sees each child's numbers and missed sessions on the child's page; an adult member and a ward 16+ see their own on the profile.
- **Why this order / value delivered:** D-068 point 6; the guardian sees the child's own attendance by the same rules as the coach.
- **Deliverables:** `GET persons/{personId}`; widgets on `vereino:club:ward:groups` and `vereino:club:profile:sections`; i18n; isolation entries.
- **Independent slices / estimated commits:** route + inventory; two widgets (about 2 commits).
- **Requirements closed:** REQ-ST06, REQ-ST07, REQ-ST09 (its last routes; phases 1 and 2 cover their own routes)
- **Tests:** TEST-ST07, TEST-ST08 (person route), TEST-ST09 (person route)
- **Validation:** `yarn generate`, `yarn verify`, focused integration tests
- **Exit gate:** the response shape has no field beyond the child's own numbers; two guardians see the same card; a guardian of another child gets 404.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-ST01 | J-ST01, group view | `GET groups/{id}` | 1 | TEST-ST02, ST04, ST05 | AC-ST01 |
| REQ-ST02 | J-ST01, children list | `GET groups/{id}` | 1 | TEST-ST02, ST05 | AC-ST02 |
| REQ-ST03 | J-ST01, fading flag | `GET groups/{id}` (`fading`) | 1 | TEST-ST01, ST03, ST05 | AC-ST03 |
| REQ-ST04 | J-ST02, Start card | `GET overview` | 2 | TEST-ST05, ST10 | AC-ST04 |
| REQ-ST05 | J-ST03, `/club/attendance` | `GET groups`, `GET groups/{id}` | 1 (group page), 2 (list) | TEST-ST06 | AC-ST05 |
| REQ-ST06 | J-ST04, child card | `GET persons/{id}` | 3 | TEST-ST07 | AC-ST06 |
| REQ-ST07 | J-ST04, own card | `GET persons/{id}` | 3 | TEST-ST07 | AC-ST06 |
| REQ-ST08 | all | `lib/attendance-stats.ts` | 1 | TEST-ST01–ST04 | AC-ST07 |
| REQ-ST09 | all routes | isolation inventory | 1, 2, 3 | TEST-ST06–ST09 | AC-ST08 |

## Rollout, Migration, and Rollback

- No migration, no seed, no setup change, no feature flag: the features already exist in the default roles, so the views appear for every club when each phase merges. Each phase is reversible by reverting its PR; nothing is stored, so a revert leaves no data behind.
- Observability: the routes log their duration like other report routes; TEST-ST10 guards the budget in CI.

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| Excused counted differently from the coach's list | coach's list and statistics disagree | the statistics call `isExcused` itself (no SQL copy of the rule); TEST-ST02 compares a notice-excused child against the coach's attendance page | low |
| Coaches never settle lists, so numbers are empty | the feature looks broken | unsettled count next to every number with a way to settle; empty state explains it | accepted |
| An injured child is flagged fading | the coach calls a family that already reported the injury | excused share shown on the flagged row; Q-ST01 (default applied): excused absences count for the flag as for the rate | accepted |
| A guardian reads the number as a judgement | upset family | no comparison, no average, no flag for guardians; neutral wording; no notifications | low |
| Heavy reads for a big administrator scope | slow page | 200-group bound, 400-day bound, section filter, one read for all groups, TEST-ST10 | low |
| Membership dates wrong (child never ended in a group) | child stays in the list with low numbers | the list shows the membership start; fixing memberships is the existing groups flow | accepted |
| Time-zone month edges | a session at 23:30 counted in the wrong month | club time zone for every period, as the summary service does; unit tests at month edges | low |

## Acceptance Criteria

- [x] **AC-ST01** — A coach sees this month, last month and the season with the excused share and the unsettled count for each of their groups; a match, a cancelled or an unsettled session never changes the numbers. Evidence: phase 1 #1708: `GET groups/{groupId}`, page `/club/attendance/groups/[groupId]`; TEST-ST02 (`TEST-ST02-attendance-stats-group.spec.ts`: match, cancelled and unsettled sessions excluded, excused share, unsettled count); unit tests `activities/lib/__tests__/attendance-stats.test.ts` (TEST-ST01).
- [x] **AC-ST02** — The coach's children list shows each child's rate for the selected period, sorted from the lowest, children without a counted session last. Evidence: phase 1 #1708: children list sorted from the lowest with the period switch, children without a rate last; TEST-ST02 (API order and the 375 px list); TEST-ST01 sort cases.
- [x] **AC-ST03** — A child with at least 3 counted sessions and below 50 % in the last 28 days shows the fading flag; a child with fewer sessions or with a closed membership never does; nobody is notified. Evidence: phase 1 #1708: `fading` from the last 28 days (`2 × attended < counted`, at least 3 counted, open membership only), no event or notification (Q-ST05); TEST-ST02 (Celina 2 of 5 fading, Darek with 2 sessions never fading, the leaver not listed); TEST-ST01 edge cases.
- [x] **AC-ST04** — The Start card shows this month across the coach's groups, the season and the unsettled sessions, each opening its attendance page; settling one updates the card on the next read. Evidence: phase 2 #1715: `GET overview`, the card inside Today's Attendance tile and the unsettled sheet opening each session's attendance list (deviation recorded in the phase 2 changelog file); TEST-ST06 (card counts the session once settled); TEST-ST10 (`TEST-ST10-attendance-stats-performance.spec.ts`, under 500 ms p95).
- [x] **AC-ST05** — A coordinator sees only their sections' groups, the administrator all groups; any other group answers 404. Evidence: phase 1 #1708 (group route) and phase 2 #1715 (`GET groups`, `/club/attendance`); TEST-ST06 (coordinator lists only the academy's group, 404 for the pool section; administrator lists both and filters); TEST-ST02 (another coach's or coordinator's group 404).
- [x] **AC-ST06** — A guardian (each of two) sees their own child's numbers and missed sessions per group; a ward 16+ and an adult member see their own; the answer holds nothing about other children, the group, a rank or the flag. Evidence: phase 3 #1714: `GET persons/{personId}`, cards on `vereino:club:ward:groups` and `vereino:club:profile:sections`; TEST-ST07 (`TEST-ST07-attendance-stats-person.spec.ts`: both guardians, own account, adult member, 404 for another child, no `fading`, `last4Weeks`, `children`, `unsettled` or other person in the answer).
- [x] **AC-ST07** — Every view uses the same counting rule (late = present, excused lowers the rate and is shown apart, settled trainings inside the membership window, season from `groups` or September–August). Evidence: one rule set in `activities/lib/attendance-stats.ts` (`isExcused`, present-or-late, membership window, season from `groups` or September–August), used by every route (#1708, #1715, #1714); TEST-ST01, TEST-ST02 (seasons and fallback), TEST-ST07 (same numbers for the person view).
- [x] **AC-ST08** — Every new route answers a club B id with 404 (`ISSUE-628`). Evidence: probes for all four routes in `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/activities.json` run by `ISSUE-628-cross-club-isolation` (#1708, #1715, #1714).
- [x] Every listed surface matches its recorded reference and uses shared components, semantic tokens, and complete loading, empty, error, keyboard, accessibility, responsive, light-mode and dark-mode states. Evidence: the pages and widgets of #1708, #1715 and #1714 use `@vereino/ui` and platform components with semantic tokens; TEST-ST02, TEST-ST06 and TEST-ST07 check them at 375 px without overflow, with axe in light and dark mode and in both locales; loading, empty, error and not-found states in the same tests.
- [x] Every affected API and UI path has self-contained integration coverage and `yarn verify` passes. Evidence: self-contained TEST-ST02, TEST-ST06, TEST-ST07 and TEST-ST10 (each creates its own data through the API) and the unit tests at 100 % coverage; every phase PR merged through the merge train after `yarn verify` and its integration tests passed.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md`, `.ai/guides/spec-delivery.md`, `om-spec-writing`, D-068, D-059, D-022, D-054, D-065 |
| Data models, APIs, events, UI, and tests are internally consistent | pass | traceability rows REQ-ST01…ST09 |
| Every workflow completes end to end without a catch-all integration phase | pass | J-ST01…J-ST04 land in phases 1–3, each a vertical slice |
| Platform-native reuse and extension points were chosen before custom code | pass | existing tables, features, grants, spots; no new module or table |
| UI contracts identify references, canonical components, and theme/state coverage | pass | UI table and mockups |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | Implementation Phases |

Verdict: `Implemented` — Q-ST01…Q-ST11 defaults applied and Q-ST12 approved as specified on [#1687](https://github.com/wladku/Vereino/issues/1687#issuecomment-7805269532) (2026-12-17); all three phases on `main` (#1708, #1715, #1714). Q-ST13 stays on the lawyer list and blocks production enablement only.

## Open Questions

Each question has a recommended default (the autonomous run's working assumption). ⚠ marks an item that also goes to the batched lawyer list. Answering "accept the defaults" on the spec PR resolves every question except Q-ST12, which needs the owner's explicit yes, and Q-ST13, which then blocks only production enablement.

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-ST01 | Does an excused absence (for example a reported injury) count against the child for the fading flag, as it does for the rate? | Władek Kuć | phase 1 | answered 2026-12-17 — default applied on [#1687](https://github.com/wladku/Vereino/issues/1687#issuecomment-7805269532): yes, the same rule everywhere, so the flag never disagrees with the number; the flagged row shows the excused share, so the coach sees at once that the child is injured |
| Q-ST02 | Can a club change the fading threshold (50 %), the window (4 weeks) or the minimum (3 trainings)? | Władek Kuć | phase 1 | answered 2026-12-17 — default applied on [#1687](https://github.com/wladku/Vereino/issues/1687#issuecomment-7805269532): no, fixed in v1; a club setting needs a migration, add it when a club asks |
| Q-ST03 | Is a child who has been in the group less than 4 weeks ever "fading"? | Władek Kuć | phase 1 | answered 2026-12-17 — default applied on [#1687](https://github.com/wladku/Vereino/issues/1687#issuecomment-7805269532): only once they have 3 settled trainings in the window; a child who joined last week is never flagged |
| Q-ST04 | In the children list, which period is the default sort: this month or the season? | Władek Kuć | phase 1 | answered 2026-12-17 — default applied on [#1687](https://github.com/wladku/Vereino/issues/1687#issuecomment-7805269532): the season, with a switch to this month and last month; the fading flag is always the last 4 weeks |
| Q-ST05 | Does the fading flag notify the coach or the coordinator, or only show? | Władek Kuć | no | answered 2026-12-17 — default applied on [#1687](https://github.com/wladku/Vereino/issues/1687#issuecomment-7805269532): only shows; the Start card already brings the coach to the list. A weekly digest can follow later |
| Q-ST06 | Does the club administrator also get a panel (`/backend`) report, or is the phone page enough? | Władek Kuć | phase 2 | answered 2026-12-17 — default applied on [#1687](https://github.com/wladku/Vereino/issues/1687#issuecomment-7805269532): the phone page `/club/attendance` only in v1; a panel report later if administrators ask |
| Q-ST07 | Computed on the fly, or kept daily counts in a new table? | Władek Kuć | phase 2 | answered 2026-12-17 — default applied on [#1687](https://github.com/wladku/Vereino/issues/1687#issuecomment-7805269532): on the fly, no cache, no table; only if the performance test misses 500 ms, propose kept counts as a separate Ask First change |
| Q-ST08 | Where does the guardian see it: the child's page, Today, a monthly summary? | Władek Kuć | phase 3 | answered 2026-12-17 — default applied on [#1687](https://github.com/wladku/Vereino/issues/1687#issuecomment-7805269532): the child's page only; no Today card and no monthly message in v1 |
| Q-ST09 | Does a guardian get a note when their child's attendance drops? | Władek Kuć | no | answered 2026-12-17 — default applied on [#1687](https://github.com/wladku/Vereino/issues/1687#issuecomment-7805269532): no (D-068 working default): the coach calls the family |
| Q-ST10 | New features for the statistics, or reuse the report features (`activities.reports.view`, `.view_own`) and the declare feature for guardians? Reusing widens what those features unlock (today `.view_own` is "View own row of the coach units report"), so it is part of the Ask First item Q-ST12 | Władek Kuć | phase 1 | answered 2026-12-17 — default applied on [#1687](https://github.com/wladku/Vereino/issues/1687#issuecomment-7805269532): reuse them and update their ACL titles (`activities/acl.ts`) to name attendance statistics; the same people already have them, and no default role changes |
| Q-ST11 | Should reading statistics be written to the audit log? | Władek Kuć | no | answered 2026-12-17 — default applied on [#1687](https://github.com/wladku/Vereino/issues/1687#issuecomment-7805269532): no, like the other attendance reads; nothing is changed |
| Q-ST12 | **Ask First:** approve the following. No new module, table, migration or dependency; nothing existing breaks.<br>• Four new read routes `GET /api/activities/attendance-stats/overview`, `/groups`, `/groups/{groupId}`, `/persons/{personId}` and their response shapes (new Vereino contracts).<br>• One new error code `attendance_stats_too_many_groups`.<br>• One additive read `participantPeriodsOf` on the `groups.directory` service (participant periods and season range of given groups).<br>• The wider meaning of the existing features `activities.reports.view` and `.view_own` (per-child attendance of minors in their scope) and `activities.attendance.declare` (own and wards' statistics), with updated ACL titles (Q-ST10).<br>• New member pages `/club/attendance` and `/club/attendance/groups/[groupId]`, and five widgets on the existing spots `vereino:club:today:sections`, `vereino:club:today:more`, `vereino:club:group:actions`, `vereino:club:ward:groups` and `vereino:club:profile:sections`. | Władek Kuć | phases 1, 2, 3 | approved as specified 2026-12-17 — default applied on [#1687](https://github.com/wladku/Vereino/issues/1687#issuecomment-7805269532) (the owner's rule of 2026-11-26) |
| Q-ST13 | Must the club's information text mention the fading flag (an automated indicator about a child shown to staff)? ⚠ | Władek Kuć; lawyer list | no | open — on the batched lawyer list (`docs/compliance/legal-verification.md`, Q-ST13); **recommended default:** mention it in the club's existing information text under attendance records; it has no effect of its own and nothing is stored. Blocks production enablement only |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-17-vereino-coach-attendance-statistics/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row), so parallel PRs never conflict here; `cat .ai/specs/changelog/2026-12-17-vereino-coach-attendance-statistics/*.md` lists them in date order. Never add rows to this section; the first entry is `2026-12-17-initial-draft.md` holding `| 2026-12-17 | Initial draft |`.
