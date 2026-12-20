# Vereino for any discipline — discipline templates, own age categories and levels, competitions without an opponent, daily camp sessions

**Date**: 2026-12-11
**Status**: Implemented — every phase merged (PRs #1505, #1518, #1521) and every acceptance criterion met (close-out #1763); spec story #1455; the owner accepted the recommended defaults of Q-AD01…Q-AD09 and Q-AD12 and approved the Ask First items Q-AD10 (three additive migrations) and Q-AD11 (contracts) on 2026-12-12 ([#1455 comment 7639777142](https://github.com/wladku/Vereino/issues/1455#issuecomment-7639777142), [#1455 comment 7639708250](https://github.com/wladku/Vereino/issues/1455#issuecomment-7639708250)).

> Use `om-spec-writing` for every new application, multi-module feature, or other non-trivial business slice. Keep every section below; write `N/A — {reason}` when a section does not apply. Change the status to `Ready for implementation` only after every blocking open question is resolved and the traceability table covers every requirement.

## TLDR

The product brief targets children's weekly activities in any discipline (brief: *Section* = "football academy, swimming pool, zumba…"), but three parts of Vereino still assume football. This spec removes those assumptions without changing anything for an existing football club. Owner direction (2026-12-11, #1455): **keep ready-made templates per discipline**, so a new club does not start with an empty configuration.

- **Discipline per section, with a template.** A section has a discipline: football, swimming or other. The template supplies sensible defaults: age categories, skill levels and the event types the section's forms offer. The club may edit them, but does not have to.
  - Football is today's PZPN dictionary, unchanged.
  - A new discipline is one entry in a code catalogue in `@vereino/core`, plus its i18n names. No migration is needed (DD-AD03).
- **Own age categories and skill levels.** Each discipline in a club gets its own age category dictionary, seeded from its template; football keeps the existing club dictionary `groups.age_categories`. A discipline whose template has levels also gets a level dictionary, and a group may pick a level from it. The free-text level label stays as today.
- **Competition (zawody) without an opponent.** A new event type `competition`, for one-off events, series and parts. It has no opponent and no team score. Optionally the coach records a result per participant: a place and/or a short value such as a time.
- **Daily series for camps.** A series may repeat every day (`FREQ=DAILY`) when it has an end and at most 31 sessions. The repeat control gains the choice "every day". Weekly-only rules elsewhere (facility rentals) stay weekly-only.
- **What is reused:** `club_core` sections and the section form; the platform `dictionaries` module and `groups_age_category_ranges` with the birth-year rule (`@vereino/core` `age-fit`); `activities` types, series, one-off events and club events with parts; the coach's session page and the check-off authorisation of the match score; the shared recurrence parser in `@vereino/core`; the club data export and deletion, and the person data export.
- **Smallest coherent outcome (phase 1):** a club administrator creates a "Basen" section with the discipline swimming. The section's groups at once offer swimming age categories and levels; football sections of the same club look exactly as before.
- **Boundary with E47 (D-064, Enterprise).** Levels here are labels of a **group** ("Początkujący"). Assessing a **person's** skills, placing children into levels, skill sheets and progress cards stay in E47. This spec adds no person-level field. E47 may read a section's level list through the optional DI seam named in DD-AD09.

## Problem Statement

- **Age categories are football's.** Every club gets one dictionary `groups.age_categories`, named "PZPN age categories" and seeded with Kids … Senior from `PZPN_AGE_CATEGORIES` (`groups/lib/groups-rules.ts:139`, `groups/services/age-categories.ts:84`). Only `team` groups may reference an entry (`TEAM_FIELDS`, `groups-rules.ts:97`). A swimming school's groups (`class_group`) cannot carry an age category at all, and its age bands are not PZPN's.
- **Levels are free text.** A group has `level_label` (free text, at most 100 characters, `groups/data/entities.ts:117`). Each coach writes "początkujący" differently, so the public catalogue and the group list cannot filter or sort by level. A swimming school sorts children into levels first and into ages second (D-064 *Context*: a design partner places a few hundred children into levels by hand).
- **Competitions exist only as a match.** `ACTIVITY_TYPES = ['training','match','sparring','tournament','camp','other']` (`activities/lib/activities-rules.ts:20`). A result exists only for `match` and `sparring`, as a home/away score against an external team (`activities/lib/score.ts:6`, 422 `score_not_applicable` otherwise). A swimming gala or a ski race has no opponent. Today it is entered as `other` or `tournament`, with no place for a child's time or place.
- **Camps cannot repeat daily.** The shared parser refuses every frequency except `WEEKLY` (`packages/core/src/recurrence.ts:159`, 422 `recurrence_unsupported`; asserted by `E03-S02-scope-and-validation.spec.ts:270`). A five-day day camp has to be entered as a weekly series on every weekday with an end date. The public schedule (`activities/lib/public-schedule.ts:57`) derives weekdays from `BYDAY`, so it also has no "every day" wording.
- **The model already expects this.** The club spec says "no module assumes that a section is a football section" and that football elements are extra fields of the `team` group (`2026-10-20-vereino-club-management.md`, *Proposed Solution*). The SZSP spec deferred "a sport or discipline field on sections or groups" (`2026-12-02-vereino-szsp-copy-view-and-reminders.md`, *Non-goals*, DD-SZ02). This spec is that field.

## Overview and Success Measures

- **Primary outcome:** a multi-section club runs a non-football section in Vereino without workarounds. Target: the first swimming or other section of a pilot club has its groups with age categories or levels from the template, and at least one competition or daily camp entered with the new types, within its first month.
- **Leading indicators:**
  - sections per discipline per club (count of `club_core_sections.discipline`);
  - share of non-football groups with an age category or a level entry rather than only free text;
  - series and one-off events of type `competition`, and how many carry at least one participant result;
  - daily series created, and series of 5–7 weekdays created after phase 3 (expected to fall).
- **Baseline:** every section is football-shaped today. The pilot club seed accepts only `team` groups with PZPN categories (`club_core/lib/pilot-seed/profile.ts:42`). Non-football use is unknown; the counts above are taken before phase 1 ships.
- **Market / product reference:** general club apps let a club define its own groups and event types from scratch; swim-school tools work by level first.
  - **Adopted:** ready-made defaults per discipline (owner direction), and levels as a first-class group attribute for disciplines that use them.
  - **Rejected:** an empty "build your own sport" set-up. It is the configuration burden the owner wants to avoid. Also rejected: copying federation regulations into templates. As in D-064, template wording is Vereino's own and no licensed material is copied.

## Goals

- **REQ-AD01** — A section has a discipline chosen from a catalogue (at least football, swimming and other). Every existing section is football, and nothing an existing football club sees or does changes.
- **REQ-AD02** — Choosing a discipline gives its sections the template's age categories (with their birth-year ranges), skill levels and offered event types, seeded once per club and discipline and editable afterwards.
- **REQ-AD03** — The football template is today's PZPN dictionary, unchanged: same key, entries, ranges and labels. Existing football groups keep their category references.
- **REQ-AD04** — A group's age category picker offers only the categories of its section's discipline. The discipline's template says which group kinds may carry a category: football only `team` (as today), swimming and other both kinds.
- **REQ-AD05** — A group of a discipline with levels may pick a level from the discipline's level dictionary. The group list, the group record and the public catalogue show and filter by it. The free-text level label stays for every discipline.
- **REQ-AD06** — A club adds a discipline that is not in the catalogue by choosing "other". It renames, adds or removes that discipline's categories and levels like any dictionary.
- **REQ-AD07** — The event type `competition` ("Zawody") exists for one-off events, series and parts of club events. It takes no opponent and no team score; any group kind may hold it.
- **REQ-AD08** — For a session of type `competition`, the coach of the session (the check-off authorisation of the match score) may record, change or clear a result per participant: an optional place and an optional short value (at most 40 characters). Recording is optional.
- **REQ-AD09** — A participant's result is visible to the club's staff with session access, to the participant and to the participant's guardians. It is never public, never compared across children and never aggregated into a ranking (brief N01).
- **REQ-AD10** — A series may repeat daily when it ends (`UNTIL` or `COUNT`) and has at most 31 sessions. The series form offers "every day", and previews and public pages describe such a series correctly.
- **REQ-AD11** — Facility rental series and every other caller of the shared parser keep refusing `FREQ=DAILY` exactly as today.
- **REQ-AD12** — New labels and texts ship in Polish first and in English (`pl.json`, `en.json`). Template entry labels are stored in Polish, as the PZPN labels are today.
- **REQ-AD13** — Results and the new columns are covered by the club data export and deletion, the person data export, a leaving person's erasure and the cross-club isolation probes.

## Non-goals

- Person-level skill levels, skill sheets, assessments, placement questionnaires, progress cards (E47, D-064, Enterprise).
- Rankings, league tables, personal bests, record lists or statistics over results (brief N01).
- Standings or results for individual categories of open tournaments (`open_events`, Q-OE09). A later spec may reuse the result shape.
- Federation integrations or exports for disciplines other than football (PZPN export stays football-only).
- Disciplines with a different structure (for example dance pairs, relay teams with their own entries, judged scores with several judges).
- Changing how the SZSP copy view, coach units or the grant statement count sessions.
- Recurrence frequencies other than weekly and daily (monthly, yearly), and daily rules with `INTERVAL` above 1 or `BYDAY` filters.
- A club-defined discipline name or icon beyond the catalogue's "other" (Q-AD03).

## Proposed Solution

1. **Catalogue in code.** `@vereino/core` gains `disciplines.ts`: `DISCIPLINE_IDS = ['football','swimming','other']` and one `DisciplineTemplate` per id. A template holds `ageCategories` (value, Polish label, U-range), `categoryGroupKinds`, `levels` (value, Polish label), `eventTypes` (the activity types its forms offer, in order) and `pzpnFeatures` (true only for football). The PZPN list moves from `groups/lib/groups-rules.ts` into the football template; `groups-rules.ts` re-exports it, so no caller changes (DD-AD03).
2. **Discipline on the section.** `club_core_sections.discipline` (text, not null, default `'football'`; the migration sets every existing row to `football`). The section form shows a "Dyscyplina" select. Picking or changing it runs the `groups` seeder for that discipline in the same command (through the optional DI seam `groups.disciplineSeeder`). A change is refused while a live group of the section references a category or level of the old discipline (Q-AD05).
3. **Dictionaries per discipline.** Football keeps `groups.age_categories`. Another discipline gets `groups.age_categories.<discipline>` and, when its template has levels, `groups.levels.<discipline>`. Both are seeded idempotently, like today's PZPN dictionary: a dictionary that exists is never touched again. The ranges table `groups_age_category_ranges` already keys by `entry_id` and needs no change. Sections of the same discipline in one club share the dictionaries (Q-AD02).
4. **Groups.** `groups_groups.level_entry_id` (uuid, nullable) is new. `age_category_entry_id` stays. The rule "category only on `team`" becomes "category on the kinds the section's discipline allows". For football that is still `team`, so football behaves identically. The pickers `GET /api/groups/options/age-categories` and the new `GET /api/groups/options/levels` take `sectionId` and answer with the section's discipline's entries. Without `sectionId`, the age category picker answers the football dictionary exactly as today.
5. **Competition.** `competition` joins `ACTIVITY_TYPES` and `EVENT_TYPES` (so also `PART_TYPES`). It is not in `TEAM_ONLY_TYPES`, `takesOpponent` is false, and `SCORE_TYPES` stays match and sparring. A new table `activities_competition_results` holds one row per (session, person): `place` (smallint ≥ 1, nullable) and `value` (text ≤ 40, nullable), at least one of them set. The coach records results on the session page for the people on the session's roster. Type pickers show only the template's `eventTypes` for the section of the chosen group. The server keeps accepting every type in `ACTIVITY_TYPES`, as today (DD-AD06).
6. **Daily series.** `Recurrence.parse(text, options?)` gains the optional `options.frequencies` (default `['WEEKLY']`). `activities` passes `['WEEKLY','DAILY']`; facilities pass nothing and keep refusing. A daily rule must have `UNTIL` or `COUNT`, `INTERVAL` 1 (or none) and no `BYDAY`, and must expand to at most 31 sessions (`MAX_DAILY_SESSIONS`). Otherwise the answer is 422 `recurrence_unsupported` with the offending `part`, or the new reason `daily_too_long`. `occurrenceDates` expands `DAILY` day by day; the generation horizon (16 weeks) is unchanged.

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| DD-AD01 The discipline is a field of the **section** | the brief's *Section* is the unit of a sport ("football academy, swimming pool, zumba"); groups, sign-up forms (D-041) and the SZSP school flag already hang off sections | discipline per club; per group | per club breaks multi-section clubs, the brief's segment (D11); per group lets one section mix sports, and every group form would ask it |
| DD-AD02 One dictionary set **per discipline per club**, shared by the club's sections of that discipline (Q-AD02) | two football sections (for example boys and girls) share the PZPN categories; the existing club-wide dictionary becomes "football's" with no data move; the seeder stays idempotent per key | one dictionary per section | moves every existing group reference or keeps two parallel models; a club with three swimming sections would edit three copies |
| DD-AD03 Templates are **code** in `@vereino/core`, not database rows | same as the PZPN list today; a template is copied into the club's dictionaries on first use, and the club's copy is the source of truth afterwards; a new discipline is one reviewed PR with unit tests and no migration | an operator-editable template table | a new table, an operator UI and a migration for something that changes a few times a year |
| DD-AD04 `discipline` is a text column checked against `DISCIPLINE_IDS`, default `football` | additive migration; every existing section stays football, so nothing changes for existing clubs (REQ-AD01); a later discipline needs no schema change | an enum type in PostgreSQL | adding a discipline would need a migration |
| DD-AD05 Levels are **dictionary entries referenced by the group** (`level_entry_id`), next to the free-text `level_label` | groups can be filtered and sorted by level; the club edits levels on the same dictionaries page as categories; free text stays for football and for anything the list does not cover | replace `level_label` | breaks every existing group's level text and the public catalogue |
| DD-AD06 Event types are **offered** by the template, not enforced by the server | football's template lists exactly today's six types, so football clubs see no change; a series created before a discipline change stays valid and editable; no new error code | refuse a type outside the template (422) | a discipline change would make existing series unsavable; adds a contract for little safety |
| DD-AD07 `competition` is a new type, not a flag on `tournament` | the PZPN export, the SZSP mapping and the attendance policy key on `type`; a tournament has opponents and invited teams (`invited_external_team_ids`), a competition has neither | reuse `tournament` or `other` | would change what existing football tournaments mean and show |
| DD-AD08 A result is a place and/or a free short value, no units | covers a swimming time ("0:41,27"), a ski time, a distance or points without a unit model; nothing is computed from it, so no ranking can be derived by the app (N01) | typed values (time, distance, points) with units | needs a unit model per discipline and invites rankings and personal bests, which are out of scope |
| DD-AD09 E47 reaches levels only through an optional DI seam `groups.sectionLevels` | keeps the Enterprise boundary (D-064, D-035): open core exposes a read of a section's level entries, Enterprise decides what to do with it | let E47 own levels | then an open-core club without Enterprise could not label groups by level |
| DD-AD10 Daily recurrence is **opt-in per caller** (`options.frequencies`) with a hard limit of 31 sessions and a required end | a camp is a bounded period; an open daily series would generate a session per day for 16 weeks ahead; facility rentals were designed weekly-only (REQ-AD11) | accept `FREQ=DAILY` for everyone; a separate "camp" entity with a date range | the first changes facilities' contract silently; the second is a new model for what a series already does |
| DD-AD11 The attendance policy row for `competition` (`guardian_confirm`, like tournament and camp) is seeded when a club first picks a discipline whose template offers `competition` | a football-only club's policy page shows no new row (REQ-AD01); a club that runs competitions gets the D-006 default for away events | seed it for every club in the migration | a new row appears on every football club's policy page |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Discipline (dyscyplina) | one of `DISCIPLINE_IDS`; a property of a section | `club_core_sections.discipline`; catalogue in `@vereino/core` `disciplines.ts` | unknown id → 422 `section_discipline_unknown` |
| Template | the defaults of a discipline: age categories with U-ranges, which group kinds take a category, levels, offered event types, PZPN features | `@vereino/core` `DISCIPLINE_TEMPLATES` (code) | — |
| Discipline dictionaries | `groups.age_categories` (football, existing) or `groups.age_categories.<id>`, and `groups.levels.<id>` when the template has levels; one set per club and discipline | platform `dictionaries` (`Dictionary`, `DictionaryEntry`) + `groups_age_category_ranges` | seeding is idempotent; an existing dictionary is never modified by a seed |
| Seeding moment | a discipline's dictionaries (and the competition policy row, DD-AD11) are created the first time a section of the club gets that discipline (create or change), in the same transaction | `club_core.sections.create/update` → `groups.disciplineSeeder` | seed failure rolls the section change back (500, nothing saved) |
| Category fits group | a group may reference an age category entry only when the entry belongs to its section's discipline dictionary and the group's kind is in the template's `categoryGroupKinds` | `groups` commands | 422 `age_category_not_in_discipline` / existing `group_team_fields_on_class_group` for football |
| Level fits group | `level_entry_id` must belong to `groups.levels.<discipline>` of the group's section | `groups` commands | 422 `level_not_in_discipline` |
| Discipline change | allowed only while no live group of the section has `age_category_entry_id` or `level_entry_id` set (Q-AD05) | `club_core.sections.update` via `groups.disciplineUsage` | 409 `section_discipline_in_use` with the count of groups |
| Moving a group to another section | if the target section's discipline differs, the group's category and level are cleared in the same command and the form warns before saving | `groups.groups.update` | — |
| Competition | activity type `competition`; no opponent, no team score, any group kind; label "Zawody" | `activities` `ACTIVITY_TYPES` | opponent on a competition → existing 422 for `takesOpponent=false` types |
| Participant result | one row per (session, person) with `place` (1–999) and/or `value` (1–40 chars, trimmed); at least one set; only for a person on the session's roster at record time; only after the session's start; not for a cancelled session | `activities_competition_results` | 422 `result_not_applicable` (type), `score_before_start`, `occurrence_not_planned`, `result_person_not_in_session`, `result_empty`; 409 stale lock |
| Ties | two participants may share a place; nothing is derived from places | — | — |
| Daily rule | `FREQ=DAILY`, optional `INTERVAL=1`, required `UNTIL` or `COUNT`, no `BYDAY`; expands to ≤ 31 sessions (after `EXDATE`s are removed the count still counts the rule's span, ≤ 31 days) | `@vereino/core` `recurrence.ts`, opted in by `activities` | 422 `recurrence_unsupported` `{part}` / `daily_too_long` |
| Daily series text | public and preview wording "codziennie, od … do …" / "every day, from … to …" | `Recurrence.toText`, `public-schedule.ts` | — |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Club administrator | choose or change a section's discipline; edit discipline dictionaries (categories, ranges, levels) | own club (trusted `tenantId`/`organizationId` from the session) | existing `club_core.manage`; `dictionaries.manage` + `club_admin` grant for ranges (as today) |
| Section coordinator | set a group's category and level within the section's discipline | own club, sections they coordinate (existing group rules) | existing `groups.manage` |
| Coach of a session | record, change, clear competition results for that session | the check-off authorisation of `activities.occurrences.record_score` (`CHECK_OFF_KINDS`) | existing score feature of the session page |
| Staff with session access | read results of a session | existing session read scope | existing `activities.view` |
| Guardian / participant | read the participant's own results in the member app | own person and wards (guardianships) | member session; no new feature |
| Public visitor | sees the discipline name of a public section and a group's level on the public catalogue; never results | sessionless public routes already narrowed by the club slug (D-024); no new lookup | — |

No new system-scope operation. Every read and write narrows to the session's tenant and organization; the seeder and the usage check run inside the calling command's scope.

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Discipline catalogue and templates | app-own (pure) | `@vereino/core` `disciplines.ts` | import | framework-free data used by `club_core`, `groups`, `activities` |
| Discipline of a section | extend | `club_core` (`Section`) | column + section commands | sections are `club_core`'s |
| Dictionaries of categories and levels | reuse | platform `dictionaries` + `groups_age_category_ranges` | `groups.disciplineSeeder`, `groups.disciplineUsage` (optional DI, resolved by `club_core`) | `groups` owns age categories today; no cross-module ORM relation |
| Group level | extend | `groups` (`Group.levelEntryId`) | column, pickers | groups are `groups`' |
| Section levels for E47 | expose | `groups` | optional DI `groups.sectionLevels` | Enterprise boundary (DD-AD09) |
| Competition type and results | extend | `activities` | type list, new table, command on the session | results are tied to sessions and their roster in one transaction |
| Daily recurrence | extend | `@vereino/core` `recurrence.ts` + `foundation` recurrence service | optional parse option | shared parser; opt-in keeps facilities unchanged |
| Section discipline shown on public pages and in `activities` pickers | reuse | `club_core` section directory read by `activities` (`activities/services/directory.ts`) | existing directory service, plus `discipline` | `activities` already reads sections this way (DD-SZ03) |

## Architecture and Data Flow

```text
Admin: section form ──PUT /api/club_core/sections/{id}──> club_core.sections.update
                                                          ├─ groups.disciplineUsage(sectionId) → 409 if in use
                                                          └─ groups.disciplineSeeder(discipline) → dictionaries (+ ranges)
                                                                                                 + activities policy row (competition)
Coordinator: group form ──options?sectionId──> groups pickers (categories, levels of the section's discipline)
Coach: session page ──PUT /api/activities/occurrences/{id}/results──> activities.occurrences.record_results
                                                                      → activities_competition_results
Member app: session view ──GET …/results (own + wards)──> results of own persons only
Series form ──Recurrence.parse(rule, { frequencies: ['WEEKLY','DAILY'] })──> occurrenceDates (daily)
```

- **Module boundaries:** `club_core` owns the field and asks `groups` (optional DI) to seed and to check usage. If `groups` is absent, the section saves and nothing is seeded. `activities` reads the discipline through the section directory it already uses. The policy row for `competition` is seeded by `activities` through its own optional seam `activities.disciplineSeeder`, called by the same `club_core` command.
- **Extension points:** optional DI services `groups.disciplineSeeder`, `groups.disciplineUsage`, `groups.sectionLevels`, `activities.disciplineSeeder`; the existing `club_core` section directory.
- **Alternatives considered:** an event `club_core.section.discipline_changed` with subscribers seeding afterwards. Rejected: the group form could open before the seed ran, and the seed is cheap and idempotent inside the command's transaction.
- **Compatibility:** see *Rollout, Migration, and Rollback*. Every existing response keeps its keys. New keys: `discipline` on sections, `levelEntryId` and `levelLabelFromEntry` on groups. `competition` is a new enum value in `type`; every in-repo reader is updated in the same PR (BC §2, pre-first-deployment tier: in-repo consumers change together).

## User Journeys

### Journey J-AD01 — A club adds a swimming section

1. The club administrator opens *Sekcje* → *Dodaj sekcję*, names it "Basen" and picks *Dyscyplina: Pływanie*.
2. Saving creates the section and, because this is the club's first swimming section, the dictionaries "Kategorie wiekowe — pływanie" (with U-ranges) and "Poziomy — pływanie". The attendance policy gets the `competition` row.
3. The coordinator creates the group "Delfinki" (`class_group`) in "Basen". The form offers the swimming categories and the levels. They pick "Dzieci 7–8" and "Początkujący".
4. The group list shows "Dzieci 7–8 · Początkujący" and filters by level. The football section's groups and pickers are unchanged.
5. Failure: the administrator later tries to switch "Basen" to football while "Delfinki" has a category → 409 `section_discipline_in_use`, with the message "2 grupy tej sekcji mają kategorię lub poziom pływania. Usuń je w grupach, aby zmienić dyscyplinę."

### Journey J-AD02 — A swimming gala with times

1. The coordinator creates a one-off event of type *Zawody*, "Mityng Delfinka", for the group "Delfinki". No opponent field is shown.
2. Guardians confirm attendance as for a tournament (the `guardian_confirm` default).
3. After the start, the coach opens the session on the phone, takes attendance and opens *Wyniki*. For the present children they enter a place and/or a time ("0:41,27"), then save.
4. A guardian sees their child's result on the session in the member app. Other children's results are not shown to them.
5. Failure: saving before the start → 422 `score_before_start`. A person not on the roster → 422 `result_person_not_in_session`. Two coaches editing at once → 409 with reload.

### Journey J-AD03 — A five-day day camp

1. The coordinator creates a series of type *Obóz* for "Orliki", from 2027-07-05, 9:00–15:00, *Powtarzaj: codziennie*, until 2027-07-09.
2. The preview lists five sessions. Saving generates them; the public schedule shows "codziennie, 5–9 lipca".
3. Failure: an end 40 days later → 422 `daily_too_long` ("Codzienna seria może mieć najwyżej 31 zajęć."). No end → 422 `recurrence_unsupported` `{ part: 'UNTIL' }`.

### Journey J-AD04 — An existing football club after the release

1. Every section reads *Dyscyplina: Piłka nożna*. The age category tab, the group form, the type picker (six types as today), the PZPN reports, the SZSP view and the policy page are unchanged.
2. The only additions on its screens are the *Dyscyplina* field of the section form and the *codziennie* choice in the repeat control.

## UI and Interaction Contracts

References: `.ai/guides/backend-ui.md`. The closest installed pages: the section form (`club_core/backend/club/sections`, `CrudForm`), the age category tab (`groups/components/AgeCategoriesTable.tsx`, `DataTable` with inline ranges), the group form (`groups/components/GroupForm.tsx`), the series form (`activities/components/ActivityForm.tsx` and its recurrence control), and the coach's session page with the score card (`/club/occurrences/[id]`).

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| `/backend/club/sections/*` (create/edit) | pick the discipline | `POST/PUT /api/club_core/sections` | the section form itself | `CrudForm` select field | loading, error, 409 discipline in use (inline at the field), success | REQ-AD01, AD02 |
| `/backend/groups/age-categories` | tabs per discipline used by the club; levels tab per discipline with levels | `GET /api/groups/age-categories?discipline=`, existing range PUT, platform dictionaries page for levels | `AgeCategoriesTable.tsx` | `DataTable`, platform tabs (picked by role) | empty (discipline not used yet: "Dodaj sekcję tej dyscypliny"), loading, error, conflict | REQ-AD02, AD03, AD06 |
| group form (backend and `/club`) | category and level pickers scoped to the section | `GET /api/groups/options/age-categories?sectionId=`, `GET /api/groups/options/levels?sectionId=` | `GroupForm.tsx` | `CrudForm` / existing club form with `@vereino/ui` required marks | no entries (picker shows "Brak — edytuj słownik" link), section change warning | REQ-AD04, AD05 |
| group list, group record, public catalogue | show and filter level | existing list routes + `levelEntryId` filter | `group-list.ts`, `public-catalog.ts` | `DataTable` filter | as today | REQ-AD05 |
| type pickers (series, one-off, part) | template's types | section directory `discipline` | `ActivityForm.tsx`, `ClubEventPartFormPage.tsx` | existing select | as today | REQ-AD07 |
| series form repeat control | "co tydzień" / "codziennie" | `POST /api/activities/activities` (+ preview) | `ActivityForm.tsx` recurrence | existing control + one radio | 422 at the field with `focusFirstProblem` | REQ-AD10 |
| `/club/occurrences/[id]` results card (competition only) | enter place/value per present person | `GET/PUT /api/activities/occurrences/{id}/results` | the score card of the same page | `@vereino/ui` form rows, `ErrorSummary`, `fieldProblemProps` | loading, empty roster, before start (card disabled with reason), error, 409 conflict, success toast | REQ-AD08 |
| member session view | own and wards' results | `GET /api/activities/occurrences/{id}/results` (member scope) | member session page | existing card | hidden when no result | REQ-AD09 |

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Club administrator | unchanged; *Grupy → Kategorie wiekowe* gains discipline tabs | none | Sekcje → Dodaj → Dyscyplina → Zapisz (3 clicks) |
| Coach | unchanged | none | Dziś → session → Wyniki → Zapisz |

| Surface / widget | Empty state guidance and action | Responsive behavior | Keyboard / focus behavior |
|---|---|---|---|
| results card | "Najpierw sprawdź obecność — wyniki wpisujesz obecnym." | one row per person, place and value stacked at 375 px | tab through place → value per row; save with Enter; errors focus the first problem |
| discipline tabs | a discipline the club has no section of is not shown | tabs scroll horizontally | arrow keys between tabs (platform tabs) |

### `/club/occurrences/[id]` — Results card (competition)

```text
┌──────────────────────────────────────────┐
│ Wyniki                                     │
│ Wpisz miejsce lub wynik (np. czas).        │
├──────────────────────────────────────────┤
│ Anna K.        Miejsce [ 2 ]  Wynik [0:41,27]│
│ Jan N.         Miejsce [   ]  Wynik [0:44,02]│
│ Ola P. (nieobecna) — pominięta              │
├──────────────────────────────────────────┤
│                         [Wyczyść] [Zapisz]  │
└──────────────────────────────────────────┘
```

- **Behavior:** one PUT replaces the session's results (rows omitted are deleted); the lock is the session's `updatedAt`; 409 offers reload. Absent people are listed greyed and cannot be edited.
- **Responsive and accessibility:** labelled inputs (`aria-label` "Miejsce — Anna K."), numeric keyboard for place; screen-reader status on save.
- **Localization:** `activities.results.*`, `club_core.sections.discipline.*`, `foundation`-free; discipline names `club_core.disciplines.<id>`; type label `activities.types.competition`.
- **Design-system and theming:** shared `@vereino/ui` inputs and tokens, light and dark checked, no status colours.

## Data Models

### `club_core_sections` (changed, phase 1)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `discipline` | text, not null, default `'football'` | none | no | one of `DISCIPLINE_IDS`; change guarded by usage (Q-AD05) |

### `groups_groups` (changed, phase 2)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `level_entry_id` | uuid, nullable | index (`organization_id`, `level_entry_id`) | no | a `DictionaryEntry` id of `groups.levels.<discipline>` of the group's section; cleared when the group moves to another discipline; dangling id after an entry delete reads as no level |

`age_category_entry_id` keeps its column; the kind check moves from `TEAM_FIELDS` to the template's `categoryGroupKinds`.

### `CompetitionResult` / `activities_competition_results` (new, phase 3)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `id` | uuid | primary key | no | immutable |
| `tenant_id` / `organization_id` | uuid, required | scope indexes | no | trusted context only |
| `occurrence_id` | uuid, required | unique (`organization_id`, `occurrence_id`, `person_id`) among live rows | no | an `activities_occurrences` id of type `competition` |
| `person_id` | uuid, required | index (`organization_id`, `person_id`) | personal data (no encryption, as scores) | a `people` person on the roster at record time |
| `place` | smallint, nullable | — | no | 1–999 |
| `value` | text, nullable | — | no | trimmed, 1–40 chars |
| `created_at`, `updated_at`, `deleted_at` | timestamps | — | no | soft delete on clear; audited, undoable |

A check constraint requires `place` or `value`. The table joins `activities/lib/club-tables.ts` (club export and deletion), the person data export contributor `people.dataExport.activities`, and the leaving person's erasure (`people.departure.activities`: rows of the person are deleted).

### Code-only data

- `@vereino/core` `disciplines.ts`: `DISCIPLINE_IDS`, `DisciplineTemplate`, `DISCIPLINE_TEMPLATES`, `disciplineTemplate(id)`, `ageCategoryDictionaryKey(id)` (football → `groups.age_categories`), `levelDictionaryKey(id)`.
- Swimming template (provisional, Vereino's own wording, Q-AD01): categories *Dzieci do 8 lat* (U≤8), *Dzieci 9–10* (U9–10), *Młodzicy 11–12*, *Juniorzy młodsi 13–14*, *Juniorzy 15–18*, *Dorośli* (U19+); levels *Oswajanie z wodą*, *Początkujący*, *Średniozaawansowany*, *Zaawansowany*, *Grupa sportowa*; types training, competition, camp, other; categories on both kinds.
- Other template: no seeded categories (the club adds its own, Q-AD04); levels *Początkujący*, *Średniozaawansowany*, *Zaawansowany*; types training, competition, match, tournament, camp, other; categories on both kinds.
- Football template: today's PZPN list and ranges; no levels; types training, match, sparring, tournament, camp, other; categories on `team` only; `pzpnFeatures: true`.

## API, Command, and Error Contracts

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| `POST`/`PUT` (changed) | `/api/club_core/sections[/{id}]`, `club_core.sections.create/update` | as today | + `discipline?` (default football on create) | section with `discipline`; `club_core.section.updated` payload gains `discipline` | 422 `section_discipline_unknown`; 409 `section_discipline_in_use` `{ groups }`; 409 lock | REQ-AD01, AD02 |
| `GET` (changed) | `/api/club_core/sections[/{id}]`, section directory | as today | — | + `discipline` | — | REQ-AD01 |
| `GET` (changed) | `/api/groups/age-categories` | `groups.view` | + `discipline?` (default football) | as today for the discipline | 422 unknown discipline | REQ-AD02, AD03 |
| `POST` (changed) | `/api/groups/age-categories` | `dictionaries.manage` | + `discipline?` | entry + range in that discipline's dictionary | as today | REQ-AD06 |
| `GET` (changed) | `/api/groups/options/age-categories` | `groups.view` | + `sectionId?` | entries of the section's discipline; without `sectionId` football as today | 404 unknown section | REQ-AD04 |
| `GET` (new) | `/api/groups/options/levels` | `groups.view` | `sectionId` | `{ items: [{ value: id, label }] }` | 404 unknown section | REQ-AD05 |
| `POST`/`PUT` (changed) | `/api/groups/groups[/{id}]` | as today | + `levelEntryId?` | group with `levelEntryId`, `levelName` | 422 `age_category_not_in_discipline`, `level_not_in_discipline` | REQ-AD04, AD05 |
| `GET` (changed) | `/api/groups/groups`, public catalogue | as today | + filter `levelEntryId` | + `levelEntryId`, `levelName` | — | REQ-AD05 |
| (changed) | activity, one-off event and part routes | as today | `type` accepts `competition` | as today | opponent fields on competition → existing 422 | REQ-AD07 |
| `GET` (new) | `/api/activities/occurrences/{id}/results` | staff: `activities.view` and session scope; member: own persons and wards only | — | `{ items: [{ personId, personName, place, value, updatedAt }] }` | 404 (unknown or other club, D-034) | REQ-AD08, AD09 |
| `PUT` (new) | `/api/activities/occurrences/{id}/results`, `activities.occurrences.record_results` (undoable, audited) | check-off authorisation as `record_score` | `{ updatedAt, items: [{ personId, place?, value? }] }` | 200 + `activities.occurrence.results_recorded` | 422 `result_not_applicable`, `score_before_start`, `occurrence_not_planned`, `result_person_not_in_session`, `result_empty`; 409 lock | REQ-AD08 |
| (changed) | `POST /api/activities/activities` + preview | as today | `recurrenceRule` may be daily | as today | 422 `recurrence_unsupported` `{part}`, `daily_too_long` | REQ-AD10, AD11 |

All new routes use custom guarded command routes with per-method `metadata` and `openApi`, and get probes in `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/{groups,activities}.json`. New error codes are declared in the modules' `lib/error-codes.ts` (S6.7).

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| section created/updated with a discipline | `club_core` command | `groups.disciplineSeeder`, `activities.disciplineSeeder` (same transaction) | dictionaries, ranges, policy row | idempotent by dictionary key / policy key; audited with the section command |
| `activities.occurrence.results_recorded` (new) | `activities` | none in this spec (E47 may subscribe) | — | payload ids and counts only, no names or values |
| `people.person.*` departure | `people` | `people.departure.activities` (extended) | delete the person's results | as today |

No jobs and no notifications. A results notification to guardians is deferred (Q-AD08).

## Security, Privacy, and Compliance

- **Authorization:** existing feature gates and the check-off authorisation; no role-name checks. Member reads are limited to persons the session user is or is guardian of.
- **Tenant isolation:** every new read and write is narrowed to the session's tenant and organization; club B ids answer 404 (D-034). Isolation inventory entries for the new and changed routes.
- **Sensitive data:** a result is personal data of a (usually minor) participant, not special-category data. It is not public, not aggregated and not ranked (N01). It is included in the person data export and deleted with a leaving person and a deleted club. Not encrypted, as match scores and attendance are not.
- **Abuse and failure modes:** a coach cannot write results for people outside the roster; `value` is plain text rendered escaped; length limits prevent misuse as a notes field. Daily rules are capped at 31 sessions, so a rule cannot flood the generator.

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-AD01 | integration | club with a football section | create a swimming section via API | `discipline` stored; swimming dictionaries and ranges exist; football dictionary untouched; second swimming section seeds nothing new | REQ-AD01, AD02 |
| TEST-AD02 | integration (regression) | existing football club fixture | read sections, age categories, group options without `sectionId`, type list, policy rows | identical to today; `discipline: football` added only | REQ-AD01, AD03 |
| TEST-AD03 | integration | swimming section with a group using a category | change discipline to football | 409 `section_discipline_in_use`; after clearing, change succeeds | REQ-AD02 |
| TEST-AD04 | UI | admin, phone and desktop | create "Basen" in the section form; open age categories tab | discipline select, swimming tab with entries; both locales; dark mode | REQ-AD01, AD02, AD12 |
| TEST-AD05 | integration | swimming and football sections | create `class_group` in each with a category | swimming accepted; football refused as today; category of the other discipline → 422 | REQ-AD04 |
| TEST-AD06 | integration + UI | swimming section | set level on a group; filter the group list and the public catalogue by level | level shown and filtered; free-text label still saved | REQ-AD05 |
| TEST-AD07 | integration | other section | add own category with a range and own level | entries in `groups.*.other` dictionaries | REQ-AD06 |
| TEST-AD08 | integration | swimming group | create series, one-off and club-event part of type `competition`; try an opponent | created; opponent refused; PZPN export maps it to "Inne" | REQ-AD07 |
| TEST-AD09 | integration + UI | competition session after start with roster | coach records places and values; second coach with stale lock | stored; 409 for stale; before start 422; non-roster 422; undo restores | REQ-AD08 |
| TEST-AD10 | security | guardian of child A, guardian of child B, club B | read results | each guardian sees only own child; club B id 404; public page shows none | REQ-AD09, AD13 |
| TEST-AD11 | integration | coordinator | daily series 5 days; 40 days; no end; `BYDAY`; preview | 5 sessions; `daily_too_long`; `recurrence_unsupported` parts; public schedule text "codziennie" | REQ-AD10 |
| TEST-AD12 | integration (regression) | facility manager | rental series with `FREQ=DAILY` | 422 `recurrence_unsupported` as today | REQ-AD11 |
| TEST-AD13 | integration | club with results | `club_core export-club`, `delete-club`; person data export; person leaving | results exported and deleted; departure deletes the person's rows | REQ-AD13 |

`E03-S02-scope-and-validation.spec.ts` changes in phase 3: `FREQ=DAILY` without an end now answers `recurrence_unsupported` with `part: 'UNTIL'` (the assertion of the code stays). `ISSUE-628-cross-club-isolation` runs the new inventory probes.

## Implementation Phases

### Phase 1 — Discipline per section with templates and own age categories

- **Depends on:** none (Q-AD01–Q-AD05, Q-AD10 and Q-AD11 answered 2026-12-12)
- **Outcome:** a club picks a discipline per section; swimming and other get their own age category dictionaries; groups pick categories of their section's discipline.
- **Why this order / value delivered:** everything else hangs off the discipline; a swimming section can already be set up correctly.
- **Deliverables:** `@vereino/core` `disciplines.ts` (+ tests, PZPN list moved and re-exported); migration `club_core_sections.discipline`; section commands, validators, form, directory; `groups.disciplineSeeder` and `groups.disciplineUsage`; age category routes and picker with `discipline`/`sectionId`; kind rule from the template; age category tab per discipline; i18n en/pl; isolation inventory.
- **Independent slices / estimated commits:** core catalogue (1); `club_core` field and form (2); `groups` seeder, usage, pickers, tab (3).
- **Requirements closed:** REQ-AD01, AD02 (categories), AD03, AD04, AD06 (categories), AD12
- **Tests:** TEST-AD01–AD05, TEST-AD07 (categories)
- **Validation:** `yarn generate`, `yarn verify`, `yarn test:integration:vereino --filter TEST-AD01` (one id per run, each test)
- **Exit gate:** J-AD01 steps 1–3 and J-AD04 pass in the browser at 375 px and desktop, light and dark, both locales.

### Phase 2 — Skill levels per discipline

- **Depends on:** phase 1 merged
- **Outcome:** groups of swimming and other sections pick a level; lists, records and the public catalogue show and filter it.
- **Deliverables:** migration `groups_groups.level_entry_id`; level dictionaries in the seeder; `GET /api/groups/options/levels`; group commands and validators; list filter, record, public catalogue; levels tab; `groups.sectionLevels` DI; i18n.
- **Independent slices / estimated commits:** data + API (1); UI (1).
- **Requirements closed:** REQ-AD02 (levels), AD05, AD06 (levels)
- **Tests:** TEST-AD06, TEST-AD07 (levels)
- **Validation:** as phase 1
- **Exit gate:** J-AD01 step 4 passes.

### Phase 3 — Competition without an opponent, and daily series

- **Depends on:** phase 1 merged (offered types come from the template); independent of phase 2
- **Outcome:** competitions with optional participant results; daily camp series.
- **Deliverables:** `competition` in the type lists, PZPN export mapping (`Inne`), policy seeding via `activities.disciplineSeeder`; migration `activities_competition_results`; results command, routes, session card, member view; club tables, data export, departure; `Recurrence.parse` option, `DAILY` expansion and text, `MAX_DAILY_SESSIONS`; activities opt-in, public schedule wording; `E03-S02` update; i18n.
- **Independent slices / estimated commits:** competition type (1); results (2); daily recurrence (2). The daily slice may ship as its own PR (Q-AD09).
- **Requirements closed:** REQ-AD07, AD08, AD09, AD10, AD11, AD13
- **Tests:** TEST-AD08–AD13
- **Validation:** as phase 1, plus `yarn test:integration:vereino --filter E03-S02-scope-and-validation`
- **Exit gate:** J-AD02 and J-AD03 pass; football club regression (TEST-AD02) still green.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-AD01 | J-AD01, J-AD04, section form | `club_core_sections.discipline`, section routes | 1 | TEST-AD01, AD02, AD04 | AC-AD01, AC-AD02 |
| REQ-AD02 | J-AD01, age category tab | seeder, dictionaries | 1, 2 | TEST-AD01, AD03, AD04 | AC-AD01 |
| REQ-AD03 | J-AD04 | `groups.age_categories` | 1 | TEST-AD02 | AC-AD02 |
| REQ-AD04 | J-AD01, group form | options route, group commands | 1 | TEST-AD05 | AC-AD03 |
| REQ-AD05 | J-AD01, group list, public catalogue | `level_entry_id`, levels route | 2 | TEST-AD06 | AC-AD04 |
| REQ-AD06 | age category and levels tabs | dictionaries | 1, 2 | TEST-AD07 | AC-AD03 |
| REQ-AD07 | J-AD02, type pickers | `ACTIVITY_TYPES`, `EVENT_TYPES` | 3 | TEST-AD08 | AC-AD05 |
| REQ-AD08 | J-AD02, results card | results table, routes, command | 3 | TEST-AD09 | AC-AD05 |
| REQ-AD09 | J-AD02, member view | results GET scope | 3 | TEST-AD10 | AC-AD06 |
| REQ-AD10 | J-AD03, series form | recurrence parser, activities | 3 | TEST-AD11 | AC-AD07 |
| REQ-AD11 | facilities rental series | recurrence default | 3 | TEST-AD12 | AC-AD07 |
| REQ-AD12 | all surfaces | i18n catalogs | 1–3 | TEST-AD04 | AC-AD08 |
| REQ-AD13 | export, deletion, departure, isolation | club tables, contributors, inventory | 3 | TEST-AD10, AD13 | AC-AD06 |

## Rollout, Migration, and Rollback

- **Migrations (Ask First, Q-AD10, approved 2026-12-12):** three additive migrations, one per phase: (1) `club_core_sections.discipline text not null default 'football'`; (2) `groups_groups.level_entry_id uuid null` + index; (3) table `activities_competition_results`. Generated with `yarn db:generate`, reviewed, never applied by the agent to a real database.
- **Seed:** no data backfill beyond the column default. Football clubs' dictionaries and policy rows are untouched. Discipline dictionaries are created on first use (DD-AD11).
- **Compatibility:** additive keys and one new enum value. Every in-repo reader of `type` (PZPN export, SZSP mapping, public schedule, member app labels, club event parts, calendar colours) handles `competition` in phase 3. `Recurrence.parse` gains an optional argument; existing callers compile and behave unchanged. Recorded in `BACKWARD_COMPATIBILITY.md` §2 as an additive change in each phase PR.
- **Rollback:** phase 1 — drop the column; dictionaries created for other disciplines stay as inert club dictionaries. Phase 2 — drop the column; levels in dictionaries stay. Phase 3 — before redeploying an older release, convert or cancel `competition` series (the `down` of the migration names the query) and delete daily series sessions or keep them (sessions are ordinary rows; only editing the rule would fail on an old release).

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| A football screen changes by accident | breaks "nothing visible changes" | TEST-AD02 regression; football template = today's lists; type picker order fixed | low |
| A club picks the wrong discipline and has groups set up | the discipline is stuck | the 409 names the groups; clearing categories and levels is a group edit | low |
| A provisional swimming template does not match the design partner | relabelling work for the club | Q-AD01: the design partner reviews before phase 1; entries are editable | low |
| Results read as a ranking | conflict with N01 | no sort by result across sessions, no aggregation, guardians see only their own child | low |
| Daily series used for long periods | many sessions | 31-session cap, required end | low |
| E47 overlap on levels | duplicated concept | levels are group labels only; E47 reads them through `groups.sectionLevels` | low |
| Shared parser change affects facilities | rental validation changes | opt-in option; TEST-AD12 | low |

## Acceptance Criteria

- [x] **AC-AD01** — A club administrator creates a section with discipline swimming; the club gets the swimming category dictionary (and, after phase 2, the levels) once, editable. *Evidence:* PR #1505 (#1501) and PR #1518 (#1502, levels seeded by `groups.disciplineSeeder`); `club_core/TEST-AD01-swimming-section-seeds-categories.spec.ts`, `groups/TEST-AD06-group-levels.spec.ts`.
- [x] **AC-AD02** — For an existing football club every section reads football, and the age category tab, group form, pickers, type list, policy page, PZPN and SZSP views return exactly what they returned before the release. *Evidence:* PR #1505 (column default `football`, PZPN list moved to `@vereino/core` `disciplines.ts` unchanged); `club_core/TEST-AD02-football-club-unchanged.spec.ts`, also run against phase 3 in PR #1521.
- [x] **AC-AD03** — A group's category picker offers only its section's discipline entries, and the server refuses an entry of another discipline or a kind the template does not allow. *Evidence:* PR #1505; `groups/TEST-AD05-category-of-section-discipline.spec.ts`, `club_core/TEST-AD03-discipline-change-guard.spec.ts`, `groups/TEST-AD07-other-discipline-own-categories.spec.ts`.
- [x] **AC-AD04** — A swimming group shows its level in the group list, the record and the public catalogue, and the list filters by it. *Evidence:* PR #1518 (`groups_groups.level_entry_id`, `GET /api/groups/options/levels`, list filter, record, public catalogue); `groups/TEST-AD06-group-levels.spec.ts`.
- [x] **AC-AD05** — A coach records a place and/or a value per present participant on a `competition` session after its start; the session has no opponent and no team score. *Evidence:* PR #1521 (#1503: `activities.occurrences.record_results`, `GET/PUT /api/activities/occurrences/{id}/results`, 422 `opponent_not_applicable`), PR #1672 (#1637, the competition's declaration kind), PR #1711 (#1710, the facilities slot dialog offers `competition`); `activities/TEST-AD08-competition-type.spec.ts`, `activities/TEST-AD09-competition-results.spec.ts`, `facilities/ISSUE-1710-slot-competition-type.spec.ts`.
- [x] **AC-AD06** — A guardian sees only their own child's result; club B ids answer 404; results appear in the person data export and disappear with a leaving person and a deleted club. *Evidence:* PR #1521 (club tables, person export, departure erasure; isolation inventory `activities.json` entry `/api/activities/occurrences/[id]/results`); `activities/TEST-AD10-results-visibility.spec.ts`, `activities/TEST-AD13-results-export-and-erasure.spec.ts`, `ISSUE-628-cross-club-isolation`.
- [x] **AC-AD07** — A daily series with an end and at most 31 sessions is created and shown as "every day"; longer or open daily rules are refused; facility rentals still refuse daily rules. *Evidence:* PR #1521 (`Recurrence.parse` option `frequencies`, `MAX_DAILY_SESSIONS` = 31, `daily_too_long`); `activities/TEST-AD11-daily-series.spec.ts`, `facilities/TEST-AD12-rental-daily-refused.spec.ts` (asserts 400: the rental API takes ISO weekdays, never an RRULE; a unit test covers a stored daily rule — changelog `2026-12-12-issue-1503-phase-3-daily-series.md`), updated `E03-S02-scope-and-validation.spec.ts`.
- [x] **AC-AD08** — Every new text exists in `pl.json` and `en.json`; template labels are Polish. *Evidence:* the `activities`, `groups`, `club_core` and `facilities` catalogs have identical en/pl key sets (2021, 611, 1164 and 1568 keys, checked 2026-12-20 on `main`); template labels in `@vereino/core` `disciplines.ts` are Vereino's own Polish wording (Q-AD01); `i18n:check-hardcoded` in `yarn verify`.
- [x] Every listed backend surface matches its recorded Open Mercato reference and uses the canonical shell/components, shared API helpers, semantic tokens, and complete loading, empty, error, conflict, keyboard, accessibility, responsive, light-mode, and dark-mode states. *Evidence:* `club_core/TEST-AD04-section-discipline-ui.spec.ts` (section form and discipline tabs in pl and en, at 375 px and on the desktop, light and dark mode with axe); the UI parts of TEST-AD06 and TEST-AD09; stale-lock 409 in TEST-AD09.
- [x] Every affected API and UI path has self-contained integration coverage and the configured validation gate passes. *Evidence:* TEST-AD01…AD13 and ISSUE-1710 under `packages/app/.ai/qa/tests/{club_core,groups,activities,facilities}/`; the new routes have isolation probes (`route-isolation:check`); PRs #1505, #1518, #1521, #1672 and #1711 merged through the merge train after `yarn verify` and their integration tests passed.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md` (club tables, isolation inventory, required fields, testid rule, `next/server` rule), `SPEC-000-template.md`, `BACKWARD_COMPATIBILITY.md` §1–§2, D-006, D-024, D-034, D-041, D-064, brief N01 |
| Data models, APIs, events, UI, and tests are internally consistent | pass | Requirement Traceability |
| Every workflow completes end to end without a catch-all integration phase | pass | phase 1: J-AD01 1–3, J-AD04; phase 2: J-AD01 4; phase 3: J-AD02, J-AD03 |
| Platform-native reuse and extension points were chosen before custom code | pass | Reuse and Ownership Map (platform dictionaries, optional DI) |
| UI contracts identify references, canonical components, and theme/state coverage | pass | UI and Interaction Contracts |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | Implementation Phases |
| Blocking open questions resolved and Ask First items approved | pass | owner decisions of 2026-12-12 on #1455: defaults accepted for Q-AD01…Q-AD09 and Q-AD12; Q-AD10 and Q-AD11 approved |

Verdict: `Ready for implementation — the owner accepted the recommended defaults of Q-AD01…Q-AD09 and Q-AD12 and approved the Ask First items Q-AD10 and Q-AD11 on 2026-12-12 (#1455).` Close-out 2026-12-20 (#1763): `Implemented — phase 1 (PR #1505), phase 2 (PR #1518) and phase 3 (PR #1521) merged, with the follow-ups #1637 (PR #1672) and #1710 (PR #1711); every acceptance criterion is ticked with its evidence above; no open item remains.`

## Open Questions

Every question has a recommended default; "accept the defaults" is a valid answer.

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-AD01 | Which disciplines ship first, and is the provisional swimming template (age bands *Dzieci do 8 lat* … *Dorośli*; levels *Oswajanie z wodą* … *Grupa sportowa*) right, or should the swimming design partner review it first? | Władek Kuć | phase 1 | decided 2026-12-12 (owner, [#1455 comment 7639777142](https://github.com/wladku/Vereino/issues/1455#issuecomment-7639777142)): recommended default accepted — football, swimming and other; ship the provisional swimming template, written in Vereino's own words, and let the design partner correct it in their club (entries are editable); later corrections only change the template for new clubs |
| Q-AD02 | Own categories and levels **per discipline in the club** (all swimming sections share one set) or **per section** (each section its own copy)? | Władek Kuć | phase 1 | decided 2026-12-12 (owner, [#1455 comment 7639777142](https://github.com/wladku/Vereino/issues/1455#issuecomment-7639777142)): recommended default accepted — per discipline in the club (DD-AD02); per section can be added later as an override without moving data |
| Q-AD03 | May a club name its own discipline (for example "Szachy") instead of "Inne"? | Władek Kuć | no | decided 2026-12-12 (owner, [#1455 comment 7639777142](https://github.com/wladku/Vereino/issues/1455#issuecomment-7639777142)): recommended default accepted — not now; "Inne" with the section's own name; add more catalogue disciplines (ski, athletics, martial arts, dance) on request, one PR each |
| Q-AD04 | Should "Inne" seed age categories, or start empty? | Władek Kuć | phase 1 | decided 2026-12-12 (owner, [#1455 comment 7639777142](https://github.com/wladku/Vereino/issues/1455#issuecomment-7639777142)): recommended default accepted — start empty with the "Dodaj kategorię" action; levels seeded (*Początkujący*, *Średniozaawansowany*, *Zaawansowany*) |
| Q-AD05 | May a section's discipline change after its groups use categories or levels? | Władek Kuć | phase 1 | decided 2026-12-12 (owner, [#1455 comment 7639777142](https://github.com/wladku/Vereino/issues/1455#issuecomment-7639777142)): recommended default accepted — refuse with a clear message (409) until the groups are cleared; no automatic mapping |
| Q-AD06 | A competition result: place and a free value (time, distance, points) as text, or typed values with units? | Władek Kuć | phase 3 | decided 2026-12-12 (owner, [#1455 comment 7639777142](https://github.com/wladku/Vereino/issues/1455#issuecomment-7639777142)): recommended default accepted — place and/or a free value up to 40 characters (DD-AD08); nothing is computed from it |
| Q-AD07 | Who sees a child's result? | Władek Kuć | phase 3 | decided 2026-12-12 (owner, [#1455 comment 7639777142](https://github.com/wladku/Vereino/issues/1455#issuecomment-7639777142)): recommended default accepted — staff with access to the session, the child and the child's guardians; never public, never other families, no rankings (N01) |
| Q-AD08 | Should guardians be notified when a result is recorded? | Władek Kuć | no | decided 2026-12-12 (owner, [#1455 comment 7639777142](https://github.com/wladku/Vereino/issues/1455#issuecomment-7639777142)): recommended default accepted — no notification in this spec; the result shows on the session |
| Q-AD09 | Daily series: cap of 31 sessions with a required end, any type? Or only for type *Obóz*? | Władek Kuć | phase 3 | decided 2026-12-12 (owner, [#1455 comment 7639777142](https://github.com/wladku/Vereino/issues/1455#issuecomment-7639777142)): recommended default accepted — any type, required end, at most 31 sessions; no `BYDAY` filter (a camp without weekends is a weekly series on weekdays, as today) |
| Q-AD10 | **Ask First:** approve three additive migrations: `club_core_sections.discipline` (text, default `football`), `groups_groups.level_entry_id` (uuid, nullable), and the new table `activities_competition_results` (with its club tables, data export and departure registration)? | Władek Kuć | phases 1, 2, 3 | approved 2026-12-12 (owner, [#1455 comment 7639708250](https://github.com/wladku/Vereino/issues/1455#issuecomment-7639708250)) — no new module, no new dependency; nothing existing breaks |
| Q-AD11 | **Ask First (contracts):** approve the new enum value `competition` for activity types, the new routes (`/api/groups/options/levels`, `/api/activities/occurrences/{id}/results`), the command `activities.occurrences.record_results`, the event `activities.occurrence.results_recorded`, the optional DI seams (`groups.disciplineSeeder`, `groups.disciplineUsage`, `groups.sectionLevels`, `activities.disciplineSeeder`), the new error codes, and the optional `frequencies` option of `Recurrence.parse`? | Władek Kuć | phases 1, 2, 3 | approved 2026-12-12 (owner, [#1455 comment 7639708250](https://github.com/wladku/Vereino/issues/1455#issuecomment-7639708250)) — all additive; every in-repo reader updated in the same PR |
| Q-AD12 | Daily series and competitions work without discipline templates. Keep one spec with separately buildable phases, or split them into their own specs? | Władek Kuć | no | decided 2026-12-12 (owner, [#1455 comment 7639777142](https://github.com/wladku/Vereino/issues/1455#issuecomment-7639777142)): recommended default accepted — one spec as #1455 asks. Phase 3 may ship as two PRs (competition, daily series), and the daily slice depends only on itself |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-11-vereino-any-discipline/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row), so parallel PRs never conflict here; `cat .ai/specs/changelog/2026-12-11-vereino-any-discipline/*.md` lists them in date order. Never add rows to this section; the first entry is `2026-12-11-initial-draft.md` holding `| 2026-12-11 | Initial draft |`.
