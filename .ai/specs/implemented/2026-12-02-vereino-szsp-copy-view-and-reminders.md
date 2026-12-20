# Copy view and deadline reminders for PZPN's SZSP (certified football schools)

**Date**: 2026-12-02
**Status**: Implemented — owner decisions and migration approval on #1017 (2026-12-02); Q-SZ01 decided on #1021 (2026-12-02); closed out on #1768 (2026-12-20).

> Related: #1017 (this story, E35-S01), epic #1016, decision D-050 (`research/decisions/D-050-szsp-copy-view-and-deadline-reminders.md`, PR #1015), D-038 (training outlines as PDF for PZPN's system) and the training outlines spec (`2026-11-23-vereino-training-outlines-and-medical-expiry.md`: REQ-O10, DD-O06, DD-O09, M-O9, V-O1 — the PZPN CSV exports this spec extends), D-023 (N13 "integration with PZPN" stays Should), D29 (the club administrator works in the panel), the many-clubs spec (`2026-11-22-vereino-many-clubs-one-instance.md`: per-club jobs in `foundation_club_jobs`), D-034 (cross-club isolation, `ISSUE-628-cross-club-isolation`). Code read: `activities/lib/pzpn-export.ts` (`pzpnEventType`, `pzpnAttendanceStatus`, the column lists), `activities/services/pzpn-export.ts` (grant kinds, the optional resolver `trainingOutlineTopics`), `activities/components/club/ClubPzpnPage.tsx` and `frontend/club/reports/pzpn/page.meta.ts`, `activities/data/entities.ts` (`Activity`, `Occurrence`, `Attendance`), `activities/lib/activities-rules.ts` (`ACTIVITY_TYPES`, `OCCURRENCE_STATUSES`), `activities/lib/policy.ts` (declarations, `checkOffWindow`), `activities/lib/club-jobs.ts`, `activities/services/unstaffed-warning.ts` (recipients, once-per-key notices, advisory lock), `activities/services/directory.ts` (`coachNeededHandlerIds`, `rosterOn`, `clubClock`), `activities/notifications.ts`, `club_core/data/entities.ts` (`ClubSettings`, `Section`), `club_core/lib/settings.ts`, `club_core/components/ClubSettingsForm.tsx`, `people/lib/people-rules.ts` (`personScope`), `packages/core/src/roles.ts`, `foundation/services/club-jobs.ts`, `foundation/services/dispatch.ts`, `training/data/entities.ts` (`Outline.occurrence_id`, `activity_id`), `training/di.ts`. Identifiers: decisions `DD-SZ01…`, requirements `REQ-SZ01…`, journeys `J-SZ01…`, tests `TEST-SZ01…`, acceptance `SZ-AC-01…`, questions `Q-SZ01…`.

## TLDR

A PZPN-certified football school must keep every session and every player's attendance in PZPN's "System Zarządzania Szkółką Piłkarską" (SZSP) by hand, within deadlines after which SZSP rejects or locks the entry and the coach-pay grant is lost (D-050). SZSP has no import and no API, and its rules forbid automated use, so Vereino cannot type into it. This spec makes the manual copy short and safe: a club setting **"PZPN-certified school"** with its level (green, bronze, silver, gold) and the sections that form the school; a **PZPN event type and subtype** on the sessions of those sections' teams, proposed from the session kind, with **warnings** for entries SZSP would reject; a **"Do SZSP" view** on the existing `/club/reports/pzpn` page that lists a team's sessions and attendance in SZSP's field order, with "planned in SZSP" and "copied to SZSP" marks; and **reminders** to the group's coaches and the section coordinator before SZSP's planning, attendance-lock and outline deadlines. Clubs without the certificate see nothing new; the existing CSV exports stay as they are. Q-SZ02 ("excused" = an absence declared before the start) was decided on #1017 and Q-SZ01 on #1021 (2026-12-02): the SZSP type and subtype dictionary is **per club, edited by the club administrator**, seeded from a provisional versioned default; SZSP screenshots from a certified club, when they arrive, only refresh that default. No phase is blocked.

## Problem Statement

- 1,603 football schools hold a PZPN certificate for 2026 (D-050 *Context*). Each enters every session (type, subtype, date, time, place, topic) and every player's attendance (present, excused, absent) into SZSP, and from bronze upwards an outline per session.
- **Money depends on it.** Coach pay is funded at up to 80 zł per hour of training, at most 2 hours per session, read from the SZSP schedule on the 4th of the next month. A session with a wrong type or subtype, without a team, entered as a training while it was a league match, or longer than 2 hours is rejected automatically.
- **Deadlines lock the data.** Green level: the session in the schedule 1 day before the microcycle, attendance at the latest 216 h after the session. Higher levels: the session 7 days before the mesocycle, attendance 72 h after, the outline 3 h before the session. After the deadline SZSP locks the attendance list; a monitoring visit checks the last five sessions.
- **A school on Vereino enters everything twice.** The sessions, places, coaches, outlines and attendance are already in Vereino; the CSV exports of the outlines spec (REQ-O10) give a spreadsheet, but nothing tells the coach what is still to copy, what changed after copying, or that a deadline is near.
- **No way in from outside** (D-050 §5): no import, no API, no partner programme; a bot or a browser extension would breach the programme rules and risk the certificate.

## Overview and Success Measures

- **Primary outcome:** in a certified pilot club, no session of a school team misses SZSP's attendance lock or planning deadline in the first full month after phase 3 ships (measured from the "copied" and "planned" marks against the lock and deadline times in the view; target 100 % of non-cancelled sessions marked before their lock).
- **Leading indicators:** share of sessions of school teams with a PZPN type set before the planning deadline; number of rejection warnings left on sessions on the 1st of the month; share of reminders after which the marks follow within 24 h.
- **Baseline:** unknown — no club tracks it in Vereino today. Measurement plan: the pilot club's coordinator reports, for the month before phase 3, how many sessions SZSP rejected or locked unfilled (owner action on the epic).
- **Market / product reference:** ProTrainUp (Polish academy software) exports outlines to PDF and syncs match results only; no competitor syncs attendance into SZSP (D-050 *Context*). Comparable "copy helper" patterns: Revolut/bank apps' per-field copy buttons for transfer data, and checklists with "done" ticks in task tools (Todoist, Linear). Adopted: fields in the target system's order with one-tap copy, a per-item "done" tick with who and when, a "changed since ticked" flag, deadline reminders as a digest. Rejected: CSV/XLSX for import (SZSP has none, D-050 alternatives), any automation into SZSP (forbidden), a separate SZSP mirror model (the data is Vereino's own sessions).

## Goals

- **REQ-SZ01** — The club administrator marks the club as a PZPN-certified school, picks its level (green, bronze, silver, gold) and the sections that form the school. Without the setting no PZPN field, mark, view section, warning or reminder appears anywhere; the existing CSV exports stay unchanged for every club.
- **REQ-SZ02** — For a team of a school section, the coordinator and the group's coach open the "Do SZSP" view for one team and one period and see each session with the fields in SZSP's order (type, subtype, date, start, end, place, topic) and a one-tap copy button per field.
- **REQ-SZ03** — Each session in the view carries a "planned in SZSP" mark that the coordinator or the group's coach ticks after entering the session in SZSP, with who and when; unticking removes it; several sessions can be ticked at once. A session changed after it was ticked (date, time, place, type, subtype, topic, cancellation) shows "changed since marked".
- **REQ-SZ04** — The group's coaches and the section coordinator (the club administrators when the section has none) get a reminder in the app and by e-mail before SZSP's planning deadline when sessions of the next microcycle (green) or mesocycle (higher levels) are not marked as planned: one digest per recipient and period.
- **REQ-SZ05** — A session of a school team carries a PZPN event type and subtype from the club's SZSP dictionary (REQ-SZ12, Q-SZ01); the series carries a default; the session kind proposes a default (#1342: a training proposes Trening / Trening zwykły; a sparring Mecz / Mecz kontrolny; a match Mecz without a subtype, the coach chooses mistrzowski or kontrolny; a tournament Mecz / Turniej; a camp Obóz sportowy (zgrupowanie) without a subtype). The SZSP topic is the outline topic, else a topic proposed by the subtype ("gra wewnętrzna" for Jednostka treningowa w formie meczu (gra wewnętrzna), "mecz kontrolny" for Mecz kontrolny, "mecz dodatkowy" for Mecz dodatkowy; a sparring proposes "sparing" instead, D-050 §2), else the series name.
- **REQ-SZ06** — Vereino warns, on the session form and in the view, when SZSP would reject a session: a session of the match or tournament kind entered with a training type (SZSP rejects league and championship matches entered as trainings; Vereino cannot tell a league match from a control match, so the warning asks the coach to confirm it is not one), or longer than 2 hours. D-050's "no team" rejection cannot occur: every Vereino session belongs to a group (`group_id` is not null) and only teams are listed. Warnings never block saving. Sessions whose type does not count for coach pay are shown "not billable" (Q-SZ04).
- **REQ-SZ07** — For each session the view shows the attendance in SZSP's terms (present, excused, absent) in the order of SZSP's list (surname, first name), mapped from Vereino's marks and declarations (Q-SZ02); the coordinator can change one child's SZSP status in the view, and the change is kept and audited.
- **REQ-SZ08** — Each session in the view carries a "copied to SZSP" mark for its attendance, with who and when, and shows "changed since marked" when the attendance in SZSP's terms changes after ticking; the view shows the time SZSP locks the attendance.
- **REQ-SZ09** — 24 h before SZSP locks a session's attendance (216 h after the session ends at green, 72 h at higher levels; Q-SZ06) and while the session is not marked copied, the group's coaches and the section coordinator get a reminder in the app and by e-mail.
- **REQ-SZ10** — At bronze, silver and gold, when a session of a school team has no outline in Vereino (D-038) before SZSP's outline deadline (3 h before the session), the group's coaches and the section coordinator get a reminder in the app and by e-mail.
- **REQ-SZ11** — Vereino never logs in to SZSP, never stores PZPN credentials and never fills SZSP's forms (D-050 §5); no screen offers to.
- **REQ-SZ12** — A certified club has its own SZSP event type and subtype dictionary (code, label, parent type, billable, training or match kind, proposed topic, active), seeded with Vereino's provisional default when the club turns certification on. The club administrator adds, edits and deactivates entries in the "PZPN certification" group of `/backend/club/settings` on a phone; a code used by a series or session is never deleted, only deactivated. A one-off "update to the new default" action brings the club's list to the current default version after a preview the administrator confirms (#1306, owner direction 2026-12-08): it adds the current default's missing codes; rewrites an entry whose fields still equal an earlier default version and differ from the current one (rename/change); soft-deletes an entry of an earlier default that the current one dropped when it is unchanged and unused; and keeps, marked "Not in the current default", a dropped entry a series or session of the club stores (as type or subtype, cancelled and past sessions included). It never touches the club's own changes ("Your change kept": fields equal to no default version) or codes no default ever held. Every published default stays in code (`SZSP_DEFAULT_HISTORY`); the club's seeded version is inferred from its rows. The apply sends the preview's default version and a fingerprint of the club's rows (ids and `updatedAt`) and answers 409 when either changed (Q-SZ01, owner decision on #1021).

## Non-goals

- Any automation into SZSP: no bot, browser extension, scraping, credential storage or "send to SZSP" action (D-050 §5). A new decision replaces this if PZPN opens an import or an API (D-050 §6).
- PESEL, and feeding or reconciling SZSP's player list (players come from PZPN through the parent's confirmation, D-050 *Context*).
- Medical examinations and parents' statements in SZSP.
- Server-side PDF of outlines (the print page of D-038, DD-O08, stays the way).
- Changing the existing CSV exports or their columns (REQ-O10, V-O1).
- Coach pay calculation from SZSP hours (the coach-units report stays as it is).
- A time-based attendance lock inside Vereino: SZSP's lock is shown and reminded, Vereino's own check-off rules (`checkOffWindow`, `complete`, reopen) do not change.
- A sport or discipline field on sections or groups (DD-SZ02 uses the school sections instead).

## Proposed Solution

Everything lives in the modules that own the data: the certification setting in `club_core` (club settings and the section form), the PZPN fields, marks, view, warnings and reminders in `activities` (sessions, series, attendance, the existing PZPN export), with the outline presence read from `training` through the optional DI resolver pattern of DD-O06. No new module.

1. **Setting (phase 1).** `ClubSettings.pzpn_certification_level` (`null` = not certified; `green | bronze | silver | gold`) and `Section.pzpn_school` (boolean). Turning the level on in a club with one section marks that section; otherwise the administrator ticks the sections in the club settings form. The member profile exposes `club.pzpnLevel` and the sections, like `liftsEnabled`, so `/club` pages hide what does not apply without a 403.
2. **View and planning (phase 1).** The `/club/reports/pzpn` page keeps the team, period and the two CSV buttons; for a team of a school section in a certified club it adds the **"Do SZSP" list** below them: one card per session in SZSP's field order with copy buttons, the "planned in SZSP" tick with who and when, "changed since marked", and the planning deadline of the period. Until phase 2 the type and subtype rows show the session kind (training, match, sparring…) with the note "choose the type in SZSP" and **no copy button**: a wrong SZSP type is exactly what loses the grant, and the real dictionary is unknown until Q-SZ01. The topic is the outline topic, else the series name (the CSV rule). A daily job reminds about unplanned sessions of the next period.
3. **Club dictionary, type, subtype, warnings (phase 2; Q-SZ01 decided on #1021).** `activities/lib/szsp-dictionary.ts` holds the **provisional default** (types, subtypes, `billable`, training or match kind, proposed topics, the session-kind defaults), versioned with `SZSP_DEFAULT_DICTIONARY_VERSION` and marked provisional in the UI help text until a certified club's screenshots confirm it. Each certified club gets its own copy in the new table `activities_szsp_event_types` (DD-SZ04), seeded idempotently when the club turns certification on (subscriber of `club_core.settings.updated`, and lazily on the first dictionary or view read of a certified club without rows). The club administrator edits it in an `activities` widget on the settings page's `CLUB_SETTINGS_AFTER_FORM_SPOT`, shown as part of the "PZPN certification" group: a phone-friendly list with add, edit and deactivate, and the one-off "update to the new default" action when a newer default version exists. `Activity` and `Occurrence` get `szsp_event_type`, `szsp_event_subtype` (codes of the club's dictionary; null = inherit); the effective value is the session's, else the series', else the session kind's default when that code is active in the club's dictionary, else none ("choose the type"). The dictionary's proposed topic per subtype (REQ-SZ05) is used when the session has no outline topic. Pure `szspWarnings(session)` returns the rejection warnings; the session forms (panel and coach) show them, the view shows them per card. Planned fingerprints are versioned (DD-SZ07): a mark made in phase 1 (`v1`, without type and subtype) keeps being compared on the `v1` fields, so the switch to the real type does not flag every planned session as changed.
4. **Attendance and copied mark (phase 3, needs Q-SZ02).** The view shows each session's players in SZSP's order and SZSP's terms, from `pzpnAttendanceStatus` (the CSV rule) or the coordinator's override (`Attendance.szsp_status_override`); a "copied to SZSP" tick per session with a fingerprint of the statuses; the lock time; a job reminds 24 h before the lock.
5. **Outline reminder (phase 4).** At bronze and up a job reminds the group's coaches when a school session has no outline before SZSP's outline deadline.

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| **DD-SZ01** The view extends `/club/reports/pzpn` (M-O9) instead of a new route | same actors, same team and period pickers, same grant checks; one place for "PZPN" in the menu | a new `/club/szsp` page | a second page with the same filters and a menu item to explain; the CSV and the view serve the same copy job |
| **DD-SZ02** A team counts as the school's when its section has `pzpn_school` and the group kind is `team` | no sport field exists on sections or groups (`groups_groups.kind`, `club_core_sections`); a multi-section club may run a certified football school beside other sports | a sport field on sections; every team of the club | a sport field is a wider model change for one use; "every team" shows PZPN fields to a volleyball section |
| **DD-SZ03** Level and sections live in `club_core` (`ClubSettings`, `Section`), read by `activities` through `clubCoreSettings` and the section directory | club settings are `club_core`'s (D-050 §1); `activities` already reads them | a setting table in `activities` | splits club settings across modules and the settings page |
| **DD-SZ04** The SZSP dictionary is a **club-administrator-editable table in `activities`** (`activities_szsp_event_types`), seeded from a provisional versioned default in code (`activities/lib/szsp-dictionary.ts`); the screenshots of a certified club later only refresh the default seed and the "update to the new default" action (owner decision on #1021, 2026-12-02; supersedes the code-only dictionary of the first draft) | the real SZSP picker is not known yet (Q-SZ01); a club that sees SZSP every week can correct a label or add a subtype at once instead of waiting for a release; phase 2 ships now | the code-only dictionary of the first draft; the platform `dictionaries` module | code-only blocks phase 2 until screenshots arrive and makes every SZSP change a release; the `dictionaries` module has no parent type, billable or kind flags and is not enabled in this app. Residual risk (a club enters a value SZSP rejects) is the club's own SZSP picker and is mitigated by the warnings and the provisional default |
| **DD-SZ05** Type and subtype on both series and session; effective = session ?? series ?? kind default | most sessions of a series share the type; a single session (a control match in a training slot) differs | session only; series only | session only makes a coach set 40 sessions by hand; series only cannot express one different session |
| **DD-SZ06** Marks are columns on `activities_occurrences` (`szsp_planned_at/_by_person_id/_fingerprint`, `szsp_copied_at/_by_person_id/_fingerprint`) | one mark per session and kind, no history needed beyond the audit log; filters by "not planned" stay index-friendly | a `szsp_marks` table | a table for at most two rows per session, with joins in every job |
| **DD-SZ07** "Changed since marked" compares a versioned fingerprint stored at ticking (`v1:` + SHA-256 of date, start, end, place, topic and "cancelled or not"; `v2:` adds type and subtype from phase 2; the copied mark hashes the sorted `personId:status` pairs) with the current one computed on the same version's fields. The raw `planned → done` change is not part of it, only a cancellation (`pzpnScheduleStatus`) | works for every change path (panel edit, coach edit, series regeneration, cancellation, outline attached, place renamed, attendance save) without hooks in each; a phase release does not flag old marks | a subscriber clearing the mark on each change | many write paths across modules (the topic lives in `training`), easy to miss one; clearing loses who ticked it |
| **DD-SZ08** The version of a mark is the fingerprint the client saw: the marks route recomputes it and refuses a tick whose fingerprint differs; marks and the jobs' `*_reminded_at` writes do not touch the occurrence's `updated_at` | the user marks exactly the values they copied, including values outside the occurrence row (topic, place name, attendance); an open session edit form does not get a spurious 409 because someone ticked | the occurrence `updatedAt` as the version | misses changes not on the row and makes ticks collide with session edits |
| **DD-SZ09** Writing marks needs `activities.coach` plus the record grant (coach of the group, coordinator of the section, club administrator); reading needs the existing `activities.reports.view` / `view_own` | reuses the coach and coordinator role catalogues; no new feature IDs | a new `activities.szsp.manage` feature | a new feature in every role for the same people the existing grants already name |
| **DD-SZ10** Reminders are digests per recipient: planning per period, lock and outline per job run, stored as `szsp_lock_reminded_at` / `szsp_outline_reminded_at` on the session and as the dispatch idempotency key `szsp-plan:{personId}:{periodStart}`. Two club jobs only: the daily planning job (phase 1) and one hourly deadline job (phase 3, extended in phase 4) that returns at once for a club without a level | a coordinator of ten teams gets one message, not twenty; each session is reminded once; an hourly job per deadline kind would wake every club of the instance twice an hour for nothing | one notice per session (as `unstaffed-warning`); one job per reminder kind | floods coordinators; more sweeps for every club |
| **DD-SZ11** The attendance lock is counted from the session **end** (reversed 2026-12-12, #1526: it was counted from the start until then) | Q-SZ06 answered by the owner on #1016 (2026-12-12): a certified club's SZSP says "do 72h po godzinie zakończenia wydarzenia"; counting from the start showed "locked in SZSP" up to one session length too early. A session without an end time (none today: `end_at` is required) falls back to the start, so the lock is never later than SZSP's | from the start (the first draft) | the view and the reminder would call a session locked while SZSP still accepts its attendance |
| **DD-SZ12** The coordinator's per-child override of the SZSP status (Q-SZ02) is stored on `activities_attendances` and never changes Vereino's `actual` or `declared` | the SZSP status is a copy aid, not attendance; the pilot indicators and coach units must not move | changing `actual` | rewrites the club's own attendance for an external form |
| **DD-SZ13** The outline presence is read through a new optional DI resolver `trainingOutlinePresence` (or by extending `trainingOutlineTopics`) registered by `training` | `activities` does not read `training_outlines` (no cross-module ORM, DD-O06); without `training` the outline reminder is off | `activities` querying `training_outlines` | a cross-module read the engineering standards forbid |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| **SZSP** | PZPN's "System Zarządzania Szkółką Piłkarską" at certyfikacja-pzpn.laczynaspilka.pl; Vereino only links to it | — | — |
| **Certified club** | `ClubSettings.pzpn_certification_level` is not null | `club_core` | null → nothing of this spec shows; jobs skip the club |
| **Level** | `green` (Grassroots) or `bronze`, `silver`, `gold` (Elite: "higher levels") | `club_core` | unknown value rejected 400 |
| **School section / school team** | a section with `pzpn_school = true`; a team (`groups_groups.kind = 'team'`) of such a section | `club_core`, `groups` | a class group or a team of another section gets no PZPN field, warning or reminder |
| **School session** | a non-deleted occurrence of a school team in a certified club | `activities` | a session without a group (a club event) is no school session and is not listed; the `no_group` warning shows on such a session only when someone sets a PZPN type on it in the panel |
| **Microcycle (green)** | the calendar week Monday–Sunday in the club's time zone (Q-SZ03) | `club_core.timezone` | — |
| **Mesocycle (higher levels)** | the calendar month in the club's time zone (Q-SZ03) | same | — |
| **Planning deadline** | green: end of the day before the week's Monday (Sunday 23:59); higher: end of the day 7 days before the 1st of the month (Q-SZ03) | `activities/lib/szsp.ts` | — |
| **Planning reminder** | sent on the day 1 day before the deadline day (green: Saturday; higher: 8 days before the 1st) by the daily job, or on any later run up to the deadline when the earlier run missed | same | after the deadline no planning reminder for that period |
| **Attendance lock** | `end_at + 216 h` (green) or `end_at + 72 h` (higher), DD-SZ11, Q-SZ06; `start_at` when a session has no end after its start | `activities/lib/szsp-attendance.ts` | the view shows "locked in SZSP" after it; no reminder after it; the reminder job reads its window on `end_at` |
| **Attendance reminder due** | `lock − 24 h ≤ now < lock`, session `planned` or `done`, not cancelled, not marked copied, `szsp_lock_reminded_at` null | same | a session cancelled or copied in the meantime is skipped |
| **Outline deadline** | `start_at − 3 h` at bronze, silver, gold; none at green | same | — |
| **Outline reminder due** | at `start_at − 27 h` (24 h before the outline deadline, Q-SZ07), or at the first run after the session is created when it is created later; until the outline deadline; session `planned`; no outline for the session or its series | same + `training` resolver | without `training` registered: never due |
| **SZSP dictionary** | the club's rows of `activities_szsp_event_types`: types (`parent_code` null) and subtypes (`parent_code` = a type's code), each with label, `billable`, kind `training` or `match`, proposed topic, `active`; codes unique per club and immutable once created | `activities` (club rows), seeded from `activities/lib/szsp-dictionary.ts` | a deactivated code stays valid on the series and sessions that carry it and shows "inactive in the club's dictionary"; it cannot be chosen for a new value (400 `szsp_code_inactive`) |
| **Effective PZPN type / subtype** | `occurrence.szsp_event_type ?? activity.szsp_event_type ?? kindDefault(activity.type)`, where the kind default counts only when that code is active in the club's dictionary; same for the subtype | `activities/lib/szsp-dictionary.ts` + the club's dictionary | a stored code missing from the club's dictionary shows as "unknown in SZSP" with the `unknown_type` warning; no default → "choose the type in SZSP" without a copy button |
| **Rejection warnings** | `match_as_training` (activity type `match` or `tournament` with a training type: "SZSP rejects a league or championship match entered as a training — use this type only for a control or friendly match"); `over_two_hours` (`end_at − start_at > 120 min`); `unknown_type` (stored code not in the club's dictionary). `match_as_training` uses the dictionary's kind flag of the type, `not billable` its `billable` flag. No "no team" warning: `group_id` is not null on every session | `szspWarnings` (pure) | warnings only; save never blocked |
| **SZSP topic** | outline topic (`trainingOutlineTopics`) ?? the subtype's proposed topic (phase 2) ?? the series name | `activities/lib/szsp.ts` | — |
| **Late session** | a school session created or moved into a period after that period's planning deadline | `activities/lib/szsp.ts` | the view flags it "added after the SZSP planning deadline" so the coach knows SZSP may refuse it; no reminder |
| **SZSP attendance status** | `override ?? pzpnAttendanceStatus(facts, start_at)`: present/late → present; absent with a final "no" declared before the start → excused; other absent → absent; not marked → empty | `activities/lib/pzpn-export.ts` + `Attendance.szsp_status_override` | players not yet marked do not block the "copied" tick; the card shows "N players not marked" |
| **Planned fingerprint** | `v1:` SHA-256 of `date|start|end|place|topic|cancelled`; `v2:` (phase 2) adds `type|subtype` — as shown in the view (DD-SZ07) | `activities/lib/szsp.ts` | mismatch on the mark's own version → "changed since marked" |
| **Copied fingerprint** | SHA-256 of the sorted `personId:SZSP status` pairs as shown | same | mismatch → "changed since marked" |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Club administrator | set the level and the school sections; edit the club's SZSP dictionary (phase 2); everything a coordinator may do, in every section | own club (organization); the dictionary write also needs the `club_admin` grant | `club_core.manage` (settings); `activities.manage` (dictionary); `activities.reports.view`, `activities.coach` |
| Section coordinator | view and mark the sessions of every school team of own sections; override a child's SZSP status; receive planning and lock reminders | sections of the `coordinator` grant (`personScope`) | `activities.reports.view`, `activities.coach` |
| Group coach / assistant | view and mark the sessions of own school teams; set type and subtype on own sessions through the existing coach session edit; receive planning, lock and outline reminders | `coached_group_ids` of the `coach` grant | `activities.reports.view_own`, `activities.coach` |
| Guardian, participant | nothing new | — | — |

Trusted `tenantId` and `organizationId` come from the session's auth context in every route and from the club job's scope in every worker (`jobCommandContext`), as in the existing PZPN export. A team outside the caller's grant answers 404, never 403 (D-034). No system-scope operation.

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Certification level, school sections | extend | `club_core` (`ClubSettings`, `Section`, settings and sections routes, `ClubSettingsForm`) | `clubCoreSettings` DI service; member profile `club.pzpnLevel` | club settings are `club_core`'s |
| PZPN type/subtype, warnings | extend | `activities` (`Activity`, `Occurrence`, panel and coach session forms) | — | sessions are `activities`' |
| Club SZSP dictionary | app-own (new table) | `activities` (`activities_szsp_event_types`, `lib/szsp-dictionary.ts` default) | widget on `CLUB_SETTINGS_AFTER_FORM_SPOT` of `/backend/club/settings`; subscriber of `club_core.settings.updated` for the seed | the codes are written on `activities` rows; `club_core` only owns the level (DD-SZ03, DD-SZ04) |
| Do SZSP view and marks | extend | `activities` (`/club/reports/pzpn`, `services/pzpn-export.ts`, `lib/pzpn-export.ts`) | new read and command routes | the CSV export already reads the same data with the same grants |
| SZSP attendance status | reuse + extend | `activities` (`pzpnAttendanceStatus`, `Attendance`) | — | one rule for CSV and view |
| Reminders | reuse | `foundation` club jobs, `foundationDispatch` (e-mail), platform `notifications` (in-app) | `declareClubJobs`, `defineEmailTemplate`, `notifications.ts` | the existing reminder pattern (`people:medical-reminders`, `activities:warn-unassigned-sessions`) |
| Recipients | reuse | `activities/services/directory.ts` (`coachNeededHandlerIds`, `rosterOn`) | — | same "coaches of the group + coordinators of the section, else administrators" set as the unstaffed warning |
| Outline presence | reuse | `training` | optional DI resolver (DD-SZ13) | no cross-module ORM |
| Audit | reuse | platform action log through commands | — | who ticked, who overrode |

## Architecture and Data Flow

```text
club admin -> PUT /api/club_core/settings {pzpnCertificationLevel, pzpnSchoolSectionIds, updatedAt} -> settings command, one transaction -> club_core_club_settings, club_core_sections.pzpn_school
coach/coordinator -> /club/reports/pzpn -> GET /api/activities/szsp/sessions?groupId&from&to
                                         -> services/szsp-view.ts -> occurrences, activities, attendances, places, people names
                                                                   -> clubCoreSettings (level), trainingOutlineTopics (topic)
                  -> POST /api/activities/szsp/marks -> command activities.szsp.mark -> occurrence marks (+ action log)
                  -> PUT /api/activities/szsp/attendance-override -> command activities.szsp.attendance_override (phase 3)
club admin -> /backend/club/settings (activities widget, phase 2) -> GET/POST/PUT /api/activities/szsp/dictionary[/{id}] -> commands activities.szsp.dictionary.* -> activities_szsp_event_types
club_core.settings.updated (level set) -> activities subscriber -> seed the club's dictionary from the default when it has no rows (idempotent)
club job activities:szsp-planning-reminders (daily 08:00) -> unplanned school sessions of the next period -> digest per recipient
club job activities:szsp-deadline-reminders (every 60 min) -> level null? stop
                                                            -> sessions in lock window -> digest per recipient, set szsp_lock_reminded_at (phase 3)
                                                            -> sessions in outline window without outline -> digest, set szsp_outline_reminded_at (phase 4)
digests -> platform notifications (in-app) + foundationDispatch.enqueue(idempotencyKey) -> e-mail in the recipient's language
```

- **Module boundaries:** `club_core` owns the setting; `activities` owns everything else; `training` contributes only through an optional resolver. No new module, no cross-module ORM relation.
- **Extension points:** the existing `/club/reports/pzpn` page, the session forms, the member-profile club fields, club jobs, notification types, e-mail templates.
- **Alternatives considered:** CSV only (exists; gives no marks, no change detection, no reminders); a new module `szsp` (it would read `activities_*` tables across modules).
- **Compatibility:** the CSV routes, columns and `pzpnEventType` stay as they are (V-O1); all new columns are nullable or default false; new response fields are additive. No breaking change (BACKWARD_COMPATIBILITY.md: additive optional fields on existing routes, new routes, new notification types).

## User Journeys

### Journey J-SZ01 — The administrator turns the school on

1. The club administrator opens `/backend/club/settings`, section "PZPN certification".
2. Picks the level "Bronze"; the club has two sections, so the form lists them with a tick "part of the certified school"; ticks "Piłka nożna".
3. Saves; the form confirms. The coaches of that section's teams now see the "Do SZSP" list and PZPN fields; nothing changes for the other section.
4. Turning the level off hides everything again; marks and type values stay stored and reappear when it is turned on (no data deleted). A conflict (someone saved meanwhile) answers 409 with the platform conflict message.

### Journey J-SZ02 — The coach plans the next week in SZSP (green)

1. Saturday 08:00 the coach of U10 gets "3 sessions of U10 next week are not marked as planned in SZSP — deadline Sunday" in the app and by e-mail, with a link to `/club/reports/pzpn?groupId=…&from=…&to=…`.
2. On a computer the coach opens SZSP in one tab and the view in another; for each session copies type, subtype, date, start, end, place and topic with the copy buttons.
   In phase 1 the type and subtype show the session kind with "choose the type in SZSP" and no copy button; from phase 2 they come from the club's dictionary with copy buttons (Q-SZ01, REQ-SZ12).
3. Ticks the three sessions (or "Mark all shown as planned"); each shows "Planned in SZSP — J. Nowak, 6 Dec 10:12".
4. Wednesday the coordinator moves one session to another pitch; the view shows "Changed since marked" on it. The coach updates SZSP and ticks again.
5. A session whose values changed between loading and ticking (a fingerprint mismatch) is refused: a single tick answers 409, "Mark all" marks the others and lists the refused ones; the message says "This session changed — check it and tick again" and the card reloads.
6. A session the coordinator adds on Monday for this week shows "added after the SZSP planning deadline".

### Journey J-SZ03 — The coach sets the PZPN type of a control match (phase 2)

1. A U12 match series (kind `match`) proposes the SZSP type "Mecz" without a subtype (not billable). For Saturday's game, a control match, the coach opens that session's edit and picks the subtype "Mecz kontrolny"; the form proposes the topic "mecz kontrolny" (values from the club's dictionary, seeded from the default of PZPN's manuals, #1342).
2. Had the coach picked the type "Trening" instead, the form shows the `match_as_training` warning: "SZSP rejects a league or championship match entered as a training — use this type only for a control or friendly match". The coach can still save.
3. The session lasts 2 h 30 min: the form also shows "SZSP rejects sessions longer than 2 hours"; the coach saves anyway or shortens it.
4. A sparring series (kind `sparring`) proposes "Mecz" / "Mecz kontrolny" with topic "sparing" directly, without a warning. An internal game is filed as "Mecz" / "Jednostka treningowa w formie meczu (gra wewnętrzna)" (topic "gra wewnętrzna"); it is not billable (criteria of 2026-09-01, 7.13.9: an internal game cannot replace a training unit).

### Journey J-SZ06 — The administrator corrects the club's SZSP dictionary (phase 2)

1. After turning the level on (J-SZ01), the club administrator sees below the form, in "PZPN certification", the club's SZSP types and subtypes seeded from Vereino's default, with the help text "Provisional list — check it against the type picker in SZSP".
2. SZSP calls a subtype differently: the administrator edits its label; SZSP has a subtype the list lacks: the administrator adds it under its type, with "counts for coach pay" and the proposed topic.
3. The administrator deactivates a subtype the school never uses; sessions that already carry it keep it and show "inactive in the club's dictionary"; it is no longer offered in the forms. Deleting it is offered only while no series or session uses it.
4. When Vereino ships a newer default (after the certified club's screenshots), the list offers "Update to the new default" (#1306) while the club's list differs from it. A dialog first shows four groups — added, renamed or changed, removed (unused and unchanged), kept and marked (used by N series / sessions, or the club's own change) — and nothing changes until the administrator confirms. A preview gone stale (a row edited since) answers 409 and reloads. The club's own entries and edits stay as they are; used entries are never removed and show "Not in the current default".

### Journey J-SZ04 — The coordinator copies attendance before the lock (phase 3)

1. 48 h after a session ends (higher level, lock 72 h after the end) the coordinator gets "Attendance of 2 sessions locks in SZSP within 24 h" with links.
2. In the view each session lists the players by surname, first name with "present / excused / absent"; a child who declared an absence after the start shows "absent".
3. The coordinator knows the parent called the coach before the session and switches the child to "excused" (stored as an override, audited; Vereino's attendance unchanged).
4. After copying into SZSP the coordinator ticks "Copied to SZSP". After 72 h the card shows "Locked in SZSP".

### Journey J-SZ05 — The outline reminder (phase 4)

1. At silver, a session tomorrow 17:00 has no outline; at 14:00 today (27 h before) the coach and the section coordinator get "No outline for U12 tomorrow 17:00 — SZSP needs it by 14:00 tomorrow" with a link to the session page, where the outline widget offers to create or attach one.

## UI and Interaction Contracts

References read: `.ai/guides/backend-ui.md`; the existing `/club/reports/pzpn` (`ClubPzpnPage.tsx`, member-page Tailwind layout), the coach session page and its edit page (`/club/occurrences/[id]`, `/club/occurrences/[id]/edit`), the panel club settings page (`club_core/backend/club/settings/page.tsx` with `ClubSettingsForm`, `CrudForm`), the panel session form in `activities/backend/activities/occurrences/…`. No cross-record reference is typed by hand: the team picker is the existing one of the PZPN page (own teams option source), the sections are a checkbox list of the club's sections by name.

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| `/backend/club/settings` — group "PZPN certification" | level select (not certified / green / bronze / silver / gold); school sections checkboxes; help text with SZSP link | `GET/PUT /api/club_core/settings`, sections update | the same form's `liftsEnabled` and outline library level fields | `CrudForm` group | loading, error, conflict (409), success, permission denied | REQ-SZ01 |
| `/club/reports/pzpn` — "Do SZSP" list | per-session cards; copy per field; tick planned / copied; "mark all shown as planned"; per-child status override (coordinator, phase 3) | `GET /api/activities/szsp/sessions`; `POST /api/activities/szsp/marks`; `PUT /api/activities/szsp/attendance-override` | the same page (team + period + CSV) and `ClubAttendancePage.tsx` (player list on the phone) | member page Tailwind + `@vereino/ui` (cards, checkbox, status chip with status variants, copy button), `apiCall` | loading, empty (no sessions in the period), not certified / not a school team (list hidden, CSV only), error with retry, conflict (409 per card), success toast, keyboard | REQ-SZ02, 03, 06, 07, 08 |
| Session forms: panel series and session `CrudForm`, coach `/club/occurrences/[id]/edit` | PZPN type and subtype selects (school sessions only), proposed default, warnings list | existing activity and occurrence routes with new optional fields | the same forms' place and coach fields | `CrudForm` (panel); the coach edit form's existing controls | loading, validation, warnings (non-blocking), conflict | REQ-SZ05, 06 |
| `/backend/club/settings` — "PZPN certification" SZSP dictionary (phase 2, `activities` widget on `CLUB_SETTINGS_AFTER_FORM_SPOT`, shown only while the level is set) | list of types with their subtypes; add, edit, deactivate/reactivate, delete an unused entry; "update to the new default" when a newer default version exists; provisional help text | `GET/POST /api/activities/szsp/dictionary`, `PUT/DELETE /api/activities/szsp/dictionary/{id}`, `POST /api/activities/szsp/dictionary/update-default` | the same page's `CrudForm` groups; `DataTable` row actions | `@open-mercato/ui` list + dialog form (`CrudForm` in a dialog), `apiCall`, status variant chip for inactive | loading, empty (not seeded yet → seed action), error, conflict (409 per row), success, permission denied, 375 px stacked rows, keyboard | REQ-SZ12 |
| Notifications and e-mails | digest with links into the view or the session page | platform notifications, `foundationDispatch` | `activities.session_without_coach`, `people.medical_expiring` | platform notification panel, `defineEmailTemplate` | — | REQ-SZ04, 09, 10 |

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Coach | existing club menu → "PZPN" (`/club/reports/pzpn`; label unchanged) | none new | reminder notification → view prefiltered → tick (2 clicks) |
| Coordinator | same; panel unchanged | none new | reminder → view → override / tick (≤3 clicks) |
| Club administrator | panel → Club → Settings → "PZPN certification" | none new | settings → level → save (3 clicks) |

| Surface / widget | Empty state guidance and action | Responsive behavior | Keyboard / focus behavior |
|---|---|---|---|
| Do SZSP list | "No sessions of this team in the period" + change the period | one card per session, fields stacked at 375 px; two-column fields from `md`; the player list collapses per card | the tick is a labelled checkbox; copy buttons announce "Copied" through a polite live region; a 409 moves focus to the card's message |
| Settings group | help text: "Only for schools certified by PZPN" + link to SZSP | form default | form default |

### `/club/reports/pzpn` — PZPN (certified school, school team selected)

```text
┌──────────────────────────────────────────────────────┐
│ PZPN                                                  │
│ Team [U10 Orły ▾]   Period [1 Dec] – [31 Dec]         │
│ [Schedule (CSV)] [Attendance (CSV)]                   │
├──────────────────────────────────────────────────────┤
│ Do SZSP · green level · planning deadline Sun 7 Dec   │
│ 3 not planned · 1 changed since marked · 2 warnings   │
│ [Mark all shown as planned]                           │
├──────────────────────────────────────────────────────┤
│ Mon 8 Dec · 17:00–18:30                    ⚠ 1        │
│ Type      Trening regularny         [Copy]            │
│ Subtype   W formie meczu            [Copy]            │
│   phase 1: "Training — choose the type in SZSP", no copy│
│ Date      2026-12-08                [Copy]            │
│ Start/End 17:00 / 18:30             [Copy] [Copy]     │
│ Place     Orlik Słoneczna           [Copy]            │
│ Topic     Prowadzenie piłki         [Copy]            │
│ ☑ Planned in SZSP — J. Nowak, 6 Dec 10:12             │
│ ▸ Attendance (12) · locks Tue 16 Dec 17:00            │
│     Kowalska Anna     Obecny                          │
│     Nowak Piotr       Usprawiedliwiony [Change ▾]     │
│ ☐ Copied to SZSP                                      │
└──────────────────────────────────────────────────────┘
```

- **Behavior:** the period defaults to the next planning period at green (next week) and to the next month at higher levels when the page is opened from a planning reminder, else the current month as today; max 3 months for the list (the CSV keeps its 1 year). Sorted by start. Statuses and PZPN values are Polish always (they are PZPN's values, as in the CSV); labels in the user's language. Ticks send the fingerprint the card showed (DD-SZ08); a single tick refused with 409 reloads that card; "Mark all shown" sends every shown unmarked session in one request and gets per-session results, then reloads the refused cards. The existing test ids of the page (`club-pzpn-*`, asserted by `TEST-O08-pzpn-exports` and `TEST-J10-trial-session`) keep their meaning; the new list uses `club-szsp-*` ids.
- **Responsive and accessibility:** works at 375 px (phone-first for ticking; copying is easier on a computer, D-050 §3); every copy button has an accessible name "Copy {field}"; warnings are text with an icon, not colour only.
- **Localization:** keys under `activities.club.szsp.*`, `club_core.settings.pzpn.*`, notification and e-mail texts in `en.json` and `pl.json`.
- **Design-system and theming:** `@vereino/ui` and semantic tokens; status chips use status variants (never `brand`); light and dark verified.

## Data Models

All columns are additive and nullable (or default false); each migration sets `lock_timeout` like `Migration20261129001146_people.ts`. Phase 2 adds one table, `activities_szsp_event_types` (approved with the phase-2 columns on #1021, 2026-12-02); it joins `activities/lib/club-tables.ts` in the same PR, so `club_core export-club` / `delete-club` cover it.

### `club_core_club_settings` (phase 1)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `pzpn_certification_level` | text, null | per organization row | no | `green | bronze | silver | gold` or null; `updated_at` is the version |

### `club_core_sections` (phase 1)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `pzpn_school` | boolean, not null, default false | — | no | set from the settings form; ignored while the level is null |

### `activities_occurrences` (phases 1, 2, 3, 4)

| Field | Type / nullability | Phase | Lifecycle and validation |
|---|---|---|---|
| `szsp_planned_at`, `szsp_planned_by_person_id`, `szsp_planned_fingerprint` | timestamptz / uuid / text, null | 1 | set together by `activities.szsp.mark`, cleared together on untick |
| `szsp_event_type`, `szsp_event_subtype` | text, null | 2 | codes of the club's dictionary (`activities_szsp_event_types`, Q-SZ01); null = inherit |
| `szsp_copied_at`, `szsp_copied_by_person_id`, `szsp_copied_fingerprint` | timestamptz / uuid / text, null | 3 | as the planned mark |
| `szsp_lock_reminded_at` | timestamptz, null | 3 | set by the lock part of `activities:szsp-deadline-reminders` in the same transaction as the digest enqueue |
| `szsp_outline_reminded_at` | timestamptz, null | 4 | set by the outline part of the same job |

No new index: the jobs read school teams' sessions in a bounded `start_at` window through the existing `activities_occurrences_org_group_start_idx` (`organization_id`, `group_id`, `start_at`), after returning at once for a club without a level. Marks and the `*_reminded_at` writes are plain updates of their own columns that do not bump the occurrence's `updated_at` (DD-SZ08), so an open session edit form never gets a 409 because of them.

### `activities_activities` (phase 2)

`szsp_event_type`, `szsp_event_subtype` — text, null; the series default.

### `activities_szsp_event_types` (phase 2, new table)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `id` | uuid, pk | — | no | — |
| `tenant_id`, `organization_id` | uuid, not null | unique (`organization_id`, `code`); index (`organization_id`, `parent_code`, `sort_order`) | no | from the auth context or the job scope |
| `code` | text, not null | unique per club | no | `[a-z0-9_]{1,40}`; immutable after creation (it is what series and sessions store) |
| `parent_code` | text, null | — | no | null = a type; else the code of an active or inactive type of the same club (a subtype); one level only |
| `label` | text, not null | — | no | 1–120 chars; SZSP's wording, Polish |
| `kind` | text, not null | — | no | `training` or `match`; drives `match_as_training` |
| `billable` | boolean, not null, default true | — | no | "counts for coach pay"; drives "not billable" (Q-SZ04) |
| `proposed_topic` | text, null | — | no | subtypes only; ≤ 120 chars |
| `active` | boolean, not null, default true | — | no | inactive = not offered, still valid where stored |
| `sort_order` | integer, not null, default 0 | — | no | — |
| `default_version` | text, null | — | no | the default version an entry was seeded from; null = added by the club |
| `created_at`, `updated_at` | timestamptz, not null | — | no | `updated_at` is the version (409 on stale) |

Deletion is a hard delete allowed only while no `activities_activities` or `activities_occurrences` row of the club carries the code (else 409 `szsp_code_in_use`, deactivate instead). The default seed and "update to the new default" insert with `ON CONFLICT (organization_id, code) DO NOTHING`, so a re-run or a race adds nothing twice.

### `activities_attendances` (phase 3)

`szsp_status_override` — text, null (`present | excused | absent`); who and when are in the action log of `activities.szsp.attendance_override`. Only a child with an attendance row can be overridden (a child on the roster without a row shows an empty status and "not marked"; the coach marks attendance first). Covered by the existing departure and club-deletion contributors of `activities_attendances` (same row).

Person ids in marks reference `people` by id only (no ORM relation); names are resolved for display through the existing directory. No sensitive data beyond what the CSV export already shows (names, birth date stays CSV only, not in the view).

## API, Command, and Error Contracts

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| `GET` | `/api/club_core/settings` (existing) | `club_core.view` | — | + `pzpnCertificationLevel` | — | REQ-SZ01 |
| `PUT` | `/api/club_core/settings` (existing) | `club_core.manage` | + `pzpnCertificationLevel` (enum or null), `pzpnSchoolSectionIds` (uuid[], sections of the club) | 200; the settings command writes the level and every section's `pzpn_school` in one transaction, versioned by the settings' `updatedAt` (the only write path for the flag) | 400 `pzpn_level_invalid`; 404 `section_not_found` for a section of another club; 409 version | REQ-SZ01 |
| `GET` | `/api/people/me` (existing) | `people.self` | — | + `club.pzpnLevel`, `club.pzpnSchoolSectionIds` | — | REQ-SZ01 |
| `GET` | `/api/activities/szsp/sessions` (new, custom guarded) | `activities.reports.view` or `view_own` + grant on the group | `groupId`, `from`, `to` (≤ 92 days), `page`, `pageSize` (≤ 100) | `{ items, total, page, pageSize, totalPages, level, planningDeadline }`; item: `occurrenceId, date, start, end, place, kind, type, subtype, typeSource (session/series/default; phase 2), topic, cancelled, billable, warnings[], lateForPlanning, plannedFingerprint, planned{at, by}, plannedChanged, copiedFingerprint, copied{at, by}, copiedChanged, lockAt, attendance[]{personId, lastName, firstName, status, overridden, attendanceUpdatedAt}` (attendance and copied from phase 3) | 400 period; 403 `scope_denied` without the feature; 404 group outside the grant (`report_group_not_found`, as the CSV routes), not a school team or club not certified (`szsp_not_enabled`) | REQ-SZ02, 03, 06, 07, 08 |
| `POST` → `activities.szsp.mark` | `/api/activities/szsp/marks` (new) | `activities.coach` + grant on each session's group | `{ mark: 'planned' | 'copied', value: boolean, sessions: [{ occurrenceId, fingerprint }] }` (1–100; `fingerprint` is the one the view returned; ignored when `value` is false) | one session: 200 `{ occurrenceId, at, by }`, or **409** `szsp_mark_stale` when the fingerprint differs. Several sessions: 200 `{ results: [{ occurrenceId, ok: true, at } \| { occurrenceId, ok: false, error: 'szsp_mark_stale' }] }`. Action log entry per marked session; undoable (inverse mark) | 400; 403 without the feature; 404 when any session is outside the grant or not a school session (whole request refused, nothing written); `copied` before phase 3 is 400 `szsp_mark_unavailable` | REQ-SZ03, 08 |
| `PUT` → `activities.szsp.attendance_override` | `/api/activities/szsp/attendance-override` (new, phase 3) | `activities.reports.view` + `activities.coach`, with a coordinator or club administrator grant on the section | `{ occurrenceId, personId, status: 'present' | 'excused' | 'absent' | null, updatedAt }` (the attendance row's version) | 200; action log; undoable | 403 `scope_denied` for a coach (no `activities.reports.view`); 404 outside the grant or no attendance row for the person; 409 version | REQ-SZ07 |
| existing activity and occurrence create/update (panel `makeCrudRoute`, coach edit) | — | unchanged | + optional `szspEventType`, `szspEventSubtype` (codes of the club's dictionary or null; the subtype must belong to the type) | response + same fields and `szspWarnings` | 400 `szsp_code_unknown` (not in the club's dictionary), `szsp_code_inactive` (newly chosen inactive code; a kept stored value passes), `szsp_subtype_mismatch` | REQ-SZ05, 06 |
| `GET` | `/api/activities/szsp/dictionary` (new, phase 2) | `activities.reports.view` or `view_own` (forms and view read it); club certified | `includeInactive` | `{ items, total, page, pageSize, totalPages, defaultVersion, seededVersion, newerDefaultAvailable }`; item `id, code, parentCode, label, kind, billable, proposedTopic, active, sortOrder, inUse, updatedAt`; seeds lazily when the certified club has no rows | 404 `szsp_not_enabled` | REQ-SZ12 |
| `POST` → `activities.szsp.dictionary.create` | `/api/activities/szsp/dictionary` (new, phase 2) | `activities.manage` + `club_admin` grant | `{ code, parentCode, label, kind, billable, proposedTopic, sortOrder }` | 201 item; action log; undoable | 400 validation; 404 `szsp_not_enabled` or unknown parent; 409 `szsp_code_taken` | REQ-SZ12 |
| `PUT` → `activities.szsp.dictionary.update` | `/api/activities/szsp/dictionary/{id}` (new, phase 2) | same | `{ label, kind, billable, proposedTopic, active, sortOrder, updatedAt }` (code and parent immutable) | 200 item; action log; undoable | 404 entry of another club; 409 version | REQ-SZ12 |
| `DELETE` → `activities.szsp_event_types.delete` | `/api/activities/szsp/event-types/{id}` (#1639; the code's path and command id) | same | `updatedAt` (body, query or lock header) | 200; action log; undoable (re-create) | 404; 409 version; 409 `szsp_code_in_use` (a series or session carries it, or a subtype hangs under the type) | REQ-SZ12 |
| `GET` | `/api/activities/szsp/event-types/default-update` (#1306; the code's path, not `dictionary/update-default`) | `activities.manage` + `club_admin` grant | — | 200 `{ offered, seeded, version, fingerprint, added, changed, removed, kept }` (the preview; `kept` items carry `inCurrentDefault`, `changedByClub`, `usage`, `hasSubtypes`) | 403 | REQ-SZ12 |
| `POST` → `activities.szsp_event_types.update_default` | `/api/activities/szsp/event-types/default-update` (#1306) | same | `{ version, fingerprint }` (from the preview) | 200 counts; one transaction, one action-log entry (`activities.szsp_dictionary`, dictionary before and after); not undoable | 409 `szsp_default_update_stale` (rows or default changed since the preview); 409 `szsp_default_update_none` (nothing to update) | REQ-SZ12 |

Error codes go to `activities/lib/error-codes.ts` (`szsp_not_enabled`, `szsp_period_invalid`, `szsp_mark_unavailable`; phase 2: `szsp_code_unknown`, `szsp_code_inactive`, `szsp_subtype_mismatch`, `szsp_code_taken`, `szsp_code_in_use`, `szsp_default_stale`) and `club_core/lib/error-codes.ts` (`pzpn_level_invalid`). Every new route declares per-method `metadata` and `openApi` and gets probes in `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/activities.json` (club B group or session id → 404). The CSV routes do not change.

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| club job `activities:szsp-planning-reminders`, `dailyAt 08:00` (phase 1) | `activities` | recipients | for certified clubs: per school team, the sessions of the next period without a planned mark, while today is within [reminder day, deadline day]; one notice `activities.szsp_planning_due` and one e-mail per recipient listing teams and counts | e-mail key `szsp-plan:{personId}:{periodStart}` (`dispatch.existingKeys`); in-app group key the same; a re-run sends nothing new |
| club job `activities:szsp-deadline-reminders`, `everyMinutes 60` (phase 3; phase 4 adds the outline part) | `activities` | recipients | returns at once for a club without a level; lock part: sessions with the attendance reminder due, one digest `activities.szsp_attendance_lock_due` per recipient per run; outline part (bronze and up): sessions with the outline reminder due and no outline per `trainingOutlinePresence`, one digest `activities.szsp_outline_due` per recipient per run | `pg_advisory_xact_lock` per club run; `szsp_lock_reminded_at` / `szsp_outline_reminded_at` set in the same transaction as the enqueue; e-mail keys `szsp-lock:{personId}:{hash of sorted session ids}` and `szsp-outline:{personId}:{hash}` |
| `club_core.settings.updated` (phase 2) | `club_core` | `activities` subscriber `activities:szsp-seed-dictionary` | when the club's level is set and the club has no dictionary rows: insert the current default | post-commit; idempotent (`ON CONFLICT DO NOTHING`); the lazy seed on the first read covers a missed event; no row removed when the level is cleared |
| level or session changes | — | — | no event; the view recomputes fingerprints | action log of the commands |

Recipients: `coachNeededHandlerIds` (coordinators of the section, the club administrators when none) plus the coaches and assistants on the group's roster on that day (`rosterOn`), deduplicated by person; only people with an account get the in-app notice; e-mail goes to every recipient with an address, in `localeForPerson`. The jobs skip clubs without a level in their first query; a club whose level is removed stops getting reminders at the next run.

## Security, Privacy, and Compliance

- **Authorization:** features above plus the record grant from `personScope`; never role names. The override is a coordinator's or administrator's action only (a coach cannot set "excused" for own group, Q-SZ02 default).
- **Tenant isolation:** all reads and writes filter by the caller's tenant and organization; ids from another club answer 404 (isolation probes, `ISSUE-628-cross-club-isolation`).
- **Sensitive data:** the view shows names already in the CSV export; no PESEL, no birth date on screen, no PZPN credentials anywhere (REQ-SZ11). E-mails carry team names, dates and counts only, no child names.
- **Abuse and failure modes:** bulk marks capped at 100; marks are idempotent; a stale tick is a 409; reminders are once per key; no outbound call to PZPN.
- **Programme rules:** nothing in Vereino reads from or writes to SZSP; the help text says the copy is manual (D-050 *Consequences*, marketing line).

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-SZ01 | integration | club with two sections, admin | set level bronze + one school section via API and the settings form; turn off | settings persisted; `/api/people/me` exposes them; 409 on stale version; not-certified club: `/api/activities/szsp/sessions` 404 `szsp_not_enabled`, page shows CSV only | REQ-SZ01 |
| TEST-SZ02 | integration (browser, 375 px and desktop) | green club, school team with 3 sessions, coach | open view; copy buttons; tick one, "mark all"; edit a session's place as coordinator; reload | fields in SZSP order; marks with who/when; "changed since marked" after the edit; a tick with a stale fingerprint → 409 message, "mark all" with one stale session → others marked, stale one listed; a session added after the deadline flagged; other club's group id → 404; existing `club-pzpn-*` assertions of TEST-O08 still pass | REQ-SZ02, 03 |
| TEST-SZ03 | integration | green club, next-week sessions unmarked; job clock on Saturday | run `activities:szsp-planning-reminders` twice | one notice and one e-mail per recipient (coach + coordinator), none on the second run; none for a non-school team; none after marking | REQ-SZ04 |
| TEST-SZ04 | integration | silver club (dictionary seeded from the default, the 13 subtypes of #1342); series training + single control match 2 h 30 min | set types via panel form and coach edit | effective type and source; warnings `over_two_hours`, `match_as_training` (from the dictionary's kind flag; none for the internal game under "Mecz"); "not billable" from the flag; unknown code 400 `szsp_code_unknown`; inactive code 400 for a new value, kept on a session that already has it | REQ-SZ05, 06 |
| TEST-SZ09 | integration (browser, 375 px and desktop) | club turns the level on; admin, coach | level on → dictionary seeded once (subscriber + lazy read); admin edits a label, adds a subtype, deactivates one used by a session, tries to delete it, deletes an unused one; "update to the new default" with a faked newer version; coach calls the write routes | seeded rows equal the default; edits persisted and audited; the used code deactivates but deletion answers 409 `szsp_code_in_use`; update follows REQ-SZ12 (rules of #1306, covered by TEST-SZ10); coach writes → 403; stale `updatedAt` → 409; club B entry id → 404 | REQ-SZ12 |
| TEST-SZ05 | integration (browser) | higher-level club, session with marks and a declaration before and after the start | view attendance; coordinator overrides one child; coach tries to override | order by surname; statuses per mapping; override persisted and audited; coach: control hidden and the route answers 403 `scope_denied`; `actual` unchanged; "changed since marked" after an attendance save | REQ-SZ07, 08 |
| TEST-SZ06 | integration | higher-level club; session started 49 h ago, not copied; another copied | run `activities:szsp-deadline-reminders` twice | one digest for the first session only; `szsp_lock_reminded_at` set; no reminder after the lock | REQ-SZ09 |
| TEST-SZ07 | integration | silver club with `training`; sessions with and without outline, 27 h ahead; green club | run `activities:szsp-deadline-reminders` | reminder to the coach and the section coordinator only for the silver session without outline; none at green | REQ-SZ10 |
| TEST-SZ10 | integration (API + browser, 375 px and desktop, en and pl) | club seeded with `2026-12-02-provisional` (dictionary probe), `mecz` renamed by the club, an own code, one session under `turniej`; admin, coach | preview; coach on both routes; apply with a stale fingerprint and another version; browser: open the dialog by keyboard, cancel, confirm against a stale preview, confirm | preview: added `trening_pelny_obszar`, `wydarzenie_zagraniczne`; renamed `oboz`; removed `inne`; kept `turniej` (used by 1 session) and `mecz` ("Your change kept"); own code not listed; coach 403; stale → 409, nothing changes, the dialog reloads the preview; after confirming: rows = current default + `turniej` + own entries, the session's type, warnings and fingerprints unchanged, list marks, no longer offered (repeat → 409 `szsp_default_update_none`) (#1306) | REQ-SZ12 |
| TEST-SZ08 | unit | — | `szsp.ts`, `szsp-dictionary.ts` (default, published default history, kind defaults, effective type against a club dictionary, the default-update plan of #1306 — added, changed, removed, kept), `szspWarnings`, fingerprints, deadlines (DST weeks), lock times | 100 % coverage | REQ-SZ03–10, 12 |

Each new route is also probed by `ISSUE-628-cross-club-isolation` through the inventory. REQ-SZ11 is checked by review (no PZPN host, credential field or outbound call in the diff) and by TEST-SZ01's page assertion that only a plain link to SZSP exists.

## Implementation Phases

### Phase 1 — Certification setting, Do SZSP schedule view, planned mark, planning reminders

- **Depends on:** none (migrations approved, Q-SZ08)
- **Outcome:** a certified club's coach copies next week's sessions into SZSP from one screen, ticks them, and is reminded before the planning deadline.
- **Why this order / value delivered:** the planning deadline is the first one each period and needs no SZSP dictionary or attendance decision; the proposed type from today's CSV mapping is enough to copy.
- **Deliverables:** `club_core` migration + settings field + section flag + `ClubSettingsForm` group + member profile fields; `activities` migration (planned mark columns); `lib/szsp.ts` (periods, deadlines, fingerprints); `services/szsp-view.ts`; `GET /api/activities/szsp/sessions` (schedule part); `POST /api/activities/szsp/marks` (`planned` only) and command; the list on `ClubPzpnPage`; club job + worker + notification type + e-mail template for planning; i18n en/pl; isolation inventory.
- **Independent slices / estimated commits:** setting (club_core) ‖ pure lib + tests; then view route + page; then marks; then job. ~6 commits.
- **Requirements closed:** REQ-SZ01, REQ-SZ02, REQ-SZ03, REQ-SZ04, REQ-SZ11
- **Tests:** TEST-SZ01, TEST-SZ02, TEST-SZ03, TEST-SZ08 (phase-1 functions)
- **Validation:** `yarn generate`, `yarn verify`, `yarn test:integration:vereino --filter TEST-SZ01` (and SZ02, SZ03, one per run), `ISSUE-628-cross-club-isolation`
- **Exit gate:** a seeded green club: the page shows the list at 375 px and desktop in light and dark, both locales; marks persist; the planning job sends one digest; a non-certified club sees the page unchanged.

### Phase 2 — PZPN event type and subtype, rejection warnings

- **Depends on:** Phase 1 exit gate; Q-SZ01 decided on #1021 (2026-12-02: club-editable dictionary seeded from a provisional default); migration approved there (story #1021)
- **Outcome:** each school session carries the SZSP type and subtype the school copies, from a dictionary the club administrator keeps in line with SZSP, with warnings for entries SZSP would reject.
- **Why this order / value delivered:** prevents rejected hours (the money); the club-editable dictionary removes the wait for SZSP screenshots.
- **Deliverables:** `lib/szsp-dictionary.ts` (provisional default + `SZSP_DEFAULT_DICTIONARY_VERSION`, billable and kind flags, proposed topics, kind defaults, effective-type and missing-codes helpers); one additive `activities` migration (`activities_szsp_event_types`; `szsp_event_type`, `szsp_event_subtype` on `activities_activities` and `activities_occurrences`) generated with `yarn db:generate`, reviewed, never applied to a real database; the table in `lib/club-tables.ts`; dictionary routes + commands (create, update, delete, update-default) with isolation inventory probes; seed subscriber of `club_core.settings.updated` + lazy seed; the settings-page widget on `CLUB_SETTINGS_AFTER_FORM_SPOT` with provisional help text; fields and warnings on the panel series and session `CrudForm` and the coach edit; the view uses the effective type, `billable`, warnings and gets copy buttons for type and subtype; fingerprint `v2`; i18n en/pl.
- **Independent slices / estimated commits:** default dictionary + warnings (pure) ‖ migration, table and dictionary routes; then the settings widget; then forms; then view. ~6 commits.
- **Requirements closed:** REQ-SZ05, REQ-SZ06, REQ-SZ12
- **Tests:** TEST-SZ04, TEST-SZ09, TEST-SZ08 (dictionary, warnings)
- **Validation:** `yarn generate`, `yarn verify`, `yarn test:integration:vereino --filter TEST-SZ04`, `--filter TEST-SZ09`, rerun TEST-SZ02, `ISSUE-628-cross-club-isolation`
- **Exit gate:** a seeded certified club: the dictionary is seeded once, edited by the administrator at 375 px and desktop (light and dark, both locales), and the view copies type and subtype with warnings. The pilot coordinator's check of the values against SZSP's picker is no longer a gate: when certified-club screenshots arrive, a later PR only refreshes the default seed (new `SZSP_DEFAULT_DICTIONARY_VERSION`), which clubs take through "update to the new default".

### Phase 3 — Attendance in SZSP terms, copied mark, lock reminders

- **Depends on:** Phase 1 exit gate (Phase 2 not required); Q-SZ02 answered
- **Outcome:** the coordinator copies each session's attendance in SZSP's order and terms, ticks it, and is reminded 24 h before SZSP locks it.
- **Why this order / value delivered:** the lock loses the session's data for the grant and the monitoring visit; the meaning of "excused" must be right first.
- **Deliverables:** migration (copied mark columns, `szsp_lock_reminded_at`, `szsp_status_override`); attendance part of the view; `copied` in the marks route; override route + command (coordinator/admin only); the hourly `activities:szsp-deadline-reminders` job with its lock part + notification + e-mail; i18n.
- **Independent slices / estimated commits:** view attendance + override ‖ lock job. ~4 commits.
- **Requirements closed:** REQ-SZ07, REQ-SZ08, REQ-SZ09
- **Tests:** TEST-SZ05, TEST-SZ06, TEST-SZ08 (lock times, copied fingerprint)
- **Validation:** `yarn generate`, `yarn verify`, `yarn test:integration:vereino --filter TEST-SZ05`, `--filter TEST-SZ06`
- **Exit gate:** a seeded higher-level club: override, copied mark and "changed since marked" work in the browser at 375 px, light and dark; the lock job sends once; the CSV attendance output is unchanged (TEST-O08 still green).

### Phase 4 — Outline reminder for higher levels

- **Depends on:** Phase 1 exit gate
- **Outcome:** at bronze and up, coaches are reminded a day before when a session has no outline for SZSP.
- **Why this order / value delivered:** smallest, independent of phases 2 and 3; protects the outline criterion of the higher levels.
- **Deliverables:** `training` resolver `trainingOutlinePresence` (or an `has` method on `trainingOutlineTopics`) registered in `training/di.ts`; migration column `szsp_outline_reminded_at` (could ride phase 3's migration when built after it); the outline part of `activities:szsp-deadline-reminders` (the phase creates the job when phase 3 is not built yet) + notification + e-mail; recipients include the section coordinator; i18n.
- **Independent slices / estimated commits:** resolver ‖ job. ~2 commits.
- **Requirements closed:** REQ-SZ10
- **Tests:** TEST-SZ07, TEST-SZ08 (outline window)
- **Validation:** `yarn generate`, `yarn verify`, `yarn test:integration:vereino --filter TEST-SZ07`
- **Exit gate:** TEST-SZ07 green; no reminder at green level or without `training`.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-SZ01 | J-SZ01, `/backend/club/settings` | `pzpn_certification_level`, `pzpn_school`, settings route, `/api/people/me` | 1 | TEST-SZ01 | SZ-AC-01 |
| REQ-SZ02 | J-SZ02, `/club/reports/pzpn` | `GET /api/activities/szsp/sessions` | 1 | TEST-SZ02 | SZ-AC-02 |
| REQ-SZ03 | J-SZ02 | planned mark columns, `activities.szsp.mark` | 1 | TEST-SZ02, TEST-SZ08 | SZ-AC-03 |
| REQ-SZ04 | J-SZ02 | `activities:szsp-planning-reminders`, `activities.szsp_planning_due` | 1 | TEST-SZ03, TEST-SZ08 | SZ-AC-04 |
| REQ-SZ05 | J-SZ03, session forms | `szsp_event_type/_subtype`, club dictionary | 2 | TEST-SZ04 | SZ-AC-05 |
| REQ-SZ06 | J-SZ03, view | `szspWarnings` | 2 | TEST-SZ04, TEST-SZ08 | SZ-AC-05 |
| REQ-SZ07 | J-SZ04, view | `szsp_status_override`, override route | 3 | TEST-SZ05 | SZ-AC-06 |
| REQ-SZ08 | J-SZ04, view | copied mark columns | 3 | TEST-SZ05, TEST-SZ08 | SZ-AC-06 |
| REQ-SZ09 | J-SZ04 | `activities:szsp-deadline-reminders` (lock part) | 3 | TEST-SZ06 | SZ-AC-07 |
| REQ-SZ10 | J-SZ05 | `activities:szsp-deadline-reminders` (outline part), `trainingOutlinePresence` | 4 | TEST-SZ07 | SZ-AC-08 |
| REQ-SZ11 | all | none (absence) | 1 | TEST-SZ01, review | SZ-AC-09 |
| REQ-SZ12 | J-SZ06, `/backend/club/settings` | `activities_szsp_event_types`, dictionary routes, seed subscriber | 2 | TEST-SZ09, TEST-SZ10, TEST-SZ08 | SZ-AC-10 |

## Rollout, Migration, and Rollback

- **Migrations (Ask First, Q-SZ08):** phase 1: `club_core` (one column on settings, one on sections) and `activities` (planned mark columns); phase 2: `activities` (type/subtype on series and sessions, and the new club dictionary table `activities_szsp_event_types`, approved on #1021); phase 3: `activities` (copied mark, lock reminder, override); phase 4: one column, or none when phase 3 already added it. Each is generated with `yarn db:generate`, reviewed, and never applied to a dev or real database by an agent.
- **Rollout:** the feature is off for every club until its administrator sets a level; staging pilot seed (`club_core seed-pilot`) may set it for the demo club in a later story.
- **Rollback:** clearing the level hides everything and stops the jobs at their next run; the columns are additive and nullable, so the code can be reverted without a down migration; a down migration drops only the new columns.
- **Observability:** the jobs log per club the number of digests sent; failures of the dispatch are retried by `foundation:dispatch-deliver` as for other e-mails.

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| PZPN changes SZSP's dictionary, deadlines or forms | wrong proposals, wrong reminder times | the club administrator corrects the club's dictionary at once (DD-SZ04); the default and the deadlines in one lib each with a version and unit tests; a newer default reaches clubs through "update to the new default"; seasonal recheck with the pilot club (like V-O1) | a deadline change between rechecks |
| The default differs from SZSP's real picker | a school copies a value SZSP does not offer | types and subtypes come from SZSP's legend and PZPN's manuals (Q-SZ01, #1342); help text marks the billable flags provisional; the club edits its rows; a new manual or screenshots refresh the default | a club that never checks its list |
| Coaches tick without copying | false "planned"/"copied" | who and when shown; the monitoring visit is the school's responsibility; the text says the tick is the coach's statement | accepted |
| Reminder fatigue | ignored reminders | digests per recipient (DD-SZ10); only certified clubs and school teams | — |
| Lock counted from start vs end (DD-SZ11) | resolved: SZSP counts from the end (Q-SZ06, 2026-12-12) | the lock and the reminder count from `end_at` (#1526) | none |
| Session changed after "planned" in SZSP | SZSP schedule stale, hours rejected | fingerprint "changed since marked" in the view; no automatic reminder for it in this spec | a change the coach does not look at |
| Time zone / DST | reminders off by an hour | club time zone through `clubClock`; DST cases in unit tests | — |
| Isolation | another club's sessions visible | grant checks, 404, isolation probes | — |
| Programme rules (automation ban) | certificate lost | no automation by design (REQ-SZ11); marketing line of D-050 | — |

## Acceptance Criteria

- [x] **SZ-AC-01** — A club administrator sets a level and school sections; a non-certified club and non-school teams show no new field, list, mark, warning or reminder, and the CSV exports are byte-identical to before (TEST-SZ01, TEST-O08). — PR #1024, `club_core/TEST-SZ01-pzpn-certification.spec.ts`, `activities/TEST-O08-pzpn-exports.spec.ts`, `activities/TEST-SZ03-szsp-planning-reminders.spec.ts`
- [x] **SZ-AC-02** — For a school team, the coach and the coordinator see the sessions of a period in SZSP's field order with working copy buttons on a 375 px phone and on desktop (TEST-SZ02). — PR #1024, `activities/TEST-SZ02-szsp-view-and-marks.spec.ts`
- [x] **SZ-AC-03** — Planned marks show who and when, can be removed, can be set for all shown sessions at once, flag later changes, and answer a stale tick with a conflict (TEST-SZ02). — PR #1024, `activities/TEST-SZ02-szsp-view-and-marks.spec.ts`
- [x] **SZ-AC-04** — Before the planning deadline each recipient gets exactly one in-app notice and one e-mail per period, and none once the sessions are marked (TEST-SZ03). — PR #1024, `activities/TEST-SZ03-szsp-planning-reminders.spec.ts`
- [x] **SZ-AC-05** — School sessions carry SZSP type and subtype with defaults from the kind and the series; the three rejection warnings show on forms and in the view without blocking save (TEST-SZ04). — PR #1029 (series create form PR #1109, default subtypes PR #1343), `activities/TEST-SZ04-szsp-event-type.spec.ts`
- [x] **SZ-AC-06** — The view shows attendance in SZSP's order and terms; the coordinator's override is stored, audited and leaves Vereino's attendance unchanged; the copied mark flags later changes (TEST-SZ05). — PR #1025, `activities/TEST-SZ05-szsp-attendance.spec.ts`
- [x] **SZ-AC-07** — 24 h before SZSP's lock each uncopied session is reminded once; none after copying or after the lock (TEST-SZ06). — PR #1025 (lock from the session end PR #1528), `activities/TEST-SZ06-szsp-lock-reminders.spec.ts`
- [x] **SZ-AC-08** — At bronze and up a session without an outline is reminded once before SZSP's outline deadline; never at green (TEST-SZ07). — PR #1026, `activities/TEST-SZ07-szsp-outline-reminders.spec.ts`
- [x] **SZ-AC-09** — No code path contacts SZSP or stores PZPN credentials (review of every phase PR). — phase 1 checked (PR #1024: only the plain link `SZSP_URL`, no outbound call or credential field); phases 2–4 and follow-ups checked on #1641 (2026-12-16, `main` at 3b49769d8): a grep of every SZSP file finds no `fetch`, HTTP client or outbound URL besides `SZSP_URL`, used only as a link `href` (`ClubSzspList.tsx`, the dictionary widget), and no PZPN or SZSP login, password, token or credential column or setting
- [x] **SZ-AC-10** — A certified club's SZSP dictionary is seeded once from the provisional default; the club administrator adds, edits, deactivates and deletes unused entries; a code in use cannot be deleted; "update to the new default" follows REQ-SZ12 after a confirmed preview (TEST-SZ10); other roles cannot write it (TEST-SZ09). — seeded once, add, edit, deactivate, 403 for a coach, 409 stale, 404 for another club's entry: PR #1673, `activities/TEST-SZ09-szsp-dictionary-admin.spec.ts` (#1641); update to the new default: PR #1316, `activities/TEST-SZ10-szsp-default-update.spec.ts`; delete of an unused entry (stale 409, coach 403, action log and undo, settings Delete with confirmation) and 409 `szsp_code_in_use` for a code a session stores or a type with subtypes: PR #1674 (#1639), `activities/TEST-SZ04-szsp-event-type.spec.ts`, `DELETE /api/activities/szsp/event-types/{id}` in the isolation inventory `activities.json`
- [x] Every listed backend surface matches its recorded Open Mercato reference and uses the canonical shell/components, shared API helpers, semantic tokens, and complete loading, empty, error, conflict, keyboard, accessibility, responsive, light-mode, and dark-mode states. — evidence: PR #1024 (Do SZSP list at 375 px and desktop, conflict on a stale tick, `TEST-SZ02`), PR #1029 and #1109 (pickers with live warnings on the coach edit at 375 px and the panel series forms, `TEST-SZ04`), PR #1025 (attendance view, axe in light and dark at 375 px, `TEST-SZ05`), PR #1316 (preview dialog by keyboard, stale-preview 409, en and pl, 375 px and desktop, `TEST-SZ10`), PR #1673 (dictionary section at 375 px and desktop, stale 409, `TEST-SZ09`), PR #1674 (Delete with confirmation, 409 at the row, `TEST-SZ04`)
- [x] Every affected API and UI path has self-contained integration coverage and the configured validation gate passes. — evidence: `TEST-SZ01`…`TEST-SZ07`, `TEST-SZ09`, `TEST-SZ10` in `packages/app/.ai/qa/tests/{club_core,activities}/`, `TEST-O08` unchanged, unit `TEST-SZ08` (`activities/lib/__tests__/szsp*.test.ts`, 100 %), every SZSP route probed through `_fixtures/isolation/inventory/activities.json` (`ISSUE-628-cross-club-isolation`); `yarn verify` green on each phase and follow-up PR (#1024, #1029, #1025, #1026, #1109, #1316, #1343, #1528, #1673, #1674)

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md`, `.ai/guides/spec-delivery.md`, `.ai/guides/backend-ui.md`, the training outlines spec (REQ-O10, M-O9) |
| Data models, APIs, events, UI, and tests are internally consistent | pass | traceability rows REQ-SZ01…12 |
| Every workflow completes end to end without a catch-all integration phase | pass | J-SZ01…05 map to phases 1–4, each with its own job, route and test |
| Platform-native reuse and extension points were chosen before custom code | pass | Reuse map: existing page, export rule, club jobs, dispatch, notifications, settings form |
| UI contracts identify references, canonical components, and theme/state coverage | pass | UI table and text mockup |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | Implementation Phases |
| Blocking questions resolved | pass | Q-SZ02, Q-SZ03…Q-SZ08 decided on #1017; Q-SZ01 decided on #1021 (2026-12-02); non-blocking leftovers wait for a certified club under epic #1016: the coach-pay (billable) flags of Q-SZ01 and the pilot's confirmation of the Q-SZ02 rule; both change the club-editable dictionary default or one mapping, not the built contract |

Verdict: `Ready — no phase is blocked: Q-SZ02 and the migrations of phases 1–4 (Q-SZ08) were decided on #1017, Q-SZ01 and the phase-2 dictionary table on #1021 (2026-12-02).`

## Open Questions

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-SZ01 | The exact list of SZSP event types and subtypes, which of them count for coach pay, and which types SZSP treats as training vs match (D-050 Q1). Proposal: screenshots of SZSP's type picker from a certified pilot club; the dictionary of phase 2 copies them verbatim. Not defaulted: it needs real SZSP data. | Władek Kuć with a certified pilot club | no | **decided 2026-12-02 (#1021):** no wait for screenshots — a club-administrator-editable dictionary per club in `activities` (`activities_szsp_event_types`, REQ-SZ12, DD-SZ04), seeded from a provisional versioned default in `activities/lib/szsp-dictionary.ts`; the additive table is approved with the phase-2 columns. Screenshots from a certified club later only refresh the default seed and the "update to the new default" action. **Partly answered 2026-12-06 (#1016, owner decision with a fictional example of the certification portal):** the **types** are known from the legend of SZSP's calendar ("Harmonogram"): Trening; Trening na pełnym obszarze (Junior C); Mecz; Obóz sportowy; Wydarzenie zagraniczne. The legend's other entries (Wydarzenie z uwagami; Wydarzenie zablokowane; Wydarzenie się nie odbyło / zostało odwołane) are states of an entry, not types. The provisional default (`2026-12-06-provisional`) now has exactly these types (codes kept; "Turniej" and "Inne" dropped, a tournament proposes "Mecz", the kind `other` proposes nothing); labels and entries only, no migration, and clubs seeded earlier keep their own rows. **Subtypes answered 2026-12-08 (#1342):** PZPN's manuals *Instruktaż Grassroots – poziom zielony* and *Instruktaż Elite – poziom złoty* (October 2025, section "Dodawanie wydarzeń do harmonogramu", the identical location table; https://cdn.laczynaspilka.pl/cms2/prod/sites/default/files/2025-10/instruktaz_grassroots_-_poziom_zielony.pdf) give the type → subtype table of "Dodaj wydarzenie": **Trening** — Trening zwykły (`trening_zwykly`), Trening motoryczny/uzupełniający (`trening_motoryczny`), Trening dodatkowy (`trening_dodatkowy`), Trening bramkarski (`trening_bramkarski`); **Mecz** — Mecz mistrzowski (`mecz_mistrzowski`), Mecz kontrolny (`mecz_kontrolny`), Turniej (`mecz_turniej`), Jednostka treningowa w formie meczu (gra wewnętrzna) (`mecz_gra_wewnetrzna`), Mecz dodatkowy (`mecz_dodatkowy`); **Obóz sportowy (zgrupowanie)** (`oboz`) — Trening drużynowy (`oboz_trening_druzynowy`), Trening motoryczny/uzupełniający (`oboz_trening_motoryczny`), Trening grupy obozowej (`oboz_trening_grupy`), Mecz kontrolny (`oboz_mecz_kontrolny`). The manuals show the event form titled with the subtype, and a training abroad as a location ("Inny obiekt – za granicą"), not a type. The default `2026-12-08-pzpn-manual` holds exactly these 13 subtypes plus the legend types "Trening na pełnym obszarze (Junior C)" and "Wydarzenie zagraniczne" (kept as they were). Codes whose meaning moved are new (the earlier `trening_regularny`, `trening_mecz` under Trening and `mecz_ligowy` are not in the default, `turniej` is not reused). Seeding never touches a club seeded earlier; its rows change only when its administrator runs "update to the new default" (REQ-SZ12, #1306), and **owner decision 2026-12-09 (#1342, PR #1343): that update's rule wins over #1342 point 2** — old default entries that are unused and unchanged are soft-deleted ("Removed", restorable), entries used by a series or session and entries the club edited are always kept; both published provisional defaults stay frozen in `SZSP_DEFAULT_HISTORY` so the update recognises them. **SZSP screenshots 2026-12-10 (#1016, owner 2026-12-12)** confirm the types and the Trening/Mecz subtypes; the camp adds **Turniej** (`oboz_turniej`), shipped as the default `2026-12-12-camp-tournament` (#1526; clubs get it through "update to the new default", nothing changes silently); SZSP's list may be longer. **Still open:** which types and subtypes count for coach pay — the billable flags stay Vereino's provisional guess (Trening subtypes billable; Mecz, Obóz and their subtypes not) |
| Q-SZ02 | Does SZSP's "excused" match an absence declared in Vereino before the session, or does the school decide per child? (D-050 Q2) Proposal of the decision: map by default (the CSV rule) and let the coordinator change it per child in the view (REQ-SZ07). Not defaulted until the pilot club confirms. | Władek Kuć with a certified pilot club | no | **decided 2026-12-02 (#1017):** "excused" = an absence declared in Vereino before the start (the CSV rule); the coordinator's override stays as a correction tool. **Still open (#1016, 2026-12-06):** the pilot club has not confirmed it yet; no screenshot of SZSP's attendance list (what "usprawiedliwiony" means there) has been seen, so this working rule may change when it arrives. PZPN's manuals (#1342, 2026-12-08) confirm the status names Obecny / Nieobecny / Usprawiedliwiony but not their meaning |
| Q-SZ03 | Does "1 day before the microcycle" mean the day before the week starts, and "7 days before the mesocycle" 7 days before the 1st of the month? Proposal (D-050 Q3): yes, with the microcycle a Monday–Sunday week and the mesocycle a calendar month; remind 2 days before the week (green) and 8 days before the month (higher levels). | Władek Kuć with the pilot club | no | **answered 2026-12-12 (owner on #1016):** microcycle = the Monday–Sunday week, mesocycle = the calendar month, reminders 2 days before the week (green) and 8 days before the month (higher levels) — as built (`szspReminderPeriod`, `szspPlanningDeadlineDay` in `activities/lib/szsp.ts`; checked on #1526, no change) |
| Q-SZ04 | Should sessions whose type does not count for coach pay (league, tournaments) also appear in the view? Proposal (D-050 Q4): yes, marked "not billable" (needs the billable flags of Q-SZ01). | Władek Kuć | no | proposal applied in this draft |
| Q-SZ05 | Which teams belong to the certified school when the club has several sections? Proposal: teams (`kind = team`) of sections ticked "part of the certified school"; a one-section club ticks its section automatically (DD-SZ02). | Władek Kuć | no | proposal applied in this draft |
| Q-SZ06 | Is SZSP's attendance limit (216 h / 72 h "after the session") counted from the start or the end of the session? Proposal: from the start, so the reminder is never late (DD-SZ11). | Władek Kuć with the pilot club | no | **answered 2026-12-12 (owner on #1016, from a certified club's SZSP screenshots of 2026-12-10: "do 72h po godzinie zakończenia wydarzenia"):** from the **end**; DD-SZ11 reversed, the lock is `end_at + 216 h` / `end_at + 72 h` in the view and the lock reminder (#1526) |
| Q-SZ07 | When should the outline reminder fire, given SZSP's deadline of 3 h before the session? Proposal: 24 h before that deadline (27 h before the start), the same lead as the attendance reminder; immediately for sessions created later. | Władek Kuć | no | proposal applied in this draft |
| Q-SZ08 | Ask First: approve the additive migrations of phases 1–4 (`club_core_club_settings.pzpn_certification_level`, `club_core_sections.pzpn_school`; on `activities_occurrences` the planned/copied marks, type/subtype, reminder timestamps; type/subtype on `activities_activities`; `activities_attendances.szsp_status_override`). | Władek Kuć | no | **approved 2026-12-02 (#1017)**; the phase-2 club dictionary table approved on #1021 |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-02-vereino-szsp-copy-view-and-reminders/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row), so parallel PRs never conflict here; `cat .ai/specs/changelog/2026-12-02-vereino-szsp-copy-view-and-reminders/*.md` lists them in date order. Never add rows to this section; the first entry is `2026-12-02-initial-draft.md`.
