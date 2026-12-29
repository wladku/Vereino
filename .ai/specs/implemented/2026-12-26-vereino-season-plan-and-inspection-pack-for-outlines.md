# Training outlines in the season plan and for the PZPN inspection

**Date**: 2026-12-26
**Status**: Implemented — approved by the owner on #2021, 2026-12-26 (Ask First items AF-1…AF-4 approved, the seven "Design choices to confirm" accepted).

> Use `om-spec-writing` for every change to this file. Every phase is built; the accepted requirements are archived in
> `.ai/specs/capabilities/training-outlines.md`.

Extends: .ai/specs/2026-11-23-vereino-training-outlines-and-medical-expiry.md
Extends: .ai/specs/2026-12-17-vereino-exercise-library-for-outlines.md
Extends: .ai/specs/implemented/2026-12-17-vereino-training-outline-attachments.md

Sources: the pilot-club meeting of 2026-12-16 (the club is named only in the owner's notes; this repository says "a pilot
club"), issues #1693 and #1694 (both closed, built), D-038, D-069, D-016 and the product brief row N01, and the new
decision D-073 recorded with this spec (number confirmed free on `main` on 2026-12-26; D-072 is taken in the private
repository). Code read for this spec: `training` (`Outline`, `acl.ts`, the print page, `outline-order.ts`), `activities`
(`Occurrence`), `groups` (`Season`, `Group.seasonId`), `club_core` (`ClubSettings.outlineLibraryMaxVisibility`,
`pzpnCertificationLevel`).

## 📝 TLDR

Built in three phases (#2026 PR #2032, #2027 PR #2034, #2028 PR #2038; fixes #2035 PR #2036 and #2042 PR #2044). Three
additions to the training outlines, in the order they shipped:

1. **Inspection pack** — for one group and one month, a phone view and one printable page that list every session with
   its outline (or a clear "no outline"), so a coach shows the outlines on the phone or on paper printed from the same
   page. Read-only. It claims nothing about what PZPN requires.
2. **Season plan** — one row per **week** for a **group**, with a theme, a goal and an optional link to a series outline;
   each week shows how many of its sessions already have an outline. By default the coach writes the plan for their own
   groups; a club setting lets the section coordinator write it instead. A coordinator overview shows the coverage of
   the section's groups.
3. **Review** — the coach submits an outline, the coordinator approves it or returns it with a note. Informational only:
   a status never blocks a session, attendance or the 72-hour lock.

All three are core, as D-038 and D-069 (gate answer Q9).

## 📝 Problem Statement

- **No place that answers "what are we training in November, and which sessions have no outline yet".** A coach with
  about 100 outlines a season (D-038) has a list ordered by session date (#1270) and the session card, nothing per week.
- **Nobody reviews outlines.** The coordinator sets the line of the section, coaches write alone; an outline cannot be
  returned with a note or marked as agreed.
- **Inspection with paper.** Evidence (a single account from the pilot club, 2026-12-16): a coach who did an internship in
  an academy holding a gold star described two inspections a month and coaches walking in with a paper outline. The
  2026-11-23 spec records that the PZPN monitoring visit checks that outlines were entered and match the session watched
  (*Regulamin* §3.9, Załącznik 4). **What an inspector asks for in practice is not verified**; the owner has no inspection
  checklist (gate answer Q7). The pack is therefore a plain list of sessions and outlines, with no PZPN criteria built in.

## 📝 Prior spec drift

None found. Checked against the code on `origin/main` (2026-12-26): outlines carry `section_id`, `group_id`,
`activity_id`, `occurrence_id`, `source_outline_id`; session copies are created by `outlines/ensure-copy`; the print page
exists; `Season` is a club-wide dictionary and `Group.seasonId` is nullable and team-only; `ClubSettings.pzpnCertificationLevel`
exists. One wording point: D-069 lists "monthly or season training plans" under *Not in scope*, citing D-038 "later"; this
spec brings the season plan in scope (decision D-073) and leaves "monthly" plans out.

## 📝 Decisions in play

- **D-073 (new, recorded with this spec):** brings the season plan of training outlines, the inspection pack and the
  coordinator's review into scope, core; narrows N01 a third time (after D-038 and D-069); replaces the D-069 *Not in
  scope* line for season plans. Needs the owner's approval on the spec PR (gate answer Q8).
- **D-038, D-069:** unchanged; their Never-list still holds: no drawing tools, scouting, assessments or individual
  statistics, no medical results.
- **D-029 (phone first):** every new screen for coach and coordinator works at 375 px.
- **B-007 / no real data:** nothing here needs real children's data to be built or demonstrated.

## 📝 Resolved at the gate

| Q | Answer (owner, 2026-12-26) | Effect on the design |
|---|---|---|
| Q1 | one spec, three phases | phases 1–3 below, each shippable alone |
| Q2 | a week per group and season | `training_plan_weeks` keyed by group and week |
| Q3 | by default the coach alone; optionally the club lets the coordinator write | club setting `trainingPlanAuthor` (`coach` default, `coordinator`) |
| Q4 | approve the session outline, informational only | `review_status` on outlines, never blocking |
| Q5 | phone view plus one PDF per group and month | pack page plus print page |
| Q6 | no times | the pack shows no created or edited times and no timeliness flags |
| Q7 | design without an inspection checklist | no PZPN criteria in the pack; copy makes no compliance claim |
| Q8 | a new decision in the same PR | D-073 file in this PR |
| Q9 | core for everything | no licence seam |

## 📝 Proposed Solution

All in the existing `training` module; no new module. Reused: the outline entity and its print page, session copies and
`ensure-copy`, `Season`/`Group.seasonId`, the section coordinator scope, the club settings route, the in-app notification
mechanism of `club_core`.

**Alternatives that lost:**

- *A plan as a new kind of outline.* Rejected: a plan row is a week-level intention, an outline is a session-level
  document with parts and files; mixing them breaks the outline's validation and the library snapshot.
- *Pack as a stored artefact (a generated and saved PDF).* Rejected: a saved file would go stale when an outline changes
  and adds storage and retention; the print page renders the live data (as the single-outline print does).
- *Blocking approval.* Rejected by the owner (Q4): a coach without a reachable coordinator must still run the session.
- *Timeliness evidence (created, edited times).* Rejected by the owner (Q6).

## 📝 Delta

### Capability: training-outlines

#### ADDED Requirement: Inspection pack of a group and month *(phase 1)*
The system SHALL show, for one group and one calendar month in the club's time zone, every non-cancelled session of the
group with its outline or the words "no outline", and a count of sessions, sessions with an outline and sessions without.

##### Scenario: Month with mixed coverage
- WHEN a coach opens the pack for their group and a month with 8 sessions, 6 of them with an outline
- THEN the page shows 8 rows, "6 of 8 with an outline", and each missing outline marked "no outline"

##### Scenario: A series outline covers a session without its own copy
- WHEN a session has no copy but its recurring activity has a series outline
- THEN the row shows the series outline's topic marked "from the series" and counts as covered

##### Scenario: Cancelled session
- WHEN a session of the month is cancelled
- THEN it is listed apart as cancelled and counts neither as covered nor as missing

#### ADDED Requirement: Printable pack *(phase 1)*
The system SHALL offer one print page for the pack that renders a cover with the club, group, month and counts, then every
outline of the month in the layout of the single-outline print page, in session order.

##### Scenario: Print a month
- WHEN a coach opens the print page of the pack and prints it
- THEN the output has a cover, then each outline with its parts and attached images, and no created or edited times

#### ADDED Requirement: Pack scope *(phase 1)*
The system SHALL show a coach only the groups they coach, a coordinator only the groups of their sections and the club
administrator every group; it SHALL NOT show the pack to any other role.

##### Scenario: Coach opens another coach's group
- WHEN a coach requests the pack of a group they do not coach
- THEN the system answers 404

##### Scenario: Role without the feature
- WHEN a user whose role lacks `training.inspection.view` requests the pack
- THEN the system answers 403

#### ADDED Requirement: Season plan week *(phase 2)*
The system SHALL let the permitted author keep, per `team` group, one plan row per calendar week (Monday to Sunday, club time
zone) with a theme (3–200 characters), an optional goal (up to 1000), an optional note (up to 1000) and an optional link
to one outline of the club.

##### Scenario: Coach writes the plan (default club setting)
- WHEN the club setting is `coach` and a coach adds a week for their group
- THEN the week is saved, and the section coordinator of the group sees it read-only

##### Scenario: Coordinator mode
- WHEN the club setting is `coordinator`
- THEN the coordinator of the group's section can add and change weeks and the coach of the group sees them read-only

##### Scenario: One row per week
- WHEN a second row for the same group and week is created
- THEN the system answers 409 `plan_week_exists`; changing the existing row is a separate update call

##### Scenario: Link to an outline of another group
- WHEN a week is saved with an outline that belongs to neither the group nor one of its activities
- THEN the system answers 422 `outline_not_in_group`

##### Scenario: Administrator
- WHEN the club administrator adds a week under either setting
- THEN the week is saved

##### Scenario: Group without a season
- WHEN a group has no season and the plan is read without dates
- THEN the system returns the current week and the next 11

##### Scenario: Group with a season
- WHEN a group has a season and the plan is read without dates
- THEN the system returns the weeks from the season's first to its last day; a season change of the group keeps existing rows

##### Scenario: Plan opens at the current week (#2035)
- WHEN a coach opens the plan of a group whose window holds the current week below its first week (club calendar, club time zone, `currentWeekStart` of the read)
- THEN the page shows that week's card, marked "This week", with the earlier weeks above it; a save, a removal or a refetch does not move the page, the focus is not moved, and a window that does not hold the current week opens at the top

#### ADDED Requirement: Plan coverage *(phase 2)*
The system SHALL show, for each plan week, how many of the group's non-cancelled sessions of that week have an outline
(own copy or series outline) and SHALL offer a "New outline for this week" action that opens the outline form with the
group's age category, the week's theme as topic and the goal prefilled.

##### Scenario: Week with a partial outline set
- WHEN a week has 3 sessions and 2 of them have an outline
- THEN the week shows "2 of 3 outlines"

#### ADDED Requirement: Coordinator overview *(phase 2)*
The system SHALL show a coordinator a list of the groups of their sections with, for the current week and the next four,
the plan status (planned or not) and the outline coverage.

##### Scenario: Overview
- WHEN the coordinator opens the overview
- THEN each group shows the five weeks with "planned" or "no plan" and "x of y outlines"

#### ADDED Requirement: Outline review *(phase 3)*
The system SHALL let a person allowed to edit a session or recurring-activity outline submit it for review, and a coordinator of the
outline's section or the club administrator approve it or return it with a note (required, up to 1000 characters); the
status SHALL NOT block any session, attendance or lock behaviour.

##### Scenario: Return with a note
- WHEN the coordinator returns a submitted outline with the note "Add a cool-down"
- THEN the status is `returned`, the note shows on the outline, and the author gets an in-app notice

##### Scenario: Unattached outline
- WHEN an outline is attached to no session and no activity and the author tries to submit it
- THEN the system answers 409 `outline_not_attached`

##### Scenario: Outline detached from a removed session *(#2042)*
- WHEN a submitted outline's session is removed and the outline is kept detached (it was changed since it was copied;
  a submit counts as a change)
- THEN its status goes back to `draft`, it leaves the review list, and a review of it answers 409 `outline_not_attached`

##### Scenario: Status never blocks
- WHEN an outline is `returned` and the session starts
- THEN attendance and the session page work as before

#### MODIFIED Requirement: Editing a session outline *(phase 3)*
The system SHALL, besides the existing rules (only the session's coach, a coordinator of its section or the club
administrator; read-only 72 hours after the session ends), set the status of an outline back to `draft` when its content
is changed, whatever its earlier status.

##### Scenario: Edit after approval
- WHEN an `approved` outline's goal is changed
- THEN its status becomes `draft` and the previous review note stays visible as history until the next review

Frozen by: `packages/app/.ai/qa/tests/training/TEST-O05-outline-on-the-phone.spec.ts`

#### MODIFIED Requirement: Outline list *(phase 3)*
The system SHALL show in the outline list, besides the topic, session date and age category, the review status of each
outline, and SHALL let the list be filtered by status; the order by session date (#1270) is unchanged.

##### Scenario: Filter by returned
- WHEN a coach filters the list by "Returned"
- THEN only their returned outlines appear, still in session-date order

Frozen by: `packages/app/.ai/qa/tests/training/ISSUE-1270-outline-list-order-and-more.spec.ts`

## 📝 Architecture

Primary module: `training`. Cross-module reads (existing, no new coupling):

- `activities`: sessions of a group and a period (`Occurrence`: `group_id`, `section_id`, `start_at`, `status`,
  `activity_id`), through the existing `activities` service contract that `training` already uses for the session widget.
- `groups`: the group, its `seasonId`, its coaches (`personScope()`).
- `club_core`: the club's time zone and the new setting `trainingPlanAuthor`; the in-app notice for a returned outline
  (same mechanism as `club_core.access_*` notices).

Computation rules (all server side, one `lib/coverage.ts`, unit-tested):

- A session is **covered** when `training_outlines.occurrence_id = session.id` exists, or when none exists and the
  session's `activity_id` has a series outline (`activity_id` set, `occurrence_id` null).
- A **week** runs Monday 00:00 to Sunday 24:00 in the club's time zone; a **month** is a calendar month in the same zone.
- The pack and the plan read live data; nothing is cached or stored beyond the plan rows and the review fields.

Existing consumers: the outline write path (`commands/outlines.ts`) gains the "content change resets review" rule in
one place; the outline list gains two columns. New subscribers: one, for the returned-outline notice.

## 📝 Data Model

All changes additive. Migrations are Ask First (AF-1).

**`training_plan_weeks`** (new, club tenant; `ScopedEntityBase`)

| Field | Type | Rule |
|---|---|---|
| `group_id` | uuid | a `team` group of the club |
| `week_start` | date | the Monday of the week in the club time zone |
| `theme` | text | 3–200 |
| `goal` | text | ≤ 1000, default `''` |
| `note` | text | ≤ 1000, default `''` |
| `outline_id` | uuid null | an outline of the same club |
| `created_by_person_id` | uuid | scalar id, no name stored |

Unique `(organization_id, group_id, week_start) where deleted_at is null`. Index `(organization_id, group_id,
week_start)`. The season is **derived** from `Group.seasonId`; a group without a season shows the next 12 weeks from the
current one. A group that changes season keeps its rows by date.

**`training_outlines`** (changed): `review_status` text not null default `'draft'` (`draft|submitted|approved|returned`),
`reviewed_by_person_id` uuid null, `reviewed_at` timestamptz null, `review_note` text null (≤ 1000). No backfill: every
existing row reads `draft`.

**`club_core_club_settings`** (changed): `training_plan_author` text not null default `'coach'` (`coach|coordinator`),
beside `outline_library_maxVisibility`.

**Data protection.** The new free text (theme, goal, note, review note) is coaching content, not personal data; the field
help says "no names of children". `training_plan_weeks` is registered in `lib/club-tables.ts` with its
`registerClubDataContributor` entry for club export and deletion, as `training_outlines`; the scalar person ids are
handled as the outline author id is. The library snapshot (publish) carries **no** review or plan fields.

## 📝 API Contracts

New routes under `/api/training` (each with `openApi`, zod validation, `authorizeScoped`):

| Route | Purpose | Feature |
|---|---|---|
| `GET /inspection?groupId&month=YYYY-MM` | pack rows and counts | `training.inspection.view` |
| `GET /plan?groupId&from&to` | weeks with coverage; `from`/`to` default to the group's season, else the current week plus 11 | `training.plan.view` |
| `POST /plan/weeks` (`groupId`, `weekStart`, fields) | create a week | `training.plan.write` |
| `PUT /plan/weeks/[id]` | change a week | `training.plan.write` |
| `DELETE /plan/weeks/[id]` | remove a week | `training.plan.write` |
| `GET /plan/overview?sectionId` | coordinator overview | `training.plan.view` |
| `POST /outlines/[id]/submit` | draft or returned → submitted | `training.outlines.write` |
| `POST /outlines/[id]/review` (`decision: approve|return`, `note`, `updatedAt` of the outline read) | submitted → approved or returned | `training.outlines.review` |
| `GET /outlines?reviewStatus=` | extension of the existing list | existing |

The print page `/club/training/inspection/print` is a page, not an API route; it reads the same data and is gated by `training.inspection.view`. **403 versus 404:** a missing feature is 403; a group or outline outside the caller's scope is 404.

Errors (stable codes): `plan_week_exists` 409, `plan_forbidden_by_setting` 403 (writer not allowed under the club
setting), `outline_not_attached` 409, `outline_not_submitted` 409, `outline_changed` 409, `outline_not_in_group` 422, `note_required` 422, `group_not_in_scope` 404.
`club_core` `PUT /api/club_core/settings` accepts `trainingPlanAuthor` (club administrator only).

Events (additive, `clientBroadcast: false`): `training.outline.submitted`, `training.outline.reviewed` (payload: ids and
decision only, no free text).

## 📝 UI/UX

Phone first (375 px), both locales, WCAG 2.1 AA; only what is new:

- **Pack** — `/club/training/inspection` (More → Training outlines → "For an inspection"): group and month pickers, the
  three counts at the top, one card per session (date, time, status, outline topic or "no outline", a link to the outline,
  badges for "from the series" and review status once phase 3 ships), a "Print / PDF" button. 
- **Plan** — `/club/training/plan`: the group's weeks as cards (theme, goal, "2 of 3 outlines"); "Add week", "Edit",
  "New outline for this week"; read-only banner "The coordinator writes the plan" (or "Your coach writes the plan") when
  the setting says so. Overview for the coordinator at `/club/training/plan/overview`.
- **Review** — on an outline: "Submit for review", then status and note; for the coordinator a list at
  `/club/training/review` (submitted outlines of their sections, oldest first, approve or return with a note).
- **Copy rule (promise rule).** The pack is called "A list of sessions and outlines to show at an inspection". It never
  says "required by PZPN", "compliant" or "certified".
- **Backend panel**: the outline table gains the status column and filter; the plan and the pack are phone pages first and
  get panel pages only if the owner asks.

## 📝 Edge Cases & Failure Scenarios

- A session moved to another week after a plan row was linked: coverage is computed live from the session's date.
- A group without a season or without sessions: the plan shows weeks without counts; the pack shows "no sessions".
- A series outline edited after sessions copied it: copies are independent (BR-O2); the pack shows the copy.
- The linked outline of a week is deleted: `outline_id` is cleared by the outline's delete command; the week stays.
- A coordinator who is also the coach of the group: may approve their own outline, recorded as the reviewer (no extra rule).
- Returned note longer than 1000: 422. Concurrent edit and review: the review request carries the outline's `updatedAt` it read; if the
  outline changed meanwhile the answer is 409 `outline_changed` (and a content change has already reset it to `draft`).
- A month with many sessions (at most 31 days): the phone view lists them in one page; the print page starts each outline on a new page.
- "Submit for review" with unsaved edits in the editor: the button is disabled with the hint "Save your changes first"
  until the form is saved, because the submit reloads the outline and the editor starts again from the saved state (#2042).
- Notice delivery fails: the status change stays; the notice comes from a persistent subscriber, so the platform's retry applies, and it never rolls the review back.

## 📝 Risks & Impact Review

- **Product direction (owner's call, answered):** bringing season plans in scope is the main call; it widens N01 again.
- **Pack could be read as a compliance claim.** Mitigated by the copy rule; a lawyer item is not needed for a list of own
  data, but any wording about PZPN stays factual.
- **Who sees drafts.** The coordinator's *review list* shows only outlines in `submitted`, `approved` or `returned`; the
  *pack* of a group lists every outline of its sessions, drafts included, to every coach of that group (two coaches of one
  group see each other's session outlines, as they already do on the session page) and to the coordinator. See choice 6.
- **Hard to reverse:** the migration columns are additive and nullable or defaulted; removing the feature later drops
  unused columns safely. The ACL feature ids and event names become public contracts once released.
- **Performance:** the pack runs one session query per group and month plus one outline query by session ids; bounded by
  about 60 rows.

## 📋 Phasing

1. **Phase 1 — Inspection pack** (smallest useful outcome; read-only; no migration; ACL feature `training.inspection.view`).
2. **Phase 2 — Season plan** (migration `training_plan_weeks`, setting column, features `training.plan.*`).
3. **Phase 3 — Review** (outline columns, feature `training.outlines.review`, events, notice).

## 📋 Implementation Plan

### Phase 1 — Inspection pack

Acceptance: the three pack requirements only. It needs nothing from phases 2 and 3.

1. Characterize: add `TEST-SP00-outline-print-and-list` pinning the single-outline print page and the list order as they
   are today (extends TEST-O07, ISSUE-1270).
2. `lib/coverage.ts`: session coverage and month/week windows in the club time zone, with unit tests (DST month, cancelled
   sessions, series cover).
3. `GET /api/training/inspection` with scope checks and `openApi`; feature `training.inspection.view` seeded on coach,
   coordinator, club administrator in `roles.ts`.
4. Phone page `/club/training/inspection` and the "For an inspection" entry; i18n en/pl.
5. Print page `/club/training/inspection/print`, reusing the single-outline print component.
6. Integration tests `TEST-SP01` (counts, series cover, cancelled), `TEST-SP02` (scope: coach, coordinator, other role),
   `TEST-SP03` (print page content, no times), 375 px axe scan at AA in both locales.
- **Exit gate:** `yarn verify` green; pack walked on the phone with the sandbox preview.

### Phase 2 — Season plan (Ask First AF-1, AF-2, AF-3)

1. Migration: `training_plan_weeks` and `club_core_club_settings.training_plan_author`; entity, validators, `club-tables.ts`
   and data-export entries.
2. Settings route and command accept `trainingPlanAuthor`; the club settings page shows it.
3. Plan routes and commands (`PUT /plan/weeks`, delete, `GET /plan`), the writer rule per setting, features
   `training.plan.view|write` seeded.
4. Phone plan page, coverage per week, and "New outline for this week": the outline form reads `groupId`, `topic` and `goal` from the link and fills the age category from the group (small change in `OutlineEditForm`).
5. Coordinator overview route and page.
6. Tests `TEST-SP04` (CRUD, one row per week), `TEST-SP05` (author setting both modes), `TEST-SP06` (coverage; the prefill carries the group's age category, the week's topic and goal; `outline_not_in_group`),
   `TEST-SP07` (overview scope, the five-week window and "planned / no plan"), `TEST-SP08` (club export and deletion include
   the plan), `TEST-SP14` (the default window with and without a season, and a group changing season).
- **Exit gate:** isolation inventory updated; migration runs on a copy of the sandbox data.

### Phase 3 — Review (Ask First AF-1, AF-3, AF-4)

1. Characterize: pin today's edit and list behavior (the two *Frozen by* tests), commit alone.
2. Migration: the four outline columns; the outline write path resets `review_status` to `draft` on content change.
3. `submit` and `review` commands and routes; events; subscriber for the returned notice; feature
   `training.outlines.review` seeded on coordinator and club administrator.
4. Review list page, outline status UI, status column and filter in the phone and panel lists, and the review badge on the pack cards (the only place phase 3 touches the pack; the badge is absent before it).
5. Tests `TEST-SP09` (state machine and codes), `TEST-SP10` (edit after approval resets), `TEST-SP11` (never blocks:
   attendance and the 72 h lock unchanged), `TEST-SP12` (scope by section; submit allowed for anyone who may edit the outline), `TEST-SP13` (publish snapshot carries
   no review), `TEST-SP15` (`outline_changed` when the outline was edited after it was read).
6. **Archive the Delta** into `.ai/specs/capabilities/training-outlines.md` on the implementation PR.
- **Exit gate:** the two MODIFIED requirements' tests updated to the new scenarios in the same diff as the code.

## 📝 Ask First items

All four items were approved by the owner on #2021, 2026-12-26 (comment "Owner decision (2026-12-26)").

| ID | Item | Recommendation | Decision |
|---|---|---|---|
| AF-1 | Migrations: new table `training_plan_weeks`; four columns on `training_outlines`; one column on `club_core_club_settings` | yes, additive | approved (owner, #2021, 2026-12-26) |
| AF-2 | New club setting `trainingPlanAuthor` and its field on the settings API | yes | approved (owner, #2021, 2026-12-26) |
| AF-3 | New ACL feature ids (`training.inspection.view`, `training.plan.view`, `training.plan.write`, `training.outlines.review`) seeded in `roles.ts` | yes | approved (owner, #2021, 2026-12-26) |
| AF-4 | New events `training.outline.submitted`, `training.outline.reviewed` and one in-app notice type | yes | approved (owner, #2021, 2026-12-26) |

Dependencies added: none.

## 📝 Independence of the phases

| Phase | Needs from the others | If a later phase slips |
|---|---|---|
| 1 Pack | nothing | ships alone |
| 2 Plan | the coverage computation of phase 1 (`lib/coverage.ts`) | pack unaffected |
| 3 Review | nothing; only adds a badge to the pack cards when present | pack and plan unaffected |

## 📝 Design choices to confirm

These were decided here by recommendation, not asked at the gate. The owner accepted all seven as written on #2021,
2026-12-26 (comment "Owner decision (2026-12-26)"):

1. **Who writes under each setting.** `coach`: the group's coach and the club administrator write, the coordinator reads;
   `coordinator`: the section's coordinator and the administrator write, the coach reads.
2. **Editing resets review.** Any content change to an outline sets it back to `draft` (the only way status moves backwards
   other than "return").
3. **Only attached outlines can be submitted** (to a session or a recurring activity), because review scope comes from the
   outline's section.
4. **Counting.** A session covered only by a series outline counts as covered and is labelled "from the series"; cancelled
   sessions count neither way and are listed apart.
5. **Self-approval and the administrator.** A coordinator may approve an outline of their own; the club administrator may
   write the plan under either setting (the setting only decides between coach and coordinator).
6. **Who sees which outlines.** The pack shows every outline of the group's sessions, drafts included, to the group's
   coaches and the section's coordinator; the review list shows the coordinator only submitted, approved and returned.
7. **Plans only for `team` groups,** and a week may link only to an outline of that group or of one of its activities.

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-26-vereino-season-plan-and-inspection-pack-for-outlines/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row). Never add rows to this section; the first entry is `2026-12-26-initial-draft.md`.
