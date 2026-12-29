# Vereino — Fixture import from a file or a paste (REQ-039, E58)

**Date**: 2026-12-19
**Status**: In progress (phases 0–2) — [owner decision on PR #1808](https://github.com/wladku/Vereino/pull/1808#issuecomment-7892903871) of 2026-12-20: the Ask First item Q-FI01 approved as specified; Q-FI02, Q-FI03, Q-FI05, Q-FI06 and Q-FI08 decided with the recommended defaults. Phase 3 (paste) waits for Q-FI04 (the owner's anonymised paste sample); L-FI01 (Q-FI07, lawyer) gates only the production release of the paste. Spec story #1780, epic E58 #1779.

> Use `om-spec-writing` for every new application, multi-module feature, or other non-trivial business slice. Keep every section below; write `N/A — {reason}` when a section does not apply. Change the status to `Ready for implementation` only after every blocking open question is resolved and the traceability table covers every requirement.

## TLDR

A section coordinator of KS Victoria types the spring round of every football team into the calendar by hand today. That is about 10–15 matches a team (gap analysis P9, `.ai/analysis/2026-12-19-gap-analysis.md`). This spec closes REQ-039 of the club spec (`.ai/specs/implemented/2026-10-20-vereino-club-management.md`) in the format the owner decided after V-14 (#593, 2026-11-24 and 2026-11-26; kept by E58 #1779 on 2026-12-19).

- **Two sources, no sync:**
  - a **template** (CSV or XLSX) that the coordinator fills in, with columns for date, time, home, away and optional venue and round;
  - a **paste** of the league portal's "Mecze" rows.
- **No live connection to the portal:** Vereino never calls the portal or reads it. Its terms forbid extraction (V-14).
- **ICS is dropped.**
- **One page, phone-first:** `/club/fixtures` lets the coordinator pick a team, upload the template or paste the text, and see a **preview**. Every row is classified as new, updated, unchanged, conflict, past, not your team or error, and an error names its column.
- **Commit:** after the preview the coordinator commits. Every new fixture becomes a one-off `match` activity with one session, created through the same path as a hand-made match. Every changed fixture moves the existing session through the existing session update.
- **Re-import never duplicates.** A fixture key (date, home or away, opponent) is stored on the activity (`external_fixture_id`). A match the portal postponed is recognised and moved, not added again.
- **Home or away is detected automatically:** the club's own team is the team name that appears in every row of the file. The coordinator confirms it or picks another name.
- **Conflicts are listed, never created:** a home match that collides with a facility booking, another session or the place's capacity shows as a conflict in the preview, and the commit skips it.
- **Who may import:** the section coordinator for the teams of their section, and the club administrator.
- **Reused:**
  - the CSV/XLSX reader of the family import, moved to `@vereino/core` because it now has a second consumer and runs in the browser too;
  - `writeOneOffEvent` and `findConflicts`/`occupancyProvider` of `activities`;
  - `activities.occurrences.update`, including its "match moved" notification;
  - the external teams of `groups`.
- **Ask First (Q-FI01, approved by the owner on 2026-12-20):**
  - one migration: one nullable column and one partial unique index on `activities_activities`;
  - two new routes;
  - one new command;
  - one new page;
  - the reader's move to `@vereino/core`, with its two dependencies.
- **One ⚠ lawyer item (L-FI01):** whether copying a team's fixtures from the portal by hand or by paste is allowed under the portal's terms.
- **Smallest coherent outcome (phase 1):** the KS Victoria coordinator uploads the filled template for "Seniorzy" and sees the preview. They commit 13 matches, re-import the same file, and get 13 "unchanged" rows and no duplicate. A postponed match moves instead of being added again.

## Problem Statement

- **Today:** a coordinator creates each league match one at a time with "New event" (`/club/events/new`, `activities.events.create`), typing the date, the time, the opponent and the venue. The league portal publishes a team's fixtures only as HTML. There is no export, its JSON API is behind reCAPTCHA, and its terms (regulamin §VII.3) forbid extracting the database (V-14, 2026-10-27).
- **The pain:**
  - For about 13 matches a team and several teams a section, this is about an hour of typing per round.
  - The portal moves kick-off times during the round, and the coordinator must find and correct each match by hand.
  - Typos in opponent names create duplicate external teams.
- **Evidence:** the owner took the item back from *Later* on 2026-12-19 (#593, E58 #1779) for the first football club starting in January.
- **Why the existing behavior is not enough:**
  - The family import (REQ-036) imports people, not sessions.
  - The PZPN export (`/club/reports/pzpn`) goes the other way.
  - The club spec's planned contract (`format: ics|csv`, one route) contradicts the owner's decision and was never built (`activities/data/entities.ts:40`, `activities/README.md:110–112`).

## Overview and Success Measures

- **Primary outcome:** a coordinator puts a team's round into the calendar in under 5 minutes, and a re-import after the portal changes times updates the moved matches without a duplicate. Target: no duplicate `match` session from a re-import in the pilot clubs.
- **Leading indicators:**
  - the number of imports committed per club (audit log entries of `activities.fixtures.import`);
  - the share of rows that are `error` in previews (from the server log of the preview route, as counts only);
  - external teams created by the import compared with those created by hand.
- **Baseline:** unknown. Matches are typed by hand, and there is no count of time spent. Measure the first round after release.
- **Market / product reference:**
  - ProTrainUp and Vibeclass let a club add league matches one at a time, or sync them from their own league integrations. No product found offers a legal import from Łączy nas piłka.
  - Spond and TeamSnap import a schedule from a CSV with a fixed template and a preview (vendor help pages).
  - **Adopted:** a fixed template with a downloadable sample, a preview before any write, and re-import that updates.
  - **Rejected:** a column-mapping wizard. The template is ours and the paste has a known shape, so mapping adds steps on a phone. Also rejected: an ICS feed, which the portal does not publish (V-14).

## Goals

- **REQ-FI01** (REQ-039) — A coordinator imports a team's fixtures from the filled template (CSV or XLSX). Each fixture becomes a `match` session of that team with its date, time, opponent, venue and home or away.
- **REQ-FI02** (REQ-039) — Re-importing a file never duplicates a fixture. A fixture whose time, place or venue changed updates the existing session, and an unchanged one is left alone.
- **REQ-FI03** (AC-039) — Before anything is saved, the preview shows every row with its classification:
  - a conflict with a facility booking, another session or the place's capacity is listed and not created;
  - a row error names the row, the column and the problem.
- **REQ-FI04** — The opponent is matched to an existing external team by name (letter case, diacritics and spacing ignored), or created once.
- **REQ-FI05** — A coordinator pastes the portal's "Mecze" rows instead of filling in the template, and gets the same preview.
- **REQ-FI06** — A match that the portal moved to another date, including a postponement after the original date, is recognised as the same match on re-import and moved, instead of being added a second time.
- **REQ-FI07** — An import can be undone while none of its new matches has attendance, declarations or a score.

## Non-goals

- Any connection to the league portal (API, scraping, scheduled fetch, browser extension). It returns only under a written PZPN licence (V-14).
- ICS import, a column-mapping step, and importing results, tables, squads or referees.
- Deleting or cancelling a match that is missing from a later file. It is listed as "not in the file", and the coordinator cancels it by hand (Q-FI06).
- Bulk editing of imported matches, and importing other activity types (tournaments, sparrings, trainings).
- Notifying families about newly created matches (Q-FI08). A moved match notifies them through the existing `activities.occurrence.updated` subscriber.
- An XLSX template download. The downloadable template is CSV; XLSX is accepted on upload (DD-FI06).

## Proposed Solution

1. **The reader moves to `@vereino/core`.** The CSV/XLSX reader of the family import moves from `people/lib/import-{sheet,csv,xlsx,file}.ts` to `packages/core/src/import-sheet/` and is exported from `@vereino/core`.
   - Its limits, its zip-bomb guard and its tests move with it, and `people` imports it from there.
   - It cannot go behind `@/modules/foundation`: the family import's `ImportUpload.tsx` is a client component that runs the reader in the browser, and the foundation barrel re-exports server services.
   - The reader is framework-free, so `@vereino/core` is its place under the AGENTS.md rule for a second consumer.
   - `jszip` and `fast-xml-parser` move from `@vereino/app` to `@vereino/core` (`yarn workspace @vereino/core add`). No new package enters the repository, but a dependency changes workspace, which is Ask First (Q-FI01).
   - The move ships as its own refactor PR before the fixture work, with TEST-051 green.
2. **A pure fixture library** (`activities/lib/fixture-import.ts`, 100 % unit coverage):
   - template header aliases (Polish and English);
   - date and time parsing in the club zone;
   - name normalisation;
   - detection of the club's own team;
   - the fixture key;
   - row classification from the parsed rows and a snapshot of the team's existing matches;
   - in phase 3, the paste parser (`activities/lib/fixture-paste.ts`).
3. **Preview, with no writes** — `POST /api/activities/fixtures/preview`.
   - **Input:** multipart (`groupId`, `file`), or JSON (`groupId`, `source: 'paste'`, `text`), plus the form's choices: our team name, the home place and the match length.
   - **What it does:** reads the rows, loads the team's `match` activities and their next sessions, matches the opponents, and runs `findConflicts` in `preview` mode for every row that would be written.
   - **Answer:** the classified rows, the detected team names, and a `previewHash`.
4. **Commit** — `POST /api/activities/fixtures/commit` runs the command `activities.fixtures.import`.
   - **Input:** the same normalised rows the preview returned, the rows the coordinator kept, the form choices and the `previewHash`.
   - Under the club's schedule lock, the command classifies the rows again. If the classification differs from the preview, it answers 409 `fixture_preview_stale` and writes nothing.
   - **Before the lock**, the route creates the missing opponents through `groups.external_teams.create` (command bus, each with its own audit entry and transaction). An opponent created by an import that later fails or is undone stays, and the next import reuses it by name.
   - **Under the lock**, in one transaction on the command's EntityManager, it does the following:
     - checks every kept row at once: opening hours (`eventOutsideOpeningHours`) and one `findConflicts(…, 'save')` over all candidates. Any refusal answers 409 `fixture_conflict` with the full list, and nothing is written;
     - creates new matches through `writeOneOffEvent`, stamping `external_fixture_id`;
     - stamps adopted matches;
     - moves updated and moved sessions through `moveSession`.
   - `moveSession` is a helper extracted from `activities.occurrences.update` into a file with no `registerCommand`, as `one-off-event.ts` is for events. It runs on the caller's EntityManager and does not take the lock again. The command itself is not called from inside the import, because its own `lockSchedule` would wait on a second connection for the lock the import already holds. The helper writes exactly what the command writes for a session of a one-off activity today, including the activity's own date and time fields, so the import keeps the same invariant.
5. **A phone-first page** `/club/fixtures`, linked from the team's group record in the panel and from the coordinator's calendar.

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| **DD-FI01** The format is a fixed template (CSV/XLSX) or a paste of the portal's rows; there is no ICS | Owner decision after V-14 (#593, 2026-11-24/26, E58 #1779). The portal exports nothing | the club spec's `format: ics\|csv` | contradicts V-14 and the owner; nothing to import ICS from |
| **DD-FI02** One fixture is one **one-off `match` activity** with one session, created by `writeOneOffEvent` | a hand-typed match is the same record, so every existing screen, report, declaration and PZPN export works unchanged; conflicts and opening hours are checked by the same code | one recurring activity per team holding all fixtures as detached sessions | needs a fake RRULE, and one fixture moving would touch a shared series |
| **DD-FI03** The fixture key is stored: `external_fixture_id` = `v1\|<date>\|<H or A>\|<opponent>`, where `H` or `A` says whether our team plays at home, the opponent name is normalised (lowercase, diacritics removed, punctuation folded to single spaces), and the date is the file's date in the club zone. It is unique per (organization, group) among live activities, and our own team's name is not part of it. This is the owner's (date, home, away) of V-14 with our own side reduced to H or A: within one team the two are the same fixture | the portal shows no match id (V-14). A stored key survives renaming an external team, a different spelling of our own team between a paste and a template, and moving a session by hand, so a re-import still finds the match | derive the key on every read from the session date and the opponent's name, with no column | a hand-moved match or a renamed opponent would no longer match, which duplicates it — the failure the owner wants gone |
| **DD-FI04** A match typed by hand before the first import is **adopted**. The row is classified `adopted` (with a changes list when the time, place or venue differ) when exactly one un-keyed, live `match` of the team on the same date has an opponent with the same normalised name and the same home or away. The commit stamps its key and applies the changes. A hand-typed match with no opponent, or two candidates, is never adopted: the row is `new`, and the preview shows the candidate as "possibly the same match" | clubs start by typing the first matches by hand; without adoption the first import duplicates them | always create | duplicates |
| **DD-FI05** The club's own team is detected as **the name present in every readable row**. If no name or more than one name qualifies, the coordinator picks from the names in the file. Rows without that name are `not_our_team` | a team's fixture list always contains the team; a group's internal name ("Seniorzy") rarely equals its league name ("KS Victoria II"); no new group field is needed | a new group field "name in the league" | a migration in `groups` and one more setting to maintain; detection covers the case |
| **DD-FI06** The template is downloaded as CSV (UTF-8 BOM, `;`, localized headers), built on the client from the i18n catalog; XLSX is accepted on upload | no download route and no XLSX writer; Excel and Google Sheets open the CSV and save either format | an XLSX template route | one more route contract and a writer for one file |
| **DD-FI07** Two-step **stateless** preview and commit. The commit sends the preview's normalised rows and a `previewHash`: a SHA-256 over the **kept** rows only, each with its key, classification, target session id and `updated_at`, and the values to write. The server classifies again under the lock. A change to a row that is not kept (for example a blocker's list) does not make the preview stale | no staging table, no stored file, no retention; at most 200 rows; the rows are the coordinator's own input, so a tampered row is only what they could type by hand, and every authorization and conflict check runs again | stage rows in a table, as the family import does (DD-38) | that import needs a review queue and PESEL matching across sessions; fixtures need neither |
| **DD-FI08** **Conflicts are not created.** A conflicting row (place tree, coach, facility booking through `findConflicts`, or the place's opening hours) is excluded from the commit and listed. Under the lock the commit checks all kept rows in one pass before writing anything. A conflict that appeared since the preview fails the whole commit with 409 `fixture_conflict` and the full list (`conflictErrorSchema` items, plus `{ rowNo, kind: 'closed', opening }` for opening hours), and the coordinator previews again. `writeOneOffEvent`'s own per-row refusals stay as a safety net and are mapped to the same 409 | AC-039: "listed instead of created"; one transaction keeps the import all-or-nothing, so a retry never half-applies | create with `needs_reschedule`, as the daily job does | the daily job cannot refuse; a coordinator in front of a preview can |
| **DD-FI09** A row whose start (date and time in the club zone) is before now is `past` and never written | results and attendance live on past sessions; re-importing a whole season must not rewrite history | update past sessions too | could move a played match |
| **DD-FI10** Feature gate `activities.manage` plus the grant kinds `coordinator` (the group's section) and `club_admin`, the same as planning a series (`PLAN_KINDS`). A coach may not import (Q-FI02) | the coordinator plans the section's schedule (club spec); no new feature id, no role catalogue change | a new feature `activities.fixtures.import` | an extra feature to seed for the same people |
| **DD-FI11** The paste parser (phase 3) reads records, not columns. A record starts at a line holding a date and contains: <br>• an optional `HH:MM` time; <br>• an optional round ("5. kolejka", "Kolejka 5"); <br>• two team cells (tab-separated, or one cell split at " - ", " – ", " vs "). <br>Score tokens and the status words of a fixed list are ignored. "Odwołany" and "Przełożony" (cancelled, postponed) make the row `skipped_status` | the portal's list is an Angular page (V-14), so a copied selection arrives as tab-separated cells or as one cell per line depending on the browser; a record parser accepts both | a column-position parser | breaks on the first layout change; the owner's real sample (Q-FI04) is the test fixture |
| **DD-FI12** A "moved" match (phase 1). All of these must hold: <br>• the file has (H or A, opponent) on date D and no keyed match has that key; <br>• the team has exactly one keyed match with the same (H or A, opponent) on another date D′; <br>• that match is `planned`, with no attendance and no score, and D′ may be past (postponements usually come on or after the original date); <br>• no row of the file has the key of D′. <br>Then the row is `moved` (D′ → D), and the commit moves that session and re-keys it. Outside this exact pattern the row is `new` | the portal postpones matches; the key holds the date, so without this rule a postponed match would be added twice; the pattern is safe because a pairing meets once per round and the return match swaps home and away | ask the coordinator to link rows by hand | an extra decision step on a phone for a frequent case |
| **DD-FI13** The commit command is undoable (phase 2). Undo deletes the matches the import created, if none has attendance, a declaration or a score. It clears the key of adopted matches and restores their previous values. It restores the time, place, venue and key of the sessions it moved, if they are still planned. Otherwise undo answers 409 `fixture_undo_blocked`. Opponents it created stay | reversibility of a bulk write; the coordinator imported the wrong team's file | no undo; delete by hand | 13 deletions on a phone |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| **Fixture** | One row of the template or one record of the paste: date, time, home team name, away team name, optional venue text, optional round | the file or the paste (never stored as such) | unreadable row → `error` with a code and a column |
| **Our team name** | The name, as written in the file, that stands for the selected group: detected (DD-FI05) or picked | the preview form | none detected and none picked → the preview answers 200 with `ourTeam: null`, the rows unclassified and the team picker shown; the commit refuses a missing or unknown `ourTeam` with 422 `fixture_team_unknown` |
| **Home / away** | Our team is the home team → a home match at the **home place**. Our team is the away team → an away match: `is_away = true`, with the typed venue from the row's venue column, or else the opponent's name | the row | a home row with no home place → `error` `place_required` |
| **Home place** | The row's venue column, matched to a club place by normalised name, or else the place picked in the form (default: the place of the team's most recent home match) | `club_core` places | an unknown place name → `error` `place_unknown` |
| **Match length** | End = start + the form's match length (default 120 minutes, 30–300) | the form | out of range → 422 `validation_failed` |
| **Fixture key** | `v1\|yyyy-mm-dd\|H or A\|norm(opponent)`; `norm` = NFKD, drop combining marks, lowercase, every run of non-letters/digits → one space, trim | `activities_activities.external_fixture_id` | two rows of one file with the same key → the second is `error` `duplicate_in_file` |
| **Classification** | `new`, `adopted` (DD-FI04, with changes), `updated` (lists changed fields: start time, end time, place or venue), `unchanged`, `moved` (DD-FI12), `conflict` (would be new, adopted, updated or moved, but `findConflicts` or opening hours refuse), `past`, `not_our_team`, `skipped_status` (paste, phase 3), `error` | the pure library | only `new`, `adopted`, `updated` and `moved` rows that the coordinator keeps are written |
| **Time missing** | A row with a date and no time (the portal shows times late) is `error` `time_missing` | the row | the coordinator imports again when the portal shows the time (Q-FI03) |
| **Opponent** | The opponent name is matched to the club's live external teams by normalised name. With several matches, the oldest one (`created_at`, then `id`) is taken, deterministically. With none, one team per distinct normalised name is created before the commit | `groups_external_teams` | — |
| **Limits** | the file limits of the family import (5 MB, 100 columns, 1000 characters a cell); at most 200 fixture rows; a paste of at most 50 000 characters | `foundation` reader, the fixture library | over the limit → 422 `fixture_too_large` |
| **Not in the file** | a keyed, planned, future match of the team whose key no row produced | the preview | listed as information only; never cancelled (Q-FI06) |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Section coordinator | preview and commit imports for `team` groups of their sections; undo their imports (a team of another section answers 403 `scope_denied`, as for every section-scoped write) | grant kind `coordinator` matching the group's `section_id` (`authorizeScoped`, `groupTarget`) | `activities.manage` |
| Club administrator | the same for every team of the club | grant kind `club_admin` | `activities.manage` |
| Coach, guardian, participant | none (they see the resulting matches as today) | — | — (403 on the routes) |

- **Scope:** `tenantId` and `organizationId` come from the session (`resolveScope`), never from the payload.
- **Group lookup:** the `groupId` is read inside that scope. A group of another club answers 404 `group_not_found`, like an unknown id (D-034). A group of another section of the same club answers 403 `scope_denied` (`authorizeScoped`). A `class_group` answers 422 `activity_type_requires_team`.
- **No system-scope operation.**

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| CSV/XLSX reading with limits | reuse, moved | `@vereino/core` (from `people`) | public export of `@vereino/core` | second consumer (AGENTS.md); framework-free and also used in the browser; one hardened reader |
| Match records, conflicts, opening hours, schedule lock | reuse | `activities` (`writeOneOffEvent`, `findConflicts`, `lockSchedule`, `assertNoConflicts`) | in-module calls | a fixture is a match |
| Moving a session and telling the families | reuse, extracted | `moveSession`, extracted from `activities.occurrences.update`, and `notify-occurrence-moved` | in-module call on the import's EntityManager; the existing event `activities.occurrence.updated` with `change` | no new notification; no nested lock |
| Opponents | reuse | `groups` (`groups_external_teams`, `groups.external_teams.create`) | a new read-only DI service method `groupDirectory.findExternalTeamsByNames(scope, names)` that returns id, name and normalised name; the command through the command bus | no cross-module ORM relation; ids only |
| Club places for the home place | reuse | `club_core` place option source (already used by the event form) | existing option route | — |
| Facility bookings | reuse | `vereino.occupancyProvider` (foundation, phase 5 of the club spec) | `findConflicts` | — |
| Fixture key, classification, paste parser | app-own | `activities/lib` | pure functions | new domain logic |

## Architecture and Data Flow

```text
/club/fixtures (coordinator, phone)
  ├─ download template (client-built CSV from i18n)                → no server call
  ├─ POST /api/activities/fixtures/preview  (multipart file | JSON paste)
  │     → @vereino/core readImportFile / fixture-paste parser
  │     → fixture-import.classify(rows, existingMatches, opponents, form)
  │     → opening hours + findConflicts(..., 'preview') for new/adopted/updated/moved rows
  │     ← { rows[], teamNames[], ourTeam, notInFile[], previewHash }
  └─ POST /api/activities/fixtures/commit   (rows, keep[], form, previewHash)
        → groups.external_teams.create (missing opponents, before the lock)
        → command activities.fixtures.import
            lockSchedule → classify again → hash ≠ previewHash ? 409 fixture_preview_stale
            → opening hours + findConflicts(all kept, 'save') → 409 fixture_conflict (nothing written)
            → writeOneOffEvent (new; external_fixture_id) / stamp (adopted) / moveSession (updated, moved)
        ← { created, updated, moved, skipped, opponentsCreated }
        → existing events: activities.occurrence.updated (moved sessions → families notified)
```

- **Module boundaries:** everything that writes lives in `activities`, which owns matches. `groups` keeps the external teams and gains one read method. `@vereino/core` hosts the shared reader. No new module.
- **Extension points:**
  - a menu item for `/club/fixtures` in the coordinator's `/club` navigation, shown with `activities.manage`;
  - an "Import fixtures" action on the panel group record `/backend/groups/groups/[id]` for `team` groups, linking to `/club/fixtures?groupId=…`.
- **Alternatives considered:**
  - the platform's generic import (`ImportInventoryDialog` of `wms`) is a column-mapping table import for catalog records, not for scheduled sessions with conflict checks;
  - the family import's staged rows (DD-FI07).
- **Compatibility:**
  - `POST /api/activities/events`, the session routes and their payloads do not change;
  - `activities.occurrences.update` keeps its id, input and behaviour; only its body moves into `moveSession`;
  - the club spec's planned `POST /api/activities/fixtures/import` never shipped, so replacing it breaks nothing (BACKWARD_COMPATIBILITY.md: no released surface);
  - the new column is nullable, and existing rows keep null.

## User Journeys

### Journey J-FI01 — First import of the spring round (phone)

1. Ewa, the football section coordinator of KS Victoria, opens `/club/fixtures` from the menu, picks the team "Seniorzy", and taps "Download template". She fills in 13 rows in a spreadsheet app and saves the file as XLSX.
2. She uploads the file. The preview shows:
   - "Our team: KS Victoria II (found in all 13 rows)";
   - the home place, preset to "Stadion Miejski — boisko A";
   - the match length, 120 minutes;
   - 10 `new` rows, 1 `adopted` row (the match against Orzeł Wólka she had typed by hand) and 1 `conflict` (a facility booking "Turniej oldbojów" on 2027-04-17, 10:00–14:00);
   - 1 `error`: row 9 has no time ("Godzina is empty: import again when the portal shows the time").
3. She taps "Import 11 matches". The answer says "11 matches added, 4 new opponents". The matches appear in the team's calendar, and the conflict and error rows stay listed with what to do.
4. **Failures:**
   - Another coordinator booked the field between her preview and her commit → 409 and "The schedule changed — check the preview again", and nothing is saved.
   - She picks a team of another section through a stale link → 403 `scope_denied`.
   - A coach opens the page → the menu item is not shown, and the route answers 403.

### Journey J-FI02 — Re-import after the portal moved kick-off times

1. Three weeks later Ewa uploads the updated file. The preview shows:
   - 9 `unchanged` rows;
   - 2 `updated` rows (17:00 → 15:00, with old and new values side by side);
   - 2 `past` rows.
2. She commits. The two sessions move, and the families of the team get the existing "match moved" notice. No duplicate appears.

### Journey J-FI03 — Paste from the portal (phase 3)

1. On a laptop, Ewa selects the "Mecze" list on the portal, copies it, chooses "Paste rows" and pastes.
2. The parser reads the date, time, round and teams. It ignores scores and status words; a "Przełożony" row is `skipped_status`. The preview continues as in J-FI01.

### Journey J-FI04 — A postponed match

1. Rain: the portal moves "KS Victoria II – Orzeł Wólka" from 2027-03-20 to 2027-04-02, after the original date had passed. The old session is still planned, with no attendance and no score. The preview shows the row as `moved` (20.03 → 02.04) and no `new` row for it. The commit moves the session and its key.

## UI and Interaction Contracts

Reference pages:
- `/club/reports/pzpn` (`activities/frontend/club/reports/pzpn/page.tsx`): a phone-first `/club` page with a team select;
- `/club/events/new`: the place select and the venue input;
- `/backend/people/imports`: upload, a preview with classified rows and an error report;
- `.ai/guides/backend-ui.md` and its quality states.

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| `/club/fixtures` (new) | pick team → template download / upload / paste (phase 3) → preview → commit; undo the last import (phase 2) | `GET /api/groups/groups` (team option source, `kind=team`, caller's scope), places option source of the event form, `POST …/fixtures/preview`, `POST …/fixtures/commit`, the platform's undo of an audit-logged command (the same route and client helper the panel's undo uses; the implementer names it from `audit_logs` facts, no new route) | `/club/reports/pzpn`, `/club/events/new`, `/backend/people/imports/[id]` | member shell, `@vereino/ui` form primitives (`RequiredMark`, `RequiredNote`, `ErrorSummary`, `FieldErrorMessage`), cards on narrow screens and a table from `md` up, `StatusBadge` status variants | loading, empty (no team in scope: "You coordinate no team" + link to the calendar), error (422 file problems in `ErrorSummary`), conflict (409 stale or conflict: banner + "Check again"), success summary, permission denied (403 page) | REQ-FI01…FI07 |
| `/backend/groups/groups/[id]` (changed) | action "Import fixtures" on a `team` group | link only | existing group record actions | existing | hidden for `class_group` and without `activities.manage` | REQ-FI01 |
| `/club` navigation (changed) | item "Import fixtures" in the coordinator's planning group, after "Calendar" | — | existing `/club` menu entries of `activities` | existing | hidden without `activities.manage` | REQ-FI01 |

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Coordinator | Club → Calendar → **Import fixtures** | none | menu → Import fixtures → team → upload → Import (3 taps after the file is chosen) |
| Club administrator | the same in `/club`; in the panel, group record → Import fixtures | none | group record → Import fixtures → … |

| Surface / widget | Empty state guidance and action | Responsive behavior | Keyboard / focus behavior |
|---|---|---|---|
| `/club/fixtures` | no team in scope: an explanation + link to the calendar; no rows read: "No fixtures found — check that the first row holds the column names" + template link | 375 px: one card per row (date and time, "home – away", classification badge, problem text) and the action button sticky at the bottom; ≥ `md`: a table with the same columns | after preview the focus moves to the summary heading (announced through `aria-live="polite"`); on a 422 `focusFirstProblem`; the keep checkbox of each row is a labelled checkbox; Enter on the form submits the preview |

### `/club/fixtures` — Import fixtures

```text
┌──────────────────────────────────────────────┐
│ Import fixtures                               │
│ Team [Seniorzy ▾]*                            │
│ ( ) Template file  ( ) Paste rows (phase 3)   │
│ [Choose file…]   Download template (CSV)      │
│ [Preview]                                     │
├──────────────────────────────────────────────┤
│ Our team: [KS Victoria II ▾] (in all rows)    │
│ Home place [Stadion Miejski — boisko A ▾]*    │
│ Match length [120] min                        │
│ 11 new · 2 updated · 1 conflict · 1 error     │
│ ┌──────────────────────────────────────────┐ │
│ │☑ Sat 13.03 15:00  KS Victoria II – Orzeł │ │
│ │  Wólka   [New]                            │ │
│ │☐ Sat 17.04 11:00  … [Conflict] Turniej    │ │
│ │  oldbojów 10:00–14:00 at boisko A         │ │
│ │  Row 9 [Error] Godzina is empty           │ │
│ └──────────────────────────────────────────┘ │
│ Not in the file: 1 planned match (listed)     │
├──────────────────────────────────────────────┤
│ [Import 13 matches]          [Start over]     │
└──────────────────────────────────────────────┘
```

- **Behavior:**
  - Changing our team, the home place or the match length runs the preview again.
  - Only `new`, `adopted`, `updated` and `moved` rows have a keep box, checked by default; the other rows have none.
  - When the preview answers `providerFailed`, the commit button is disabled with "Facility bookings cannot be checked right now — try again later" (a save would fail closed).
  - The commit button counts the kept rows and is disabled at 0.
  - A 409 `fixture_preview_stale` or `fixture_conflict` keeps the file in the form and offers "Check again".
  - Success shows the summary and links to the team calendar.
- **Responsive and accessibility:**
  - Badges carry text, not color alone, and use status variants only (not `brand`).
  - The paste field is a labelled `textarea` with a character counter.
  - Axe runs clean in both locales.
- **Localization:**
  - namespace `activities.fixtures.*`, with `en` and `pl`;
  - the template headers come from the catalogs, and the reader accepts the headers of both languages whatever the UI locale;
  - dates and times are formatted in the club zone.
- **Design-system and theming:** semantic tokens only; light and dark mode checked; no hard-coded colors.

## Data Models

### `Activity` / `activities_activities` (changed)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `external_fixture_id` | text, nullable, ≤ 250 characters | partial unique index `activities_activities_fixture_key_unique` on (`organization_id`, `group_id`, `external_fixture_id`) where `external_fixture_id is not null and deleted_at is null` | no (club and team names, no person) | set by the import (new or adopted match), replaced when a `moved` row re-keys it, cleared by the undo of an adoption; kept when the session is moved by hand; never set by the event form; null for every existing row |

- **Migration (Ask First, Q-FI01):** one `ALTER TABLE … ADD COLUMN` and one `CREATE UNIQUE INDEX`, generated with `yarn db:generate` and reviewed. Not applied by the agent.
- **No new table.** `activities/lib/club-tables.ts` is unchanged, and export and delete of a club already cover the table.
- The club data export (`activities/lib/data-export.ts`) carries the new column only if it lists columns explicitly; the implementation checks this and adds it there.
- Uniqueness covers the race of two concurrent imports together with the schedule lock: the second insert of the same key fails, and the command answers 409 `fixture_preview_stale`.

## API, Command, and Error Contracts

Both routes are custom guarded routes, not `makeCrudRoute`. Each has per-method `metadata` (`requireAuth`, `requireFeatures: ['activities.manage']`) and `openApi`, and both are listed in `_fixtures/isolation/inventory/activities.json`.

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| `POST` | `/api/activities/fixtures/preview` | auth + `activities.manage` + group in the caller's coordinator/club_admin scope | multipart `groupId`, `file`, `ourTeam?`, `homePlaceId?`, `matchMinutes?` **or** JSON `{ groupId, source: 'paste', text, ourTeam?, homePlaceId?, matchMinutes? }` (paste: phase 2) | 200 `{ teamNames: string[], ourTeam: string \| null, homePlaceId, matchMinutes, rows: [{ rowNo, fixture: { date, time, home, away, venue?, round? } \| null, key?, classification, changes?, conflict?: { kind, blocks[], sessions[] }, error?: { code, column? }, existing?: { activityId, occurrenceId, startAt, endAt } }], notInFile: [{ occurrenceId, startAt, name }], providerFailed: boolean, previewHash }` | 400 `validation_failed`; 403 (feature, or `scope_denied` for another section); 404 `group_not_found`; 422 `activity_type_requires_team`, `fixture_format_invalid` (unreadable file: the reader's problem code), `fixture_too_large`, `fixture_team_unknown` (only when `ourTeam` names a team that no row has; no team detected and none given → 200 with `ourTeam: null`) | REQ-FI01, FI03, FI04, FI05, FI06 |
| `POST` | `/api/activities/fixtures/commit` → command `activities.fixtures.import` | same | JSON `{ groupId, ourTeam, homePlaceId?, matchMinutes, fixtures: [{ rowNo, date, time, home, away, venue?, round? }] (≤ 200), keep: rowNo[], previewHash }`, or (phase 2) `{ undoToken }` alone: the undo of the caller's own import | 200 `{ created, adopted, updated, moved, skipped, opponentsCreated, activityIds: string[], undoToken }` (phase 2 adds `undoToken`), or `{ ok: true }` for an undo; per written session the existing events (`activities.activity.created`, `activities.occurrence.updated` with `change` for moved/updated) | 409 `fixture_preview_stale` (classification or hash differs, or a concurrent key insert); 409 `fixture_conflict` with `conflicts` (`conflictErrorSchema` items and opening-hours items, all kept rows at once); 422 as above, and `fixture_team_unknown` when `ourTeam` is missing; an occupancy provider failure fails closed (500, fingerprint `activities.occupancy.provider_failed`) | REQ-FI01, FI02, FI03, FI04, FI06 |
| `GET` (phase 2) | `/api/activities/fixtures/commit?groupId=` | same | `groupId` | 200 `{ lastImport: { at, created, adopted, updated, moved, undoToken } \| null }`: the caller's own last import of the team that can still be undone (the page's history line) | 403 `scope_denied`; 404 `fixture_group_not_found`; 422 `activity_type_requires_team` | REQ-FI07 |
| command | `activities.fixtures.import` (undoable from phase 2) | grant kinds `coordinator` (section) / `club_admin` | as the commit route | audit entry with `snapshotAfter` = created activity ids and, per adopted, updated or moved session, the before and after start, end, place, venue and key; `buildLog` `redoInput` of ids only (input has no personal data, but stays small) | undo: 409 `fixture_undo_blocked` when a created match has attendance, a declaration or a score, or a moved session is no longer planned | REQ-FI07 |

- **Error codes:** `fixture_format_invalid`, `fixture_too_large`, `fixture_team_unknown`, `fixture_preview_stale`, `fixture_conflict` and `fixture_undo_blocked` are declared in `activities/lib/error-codes.ts`. Row-level codes are not HTTP errors; they appear in `rows[].error.code`:
  - `date_invalid`, `time_missing`, `time_invalid`;
  - `teams_missing`, `same_team_twice`;
  - `duplicate_in_file`;
  - `place_required`, `place_unknown`;
  - `teams_unreadable` (paste);
  - `place_closed` is not a row error: opening hours make the row a `conflict`.
- **Idempotency:** the stored key plus the partial unique index make a re-commit of the same rows produce only `unchanged` rows.
- **Optimistic locking:** the commit does not take a per-session version. The schedule lock and the classification hash stand in for it: a session edited after the preview changes the classification, so the commit answers 409 stale.
- **Template columns** (headers in Polish or English, any order, case- and diacritics-insensitive):

| Column (pl / en) | Required | Format |
|---|---|---|
| `Data` / `Date` | yes | `dd.mm.yyyy`, `yyyy-mm-dd` or an XLSX date cell |
| `Godzina` / `Time` | yes (empty → `time_missing`) | `HH:MM` or an XLSX time cell |
| `Gospodarz` / `Home` | yes | text ≤ 200 |
| `Gość` / `Away` | yes | text ≤ 200 |
| `Miejsce` / `Venue` | no | home: a club place name; away: free text ≤ 200 |
| `Kolejka` / `Round` | no | text ≤ 50, appended to the match description |

The match name is `{home} – {away}`, as written in the file. Gathering and confirm-by are `null` (the event form's empty defaults), no coach is assigned, and the description holds the round when given.

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| commit creates a match | `activities` (existing path of `writeOneOffEvent`) | existing subscribers of a created one-off activity | as for a hand-made match; no notification to families (Q-FI08) | one audit entry for the whole import |
| commit moves a session (`adopted` with changes, `updated`, `moved`) | `activities` (`activities.occurrence.updated` with `change`) | `notify-occurrence-moved`, `apply-absence-notices-on-moved` | the families get the existing "moved" notice; absence notices follow the session | existing subscriber idempotency (grouped by session) |
| commit creates an opponent | `groups.external_teams.create` | none new | a new external team | created before the lock, in its own transaction with its own audit entry; it survives a failed commit and an undo, and the next import reuses it (matched by name) |

No job, no new event id, no cache, no new notification type.

## Security, Privacy, and Compliance

- **Authorization:**
  - feature `activities.manage` and the grant scope of the group;
  - no role-name checks;
  - the opponent creation runs as the same user through the command bus, so `groups` checks its own authorization;
  - a coordinator of another section of the same club gets 403 `scope_denied`, a user of another club 404.
- **Tenant isolation:**
  - every read (group, matches, external teams, places) is narrowed to the session's tenant and organization;
  - a foreign `groupId` or `homePlaceId` answers 404, never 403 (D-034, the inventory probes `foreign-id` and `foreign-ref`);
  - the unique index includes `organization_id`.
- **Sensitive data:**
  - The file holds team names, dates and places, not persons. It is read in memory and never stored, and the server log keeps only counts.
  - The audit entry holds ids and times only.
  - No encryption map change.
- **Abuse and failure modes:**
  - XLSX zip bombs and DOCTYPE parts are refused by the moved reader.
  - Size and row limits apply.
  - A CSV cell starting with `=`, `+`, `-` or `@` is stored as text and never evaluated. Names are rendered as text, and the downloaded template contains no data.
  - The commit trusts nothing from the preview: it classifies again and checks the hash.
- **External terms:** Vereino makes no request to the league portal (V-14). ⚠ **L-FI01 (lawyer, not decided here):** the portal's regulamin §VII.3 forbids extracting database contents and secondary use without written consent. Are these allowed?
  - a coordinator copying their own team's fixtures, by hand into the template or by pasting the "Mecze" rows, into the club's private calendar;
  - the resulting matches on the club's public page.

  Working default: allowed as the club's own scheduling, with no bulk or other-team use. Listed in `docs/compliance/legal-verification.md` (*Blocks only a later release*). It gates the production release of the paste (phase 3), not the build.

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-054 (rewritten) | integration | KS Victoria, football section, `team` group "Seniorzy", coordinator of the section, place "Boisko A" with a facility booking on one fixture's slot, one `match` typed by hand on a fixture's date against "Orzeł Wólka"; a CSV template file with three future fixtures (one home on the booked slot, one home, one away) | preview, commit, re-import the same file, then a file with one time changed | preview: 1 `conflict` (booking listed), 1 `new`, 1 `adopted`; commit creates 1 match and stamps the adopted one, the conflict row is not created; re-import: all `unchanged` except the conflict, no duplicate (count of `match` activities of the group unchanged); changed time → `updated`, the session moves and the families get the moved notice | REQ-FI01, FI02, FI03 |
| TEST-FI01 | integration | as TEST-054, XLSX template with an away match, a past row, a row without time, a duplicate row, a row with an unknown place, and a home row outside the place's opening hours | preview, commit | `is_away` + typed venue; `past`, `time_missing`, `duplicate_in_file`, `place_unknown` listed with row and column; the closed-hours row is a `conflict`; opponent "orzel wolka" matched to the existing "Orzeł Wólka", a new opponent created once | REQ-FI01, FI03, FI04 |
| TEST-FI02 | security | two clubs (isolation fixture), coach of the group, coordinator of another section | preview and commit with club B's `groupId` and `homePlaceId`; coach and other-section coordinator calls | 404 for foreign ids (inventory probes); 403 for the coach; 403 `scope_denied` for the other section's coordinator; nothing written | REQ-FI01 |
| TEST-FI03 | integration | as TEST-054 | preview, then a facility booking added on a `new` row's slot, then commit | 409 `fixture_conflict`, nothing written; preview again shows the row as `conflict` | REQ-FI03 |
| TEST-FI04 | UI | coordinator on a 375 px viewport, both locales | `/club/fixtures`: pick team, upload, preview, uncheck a row, commit; keyboard only | cards layout, focus to summary, `ErrorSummary` on a bad file, success summary; axe clean; light and dark | REQ-FI01, FI03 |
| TEST-FI05 | integration (phase 3) | as TEST-054; the owner's anonymised paste sample (Q-FI04) with KS Victoria names | paste preview and commit | same classification as the equivalent template; scores and status words ignored; "Przełożony" → `skipped_status` | REQ-FI05 |
| TEST-FI06 | integration | an imported match on D′ in the past, still planned with no attendance; a second imported match on D″ with attendance | re-import with the first pairing on D, and the second on another date | first: `moved` (D′ → D), no `new`, the session moves and is re-keyed, families notified; second: `new` (attendance blocks the move) | REQ-FI06 |
| TEST-FI07 | integration | an import of two new matches, one adopted match and one updated session | undo; then a second import with attendance declared on one new match, undo | first undo deletes both new matches, clears the adopted match's key and restores the times; the opponents stay; second undo answers 409 `fixture_undo_blocked`, nothing changed | REQ-FI07 |

Unit tests (100 % of `activities/lib/fixture-import.ts`, `fixture-paste.ts` and the moved `@vereino/core` reader) cover:
- header aliases;
- dates (including XLSX serials and 1904 dates);
- the club zone around the DST change;
- normalisation;
- team detection (none, one, two candidates);
- every classification (including adoption with no opponent or two candidates, and the oldest-team pick) and every row error code;
- the hash over kept rows only;
- the moved rule's boundaries.

## Implementation Phases

### Phase 0 — Reader moved to `@vereino/core` (refactor PR)

- **Depends on:** Q-FI01 (the dependency move; approved 2026-12-20).
- **Outcome:** the family import reads CSV/XLSX through `@vereino/core`; nothing visible changes.
- **Why this order / value delivered:** isolates the only change that touches another feature; the fixture phases build on it.
- **Deliverables:** `people/lib/import-{sheet,csv,xlsx,file}.ts` and their tests moved to `packages/core/src/import-sheet/`, exported from `packages/core/src/index.ts`; `jszip` and `fast-xml-parser` moved to `@vereino/core`; `people` (server and `ImportUpload.tsx`) switched to the import.
- **Independent slices / estimated commits:** 1 commit.
- **Requirements closed:** none (precondition of REQ-FI01).
- **Tests:** the moved unit tests at 100 %; TEST-051 (family import).
- **Validation:** `yarn verify`, `yarn test:integration:vereino --filter TEST-051`
- **Exit gate:** TEST-051 green locally and in CI.

### Phase 1 — Template import with preview, re-import, postponed matches and conflicts

- **Depends on:** phase 0 exit gate.
- **Outcome:** a coordinator imports and re-imports a team's fixtures from the template; adopted, updated and postponed matches never duplicate; conflicts and errors are listed.
- **Why this order / value delivered:** removes the hand-typing for the first football club; everything else builds on the key and the preview. The moved rule is here because a re-import without it duplicates every postponed match.
- **Deliverables:**
  - `activities/lib/fixture-import.ts` (key, detection, classification including `adopted` and `moved`, hash);
  - the migration for `external_fixture_id` and its index, plus the entity field and the entity doc comment;
  - `moveSession` extracted from `activities.occurrences.update` (the command keeps its behaviour);
  - the `groupDirectory.findExternalTeamsByNames` read in `groups`;
  - the routes `fixtures/preview` (file only) and `fixtures/commit`, and the command `activities.fixtures.import` (not yet undoable);
  - the error codes, the page `/club/fixtures`, its menu item and the group record action;
  - i18n `en`/`pl` and the isolation inventory entries;
  - `activities/README.md` (remove the item from "Deferred").
- **Independent slices / estimated commits:** (a) pure library and unit tests; (b) `moveSession` extraction; (c) migration, routes and command; (d) page; (e) tests. About 5 commits.
- **Requirements closed:** REQ-FI01, REQ-FI02, REQ-FI03, REQ-FI04, REQ-FI06 (REQ-039 except the paste)
- **Tests:** TEST-054, TEST-FI01, TEST-FI02, TEST-FI03, TEST-FI04, TEST-FI06
- **Validation:** `yarn generate`, `yarn db:generate` (review only), `yarn verify`, `yarn test:integration:vereino --filter TEST-054` (and each TEST-FI id of the phase, one per run); the session-move tests of `activities` still green after the extraction
- **Exit gate:** TEST-054 green locally and in CI; the page checked at 375 px in both locales, light and dark, keyboard only.

### Phase 2 — Undo of an import

- **Depends on:** phase 1 exit gate.
- **Outcome:** a wrong import (for example the wrong team's file) is undone in one step.
- **Why this order / value delivered:** safety for a bulk write once the first clubs use it.
- **Deliverables:** `undo` for `activities.fixtures.import` with `fixture_undo_blocked`; "Undo last import" on the success summary and in the page's history line (from the audit log).
- **Independent slices / estimated commits:** 1–2 commits.
- **Requirements closed:** REQ-FI07
- **Tests:** TEST-FI07
- **Validation:** `yarn verify`, `yarn test:integration:vereino --filter TEST-FI07`
- **Exit gate:** TEST-FI07 green; AC-039 of the club spec ticked with a link to this spec.

### Phase 3 — Paste of the portal's "Mecze" rows

- **Depends on:** phase 1 exit gate (independent of phase 2); Q-FI04 (the owner's paste sample, still open on 2026-12-20: phase 3 does not start until it arrives).
- **Outcome:** the coordinator pastes the portal's list instead of filling in the template.
- **Why this order / value delivered:** saves the typing of the template; needs a real sample to be reliable, and its production release waits for L-FI01.
- **Deliverables:**
  - `activities/lib/fixture-paste.ts` with the sample as a unit fixture (KS Victoria names);
  - the JSON paste input of the preview route;
  - the "Paste rows" mode on the page behind `VEREINO_FIXTURE_PASTE`;
  - `skipped_status`.
- **Independent slices / estimated commits:** parser + tests; route input + page. About 2 commits.
- **Requirements closed:** REQ-FI05
- **Tests:** TEST-FI05
- **Validation:** `yarn verify`, `yarn test:integration:vereino --filter TEST-FI05`
- **Exit gate:** the sample pastes into the same preview as its template twin; L-FI01 noted as a release gate in the PR.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-FI01 (REQ-039) | J-FI01, `/club/fixtures`, group record action | phase 0 reader move, `external_fixture_id`, `POST …/fixtures/preview`, `POST …/fixtures/commit`, `activities.fixtures.import` | 1 | TEST-054, TEST-FI01, TEST-FI02, TEST-FI04 | AC-FI01 |
| REQ-FI02 (REQ-039) | J-FI02 | fixture key, unique index, `activities.occurrence.updated` | 1 | TEST-054 | AC-FI02 |
| REQ-FI03 (AC-039) | J-FI01 | `findConflicts` preview/save, `fixture_conflict`, row error codes | 1 | TEST-054, TEST-FI01, TEST-FI03, TEST-FI04 | AC-FI03 |
| REQ-FI04 | J-FI01 | `groupDirectory.findExternalTeamsByNames`, `groups.external_teams.create` | 1 | TEST-FI01 | AC-FI04 |
| REQ-FI05 | J-FI03 | JSON paste input, `fixture-paste.ts` | 3 | TEST-FI05 | AC-FI05 |
| REQ-FI06 | J-FI04 | `moved` classification, re-keying, `moveSession` | 1 | TEST-FI06 | AC-FI06 |
| REQ-FI07 | J-FI01 (success summary) | command undo, `fixture_undo_blocked` | 2 | TEST-FI07 | AC-FI07 |

## Rollout, Migration, and Rollback

- **Migration:** generated and reviewed in phase 1 after Q-FI01, and applied by the normal deploy. It adds a column and an index only, so the rollback is a down migration that drops them. Code that never reads the column is unaffected.
- **Rollout:**
  - No feature flag. The page shows only to holders of `activities.manage`.
  - Phase 3 ships behind the release gate L-FI01, meaning the "Paste rows" mode stays hidden on production until the lawyer item is answered (an env switch `VEREINO_FIXTURE_PASTE`, default off on production and on elsewhere).
  - The public display of imported matches follows the club's existing public schedule settings, as for a hand-made match.
- **Rollback of data:** undo (phase 2), or deleting the matches by hand. Opponents created by an import stay, like any external team.
- **Observability:** the preview route logs counts per classification. The command logs created, updated and moved counts and the fingerprint of a provider failure.

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| The portal changes the layout of its list | the paste parser reads nothing or the wrong cells | a record parser (DD-FI11); unreadable rows are `error` `teams_unreadable` and never written; the template keeps working | a layout change needs a parser update |
| An opponent is spelled differently between rounds ("Orzeł Wólka" / "LKS Orzeł Wólka") | the key changes and a duplicate is created (our own team's name is not in the key) | the key normalises spelling; the preview lists "not in the file" next to `new` rows so the coordinator sees the pair and unchecks it | a real opponent rename duplicates once; the coordinator deletes one |
| Two coordinators import the same team at once | duplicate matches | schedule lock + partial unique index → 409 stale for the second | none |
| A large re-import moves many sessions | families get many "moved" notices | only real changes are `updated`; the existing notice is grouped by session | many notices after a real league reshuffle |
| The occupancy provider is down | conflicts not visible | the preview shows `providerFailed` and the commit fails closed (existing rule) | the import waits |
| Legal (L-FI01) | the paste may be outside the portal's terms | Vereino never calls the portal; the paste is behind a switch until answered | the template stays available |
| The reader move breaks the family import | REQ-036 regression | the reader moves unchanged with its tests in its own PR (phase 0); TEST-051 in its exit gate | none |
| The `moveSession` extraction changes the session edit | regression in moving sessions | the command keeps its id and input; the existing session-move integration tests run in phase 1 | none |

## Acceptance Criteria

- [x] **AC-FI01** — The KS Victoria football coordinator imports a template of a team's future fixtures and every kept row becomes a `match` session of that team with date, time, opponent, home place or typed venue, and `is_away` for away rows. — evidence: #1862; `activities/TEST-054-fixture-template-import`, `TEST-FI01-fixture-xlsx-rows-and-opponents`, `TEST-FI04-fixture-import-phone-ui`.
- [x] **AC-FI02** — Re-importing the same file creates nothing and changes nothing; a file with a changed time moves only that session and its families get the existing moved notice. — evidence: #1862; `activities/TEST-054-fixture-template-import` (re-import unchanged; a moved kick-off updates the session and sends the moved notice).
- [x] **AC-FI03** — A fixture overlapping a facility booking, another session or the place's capacity is listed in the preview as a conflict and is not created; a conflict appearing before the commit fails the commit with nothing written. — evidence: #1862; `activities/TEST-FI01-fixture-xlsx-rows-and-opponents`, `TEST-FI03-fixture-commit-conflict`.
- [x] **AC-FI04** — An opponent spelled with other letter case or without diacritics is matched to the existing external team; a new opponent is created once per import. — evidence: #1862; `activities/TEST-FI01-fixture-xlsx-rows-and-opponents`.
- [ ] **AC-FI05** — A pasted "Mecze" list gives the same preview as the equivalent template.
- [x] **AC-FI06** — A match postponed by the portal is moved on re-import and not added again. — evidence: #1862; `activities/TEST-FI06-fixture-postponed-match`.
- [x] **AC-FI07** — An import is undone while its new matches have no attendance, declarations or score; otherwise undo is refused and nothing changes. — evidence: #1870, `TEST-FI07-fixture-import-undo`
- [x] A coach, a coordinator of another section, and a user of another club cannot preview or commit (403, 403 `scope_denied`, 404). — evidence: #1862; `activities/TEST-FI02-fixture-import-scope` and the `ISSUE-628` isolation inventory.
- [ ] Every listed surface matches its recorded reference and uses the canonical shell and components, shared API helpers and semantic tokens, with complete loading, empty, error, conflict, keyboard, accessibility, responsive, light-mode and dark-mode states.
- [ ] Every affected API and UI path has self-contained integration coverage and `yarn verify` passes.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md`, `.ai/guides/spec-delivery.md`, `om-spec-writing`, club spec REQ-039/V-14, gap analysis P9, `activities` README, people import |
| Data models, APIs, events, UI, and tests are internally consistent | pass | traceability table; TEST-054 rewritten in both specs |
| Every workflow completes end to end without a catch-all integration phase | pass | J-FI01…J-FI04 map to phases 0–3 |
| Platform-native reuse and extension points were chosen before custom code | pass | reuse map: `writeOneOffEvent`, `findConflicts`, `moveSession` (extracted), external teams, moved reader |
| UI contracts identify references, canonical components, and theme/state coverage | pass | `/club/fixtures` contract and references |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | phases 0–3 |

Verdict: `Ready for phases 0–2 — Q-FI01 approved and Q-FI02, Q-FI03, Q-FI05, Q-FI06, Q-FI08 decided by the owner on 2026-12-20 (PR #1808); Q-FI04 (paste sample) gates phase 3; L-FI01 gates only the production release of the paste.`

## Open Questions

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-FI01 | **Ask First:** please approve the following.<br>• **Migration:** a nullable column `activities_activities.external_fixture_id` and the partial unique index `(organization_id, group_id, external_fixture_id)`.<br>• **New routes:** `POST /api/activities/fixtures/preview` and `POST /api/activities/fixtures/commit`. They replace the club spec's planned `POST /api/activities/fixtures/import`, which was never built.<br>• **New command:** `activities.fixtures.import`.<br>• **New page:** `/club/fixtures`, with its menu item and the group record action.<br>• **Moved reader and dependencies:** the CSV/XLSX reader moves from `people` to `@vereino/core`, and its dependencies `jszip` and `fast-xml-parser` move from `@vereino/app` to `@vereino/core`. No new package enters the repository.<br>• **New read method:** `groupDirectory.findExternalTeamsByNames`.<br>• **New env switch:** `VEREINO_FIXTURE_PASTE` (phase 3), which keeps the paste hidden on production until L-FI01 is answered.<br>No new module, new package, job, event or feature id. | Władek Kuć | phases 0, 1, 2, 3 | **approved** as specified — 2026-12-20 ([owner decision on PR #1808](https://github.com/wladku/Vereino/pull/1808#issuecomment-7892903871)) |
| Q-FI02 | Who may import: only the section coordinator (their teams) and the club administrator, or also a team's coach? | Władek Kuć | no | **decided** 2026-12-20 ([owner decision on PR #1808](https://github.com/wladku/Vereino/pull/1808#issuecomment-7892903871)): coordinator and administrator only (DD-FI10); a coach still adds single matches with "New event" |
| Q-FI03 | A fixture without a time yet (the portal publishes times late): skip it with "import again later", or import it with a placeholder time? | Władek Kuć | no | **decided** 2026-12-20 ([owner decision on PR #1808](https://github.com/wladku/Vereino/pull/1808#issuecomment-7892903871)): skip it as `time_missing`; a placeholder time would send families a wrong time and a "moved" notice later |
| Q-FI04 | Can the owner paste one real "Mecze" list of any team into a text file (team names replaced by fictional ones) for the parser's test fixture? | Władek Kuć | phase 3 | pending — the owner will provide the anonymised sample (2026-12-20 ([owner decision on PR #1808](https://github.com/wladku/Vereino/pull/1808#issuecomment-7892903871))); until it arrives phase 3 does not start |
| Q-FI05 | A match postponed by the portal: move the existing match automatically when the exact pattern of DD-FI12 holds, or always ask the coordinator? | Władek Kuć | no | **decided** 2026-12-20 ([owner decision on PR #1808](https://github.com/wladku/Vereino/pull/1808#issuecomment-7892903871)): move automatically and show the row as "moved" in the preview (the coordinator can still uncheck it), also when the original date has passed, as long as the match is still planned with no attendance or score |
| Q-FI06 | A planned match that a later file no longer contains: leave it, or cancel it? | Władek Kuć | no | **decided** 2026-12-20 ([owner decision on PR #1808](https://github.com/wladku/Vereino/pull/1808#issuecomment-7892903871)): leave it and list it as "not in the file"; the coordinator cancels by hand (a paste of part of the list must not cancel matches) |
| Q-FI07 | ⚠ Lawyer item L-FI01: may a coordinator copy their own team's fixtures from the portal (template typed from it, or a paste) into the club's calendar and public page, given regulamin §VII.3? | lawyer, via the owner | no | pending — stays with the lawyer (2026-12-20 ([owner decision on PR #1808](https://github.com/wladku/Vereino/pull/1808#issuecomment-7892903871))); listed in `docs/compliance/legal-verification.md`; gates the production release of the paste (phase 3), not the build; **working default:** allowed as the club's own scheduling |
| Q-FI08 | Should families get a notification when matches are imported (new matches), or only see them in the calendar? | Władek Kuć | no | **decided** 2026-12-20 ([owner decision on PR #1808](https://github.com/wladku/Vereino/pull/1808#issuecomment-7892903871)): no notification for new matches (13 at once would be noise); moved matches notify as today |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-19-vereino-fixture-import/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row). Never add rows to this section; the first entry is `2026-12-19-initial-draft.md`.
