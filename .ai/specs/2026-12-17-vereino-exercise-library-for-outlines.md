# An exercise library for training outlines (D-069)

**Date**: 2026-12-17
**Status**: In progress — the recommended defaults applied on #1690 (2026-12-17, `## Default applied`): Q-EX01…Q-EX07, Q-EX09, Q-EX14, Q-EX16 as recommended; the Ask First items Q-EX10…Q-EX13 approved as specified. Q-EX08 and Q-EX15 answered by the owner on #1690 (2026-12-17, `## Owner decision`).

> Use `om-spec-writing` for every new application, multi-module feature, or other non-trivial business slice. Keep every section below; write `N/A — {reason}` when a section does not apply. Change the status to `Ready for implementation` only after every blocking open question is resolved and the traceability table covers every requirement.

Sources: D-069 (`.ai/specs/research/decisions/D-069-exercise-library-for-outlines.md`, PR #1689; points 1–6 are settled and not reopened here), D-038 and the training outlines spec [`2026-11-23-vereino-training-outlines-and-medical-expiry.md`](2026-11-23-vereino-training-outlines-and-medical-expiry.md) (E24; outlines, the library tenant, ratings, uses, reports, the club's widest level, the author terms, DD-O07…DD-O15), the any-discipline spec [`2026-12-11-vereino-any-discipline.md`](2026-12-11-vereino-any-discipline.md) (#1455; disciplines and their templates in `packages/core/src/disciplines.ts`), the section vocabulary spec [`2026-12-16-vereino-section-vocabulary-for-roles.md`](implemented/2026-12-16-vereino-section-vocabulary-for-roles.md) (D-065), D-034 and the many-clubs spec (one tenant per club), D-064 (the Enterprise methodology library, whose "own words, source named" rule the starter base follows). Code facts checked at `938d536a7` (`main`, 2026-12-17): `training/lib/outline.ts`, `lib/images.ts`, `lib/library.ts`, `services/library.ts`, `data/entities.ts`, `acl.ts`, the phone editor `components/club/OutlineEditorPage.tsx` and the panel editor `components/backend/OutlineEditForm.tsx`.

## TLDR

A coach writing an outline taps **"Add from library"** in any of the three parts (warm-up, main, cool-down), on the phone or in the panel, searches by text, filters by tags, and loads an exercise. Loading **copies** the exercise into the outline with its source credited; the copy is then the outline's own (D-069 point 3).

The library has four sources (D-069 point 2), delivered in four phases, smallest useful outcome first:

1. **Own and club exercises** (phase 1): "Save to my exercises" on any exercise of an outline, for the coach or for the club; a list of them; loading them into an outline. New table `training_exercises` in the club's tenant.
2. **Exercises of published outlines** (phase 2): every exercise of an outline listed in the D-038 library can be found and loaded on its own. No copy is made at publish time: the search reads the listed entries' parts, so an unpublished, hidden or removed outline's exercises disappear at once.
3. **Exercises shared between clubs** (phase 3): an own or club exercise is published at the D-038 levels (clubs on Vereino, public) up to the club's widest level, with ratings after use, reports and moderation reusing the outline library's machinery. New table `training_library_exercises` in the library tenant.
4. **The Vereino starter base** (phase 4, football; phase 5, swimming and other): about 60 football exercises written in Vereino's own words, each naming the published programme it is based on, never copying it, reviewed by a licensed coach. Stored in the same library table as starter rows, loaded by an idempotent shell command.

Every exercise has the outline's fields (name, minutes, organisation, coaching points, one image) and tags: the parts it fits, the age categories, topics and equipment (fixed lists per discipline in `@vereino/core`), and a number of players (from–to).

Reused: the `training` module and its outline schema, image rules and copy-with-credit; the D-038 library tenant, `trainingLibrary`, rater keys, ranking, reports and the club's widest level; the discipline templates of #1455; the club's age categories from `groups`.

## Problem Statement

- An outline (E24) holds up to 12 exercises per part. A coach who writes one outline a week per group retypes the same rondo, the same warm-up game and the same cool-down every week; the phone editor has no way to reuse a single exercise.
- The D-038 library shares whole outlines only. To reuse one good exercise from another club's outline, the coach copies the whole outline and deletes the rest, or retypes it.
- A new club has nothing in the library. On a demo or the first day of a pilot the "from the library" path is empty.
- Evidence: the owner's conversation of 2026-12-17 (D-069), the coaches of two PZPN-certified academies behind D-038, and the common shape of coaching tools (every drill-based product studied below starts from a searchable exercise list, not from whole sessions).

## Overview and Success Measures

- **Primary outcome:** a month after the first club in production starts using it (D-069 *Revisit*), at least half of the outlines written that month contain at least one loaded exercise.
- **Leading indicators:** exercises saved per active coach; loads per outline; the share of loads per source (own / club / outlines / shared / starter); searches that end with no load.
- **Baseline:** zero (no exercise library exists). Loads are counted from the exercise `origin` stored in the outline parts (DD-EX03), so no tracking table is needed.
- **Market / product reference:** drill-library products for coaches (for example Sportplan, Easy2Coach, the DFB's training-online collection, TeamSnap's practice plans). **Adopted:** a searchable list with filters by age, topic, number of players and equipment; adding a drill to a session plan with one tap; personal favourites and a club collection. **Rejected:** drawing editors and animations (D-069 point 6), video hosting, paid premium drills, a free-form tag cloud (fragments search on a phone), and a live link from a plan to a drill (a later change would rewrite a past session; D-069 point 3).

## Goals

- **REQ-EX01** — A coach saves any exercise of an outline they may read as an own exercise or, with the right, as a club exercise, with tags, in one action from the phone editor and the panel editor.
- **REQ-EX02** — A coach loads an exercise into any of the three parts of an outline they may edit, from the phone and the panel; loading copies the fields and the image into the outline and records the source in the exercise's credit.
- **REQ-EX03** — A coach searches the library by text and filters by part, age category, topic, equipment, number of players and discipline, and sorts by rating, use or newest.
- **REQ-EX04** — Every exercise of an outline listed in the D-038 library is found and loadable on its own; an outline that is withdrawn, hidden or removed takes its exercises out of search at the same moment.
- **REQ-EX05** — A coach publishes an own or club exercise at the D-038 levels, never above the club's widest level; a club lowering its level withdraws its exercises above it.
- **REQ-EX06** — A shared exercise is rated 1–5 only after a use, reported, hidden after reports from three clubs and moderated by the operator, with the outline library's rules.
- **REQ-EX07** — A new club finds a starter base of exercises in its discipline, written in Vereino's own words with the source programme named; each source programme has a recorded licence check.
- **REQ-EX08** — Exercises respect the club's roles, the many-clubs isolation (D-034), the person data export, the club export and deletion, and the departure of their author.
- **REQ-EX09** — The tag lists differ per discipline (D-065, #1455) and the age categories come from the club's categories of the outline's discipline.

## Non-goals

- Drawing exercise diagrams, animations or a pitch editor (D-069 point 6); an exercise shows only an uploaded image.
- Video hosting; a link may appear in the coaching points as plain text, never embedded or previewed.
- Monthly or season training plans.
- The D-064 methodology library and skill sheets (Enterprise); a later link from a skill criterion to exercises belongs to that spec.
- Names of real clubs or people in the starter base or in examples.
- Free tags typed by coaches (Q-EX02 default), translations of exercises, and an exercise page on a club's public site.
- Changing an outline when its source exercise changes: a loaded exercise is a copy.

## Proposed Solution

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| **DD-EX01** Own and club exercises are rows of a new club-tenant table `training_exercises`, with `visibility` `own` (only the author, plus `training.manage` for administration) or `club` (every holder of `training.outlines.write` in the club) | an exercise lives on after the outline it came from is edited or deleted; one row per exercise makes search, tags and publish simple | keep "own exercises" as marked exercises inside outlines | the outline's parts change and get deleted; tags and search on jsonb parts of every outline of the club would be slow and fragile |
| **DD-EX02** Shared exercises and the starter base live in one library-tenant table `training_library_exercises` (`kind` `shared` or `starter`), read and written only by `trainingLibrary` with the configured library scope (DD-O10) | the same isolation model as shared outlines: a snapshot leaves the club only on an explicit publish; no new system-scope read | a separate table or tenant for the starter base | two tables with the same fields and search; the starter base is just rows with no source club |
| **DD-EX03** An exercise inside an outline gains an optional, **server-owned** `origin` in the outline's `parts` json: `{ kind: 'own' \| 'club' \| 'outline' \| 'shared' \| 'starter', ref?, version?, clubName }`. Only `load_exercise` and the library copy set it; the outline update keeps each exercise's stored `origin` and ignores one sent by a client (as `keepKnownImages` does for images, `lib/outline.ts`), also across a reorder (`outline-order.ts`). `ref` is the library id for library sources and is **dropped** at publish for `own`/`club` (club row ids never leave the tenant). The per-exercise credit is the **club name only** ("Vereino" with the source note for starter); an author's name appears only on a library row's own credit, under that author's name consent, and is never copied into `parts` | credit per exercise without a migration (parts is json); a forged origin cannot fake a use (which unlocks rating) or a credit; no person's name spreads into other clubs' outlines without consent; loads are counted for the success measure | a link table outline ↔ exercise | a table for something only the outline needs, and a cross-tenant id in a club table for library sources |
| **DD-EX04** Exercises of published outlines are **not copied** anywhere: the library search expands the parts of listed entries (`jsonb_array_elements`) in the library tenant and returns them beside library exercises. Their ref is `(entryId, part, index, contentHash)`, where `contentHash` is a hash of the exercise's fields computed on read; a load whose hash no longer matches answers 409 `exercise_changed`. The entry's `updated_at` is not used: ratings, uses, reports, name stripping and moderation move it (`recomputeLibraryAggregates`, `data/queries.ts`) | D-069 "without retyping" with zero new write paths; withdrawal, hiding and removal take effect at once because the source row leaves the `listed` set; no consent beyond the outline's publication is needed (Q-EX04); a rating of the outline never breaks a load | an index table filled at publish | a second copy to keep in sync with publish, re-publish, withdraw, hide, moderation and club deletion — every one a chance to leak a withdrawn exercise |
| **DD-EX05** Outline-sourced exercises have **no ratings or reports of their own**: they show and sort by their outline's rating and uses, and "Report" reports the outline | the outline is the published unit its author agreed to share; rating one exercise of it would split the outline's feedback | own ratings per exercise of an outline | needs a stable id per exercise of a jsonb array that changes on every re-publish |
| **DD-EX06** Ratings, uses and reports of shared and starter exercises reuse the three existing library tables with a new column `subject` (`outline` default, `exercise`) and a unique key `(subject, entry_id, rater_key)` (Ask First, Q-EX11). Every existing query that selects by `entry_id` gains a `subject` filter: `mineOf`, `deleteEntries`, `reportingClubs`, `recomputeLibraryAggregates`, `libraryRatingTotals`, `entriesAdaptedFrom` and the rate, report and use writes; `eraseRater` keeps deleting by rater key (both subjects); `eraseClub` also withdraws `training_library_exercises` by `source_organization_id` and recomputes the exercise aggregates | one set of rater keys, erasure and 3-club hiding rule for both subjects; a test per query proves outline and exercise rows never mix | three new tables for exercises | triples the erasure and isolation surface for the same rules |
| **DD-EX07** Tags: `parts` (1–3 of the outline parts), `ageCategories` (values of the discipline's categories), `topics` and `equipment` (fixed lists per discipline in a new `@vereino/core` `exercise-tags.ts`), `playersMin`/`playersMax` (1–200). Every exercise has a `discipline` (`DisciplineId`) | fixed lists keep filters short on a phone and comparable across clubs; per-discipline lists follow #1455 (a new discipline is one entry and its i18n names); age categories use template **values**, which are the same in every club that took the template | free tags or the club's own topic dictionary | free tags fragment search (`podanie`, `podania`, `passing`); a club dictionary makes shared exercises unfilterable across clubs |
| **DD-EX08** An age category the club added itself (not from a template) can tag own and club exercises; publishing drops it from the shared snapshot with a notice | shared filters stay meaningful; the club keeps its own categories | refuse publishing | blocks sharing for a label |
| **DD-EX09** Versions: own and club exercises are edited in place (`updated_at` for optimistic locking, no history). A shared exercise has `version`, raised by each re-publish of its source; the starter row's `version` is raised by the sync when its text changes. A loaded copy keeps the version it took in `origin.version`; nothing is ever pushed into an outline | D-069 point 3; a version number lets the editor say "a newer version exists" later without a history table | keep every version | no reader needs old versions; the outline already holds the copy |
| **DD-EX10** Images: one image per exercise. Saving from an outline and loading into an outline **copy the bytes** into a new attachment owned by the receiving row (`training:exercise` or `training:outline`), checked with `checkOutlineImage`; publishing re-encodes and strips metadata into the library tenant as D-038 does (`stripImageMetadata`). A load into an outline already holding 12 images loads the exercise without its image and says so | each owner can release its own file (lesson `attachment-owner-assignment-and-release`); a deleted outline never breaks a saved exercise | share one attachment between rows | the platform refuses to release a file with a second assignment |
| **DD-EX11** Publishing an exercise reuses the club's widest level `outline_library_max_visibility` (D-069 point 2 "the club setting of the widest level"), its subscriber `library-level` and the author terms (`training_authors`). One terms text covers outlines and exercises; its new `LIBRARY_TERMS_VERSION` (Q-EX08) means **every** author, outline authors included, accepts again at their next publication | one setting the administrator already knows; one terms acceptance | a second setting and a second terms text for exercises | two switches for the same question confuse administrators |
| **DD-EX12** The library search is two tabs in one sheet: **"Mine and club"** (club tenant, `training_exercises`) and **"Library"** (library tenant: shared + starter + outline exercises, one query in `trainingLibrary`). Each tab pages on its own | a single merged list would page across two tenants and two databases scopes; tabs keep both queries simple and the isolation boundary visible | one merged list | merging pages across tenants needs a cross-tenant query or fetching both fully |
| **DD-EX13** The starter base is versioned content in the repository (`packages/app/src/modules/training/data/starter/<discipline>.<lang>.json`, text only, no images), loaded into the library tenant by `yarn mercato training starter-sync` (idempotent by the unique pair `(starter_key, language)`; a row whose key left the file gets `status = removed`, never deleted, so its ratings survive a mistaken sync). Credit "Vereino", licence CC BY-SA 4.0, a `sourceNote` naming the programme | content is reviewed in a PR like code; every instance gets the same base; no operator UI is needed | an operator editor | no operator UI exists (E22 is CLI only); editing in a PR keeps review and history |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Exercise | name (1–200), minutes (1–120), organisation (≤ 2000), coaching points (≤ 2000), optional image, and tags; the same limits as an outline exercise (`OUTLINE_LIMITS`) | `training_exercises` / `training_library_exercises` | 422 with the field |
| Own exercise | `visibility = own`; read and changed by its author; an administrator (`training.manage`) may read, make it a club exercise or delete it | `training_exercises` | another coach → 404 |
| Club exercise | `visibility = club`; read by every holder of `training.outlines.write` in the club; changed by its author, a coordinator of its section (when `section_id` is set) or the administrator; a club exercise without a section is changed by its author and the administrator only | `training_exercises` | 403 `exercise_not_editable` |
| Tags | `parts` ⊆ {warm_up, main, cool_down}, ≥ 1; `ageCategories` ⊆ the discipline's category values (club-added values allowed in the club only, DD-EX08); `topics` and `equipment` ⊆ the discipline's lists; `playersMin ≤ playersMax`, both 1–200 or both empty | `@vereino/core` `exercise-tags.ts` | 422 `exercise_tag_unknown` |
| Discipline of an exercise | saved from an outline: the discipline of the outline's section, else the club's only discipline, else chosen by the coach; never changed after the first publish | `training_exercises.discipline` | — |
| Load | copying an exercise into a part of an outline the coach may edit; the copy gets `origin` (DD-EX03) | outline `parts` | locked outline → 409 `outline_locked`; part full (12) → 409 `part_full`; stale outline version → 409 |
| BR-EX1 | a load never changes the source, and a change of the source never changes an outline | commands | — |
| BR-EX2a | filters on outline exercises: `part` and `discipline` match (both known); `ageCategory` matches when the entry's category label equals the label of that template value in the discipline; `topics`, `equipment` and `players` filters leave outline exercises out (they carry no tags), and the sheet says so | `trainingLibrary.searchExercises` | fewer results, never a wrong match |
| BR-EX2 | an outline exercise is searchable only while its outline entry is `listed` at a visibility the reader may see | `trainingLibrary.searchExercises` | not found |
| BR-EX3 | publishing an exercise needs `training.library.publish`, the author terms of the current version, and a visibility ≤ the club's widest level | publish command | 403 `visibility_above_club_level`; 409 `terms_not_accepted` |
| BR-EX4 | a shared exercise may be rated by a rater key that has a use of it; one rating per rater key, changeable | `training_library_ratings` (`subject = exercise`) | 409 `rating_requires_use` |
| Use of a library exercise | a session closed (`activities.occurrence.completed`) whose outline holds an exercise with `origin.kind` `shared` or `starter` | existing `library-uses` subscriber | — |
| Starter exercise | `kind = starter`, no source club, credit "Vereino", `sourceNote` naming the programme; rated, used and reported like a shared exercise (Q-EX06) | `training_library_exercises` | — |
| BR-EX5 | a starter exercise is written in Vereino's own words; no sentence, table or drawing of a source programme is copied; the programme is named in `sourceNote` | review checklist (phase 4) | the PR is not merged |

## Users, Permissions, and Scope

| Actor | Own / club exercises | Load into outline | Library (outline exercises, shared, starter) | Publish exercise |
|---|---|---|---|---|
| Club administrator | all of the club (`training.manage`): read, edit, delete, make own → club | any outline of the club | browse, load, rate, report (`training.library.use`) | any club exercise, within the club level (`training.library.publish`) |
| Coordinator | own; club exercises of own sections editable | outlines of own sections | as above | exercises they may edit |
| Coach / assistant | own (`training.outlines.write`); read every club exercise; save for the club (Q-EX05) | own outlines and own groups' sessions | as above | own exercises and club exercises they wrote |
| Signed-in user of another club | — | — | `clubs` and `public` shared exercises, starter, exercises of `clubs`/`public` outlines | — |
| Anyone (no session) | — | — | `public` shared exercises on a public page (phase 3) | — |
| Instance operator | — | — | moderation by `yarn mercato training library-moderate --exercise` | — |

No new ACL feature: the existing four `training.*` features cover every action (Q-EX05). Scope: club rows through the session's tenant and organization and `authorizeScoped` on the target outline; library rows only through `trainingLibrary` with the configured library scope (DD-O10); the starter sync is shell only.

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Module | Integration seam | Why |
|---|---|---|---|---|
| Exercise fields and limits | reuse | `training` `lib/outline.ts` | `outlineExerciseSchema`, `OUTLINE_LIMITS` | one definition of an exercise |
| Exercise origin and credit | extend | `training` `lib/outline.ts`, `lib/library.ts` | optional `origin` on the exercise schema; `CreditOrigin` | copy with credit as DD-O07 |
| Images | reuse | `training` `lib/images.ts`, `lib/image-metadata.ts`, platform `attachments` | `attachmentService.createScoped`, `releaseScoped` | D-038 image rules |
| Library tenant, search, ranking, rater keys, reports, moderation | extend | `training` `services/library.ts` | `trainingLibrary` gains exercise methods | DD-O10 isolation already proven |
| Club widest level | reuse | `club_core` settings, `training` `subscribers/library-level.ts` | `outline_library_max_visibility` | DD-EX11 |
| Disciplines, age categories | reuse | `@vereino/core` `disciplines.ts`; `groups` age category dictionary (`groups.directory.ageCategories`) | DI read in the club's scope | #1455 |
| Tag lists | app-own (new) | `@vereino/core` `exercise-tags.ts` | pure catalogue | framework-free, used by API and UI |
| Data export, departure, club export/delete | extend | `training` contributors | `people.dataExport`, `people.departure.training`, `club_core.clubExport/clubDelete.training`, `lib/club-tables.ts` | existing contracts |
| Phone and panel editors | extend | `training` `OutlineEditorPage.tsx`, `OutlineEditForm.tsx` | a new `ExerciseLibrarySheet` component | same module |

## Architecture and Data Flow

```text
phone/panel editor ── "Save to my exercises" ──► POST /api/training/exercises (from outline) ──► training_exercises (club)
                   ── "Add from library" ──► sheet
                        tab Mine & club ──► GET /api/training/exercises ──► training_exercises (club)
                        tab Library     ──► GET /api/training/library/exercises ──► trainingLibrary (library tenant)
                                               ├─ training_library_exercises (shared, starter)
                                               └─ training_library_entries.parts (listed outlines, expanded)
                   ── load ──► POST /api/training/outlines/[id]/exercises (command training.outlines.load_exercise)
                                 copy fields + image bytes into the outline, origin{kind, ref, version, credit}
club exercise ── publish ──► POST /api/training/exercises/[id]/publish ──► trainingLibrary.publishExercise (snapshot)
activities.occurrence.completed ──► training library-uses subscriber ──► uses (subject outline | exercise)
club_core.settings.updated (level lowered) ──► library-level subscriber ──► withdraw entries and exercises above
yarn mercato training starter-sync ──► trainingLibrary.syncStarter (library tenant, shell only)
```

- **Module boundaries:** everything stays in `training`; no new module. `groups` and `club_core` are read through existing DI services in the club's scope.
- **Extension points:** none in other modules; the editors are `training`'s own pages.
- **Alternatives considered:** an index table for outline exercises (DD-EX04), a separate starter tenant (DD-EX02), new rating tables (DD-EX06).
- **Compatibility:** the outline `parts` json gains an optional field; old outlines read unchanged (`readParts` keeps defaults). The library entry snapshot keeps its shape plus the optional `origin` credit per exercise. Existing routes keep their contracts; new routes only. `AGENTS.md`'s `training` library exception is widened (Q-EX13).

## User Journeys

### Journey J-EX01 — Save an exercise from an outline

1. A coach edits an outline on `/club/training/outlines/[id]` and opens the menu of an exercise in the main part.
2. "Save to my exercises" opens a short sheet: the fields prefilled, tags prefilled (part = this part, age category = the outline's, discipline = the section's), number of players empty, a switch "for the club" (shown with the right).
3. Save → toast "Saved to your exercises"; the image is copied.
4. Failure: a tag outside the list → field error; offline → the sheet keeps its content and offers retry.

### Journey J-EX02 — Load an exercise into a part

1. In the warm-up part the coach taps "Add from library"; the sheet opens on "Mine and club", filtered by part = warm-up and the outline's age category.
2. They type "rondo", tap a card to preview it, then "Add to warm-up".
3. The exercise appears at the end of the part with "from: <credit>"; the outline's total minutes update; the save sends `updatedAt`.
4. Failure: the outline changed meanwhile → 409, "changed by someone else — reload"; the part has 12 exercises → the button is disabled with the reason; an outline exercise whose outline was re-published → 409 `exercise_changed`, the sheet reloads the result.

### Journey J-EX03 — Find an exercise in other clubs' outlines and in the starter base

1. The coach switches to "Library", filters topic = passing, players 8–12, sorts by rating.
2. The results mix shared exercises, starter exercises (badge "Vereino starter") and exercises of outlines (badge "from an outline: <topic>"); each shows its rating and uses.
3. Loading works as in J-EX02; the credit names the club and author (with consent) or "Vereino" with the source programme.

### Journey J-EX04 — Share an exercise

1. On `/club/training/exercises/[id]` the author taps "Share", picks "Clubs on Vereino" (only levels up to the club's setting are offered), accepts the terms if this is their first publication under the current terms version.
2. The snapshot is published; a later edit shows "Shared version is older — publish again".
3. Failure: the administrator lowered the level → the exercise is withdrawn by the job and the author sees "No longer shared: the club's level changed".

### Journey J-EX05 — Rate and report

After a session closes with a loaded shared exercise, the coach may rate it 1–5 from the exercise's library page. Any reader may report it; reports from three clubs hide it until the operator decides.

## UI and Interaction Contracts

Closest references: the phone editor `components/club/OutlineEditorPage.tsx` (M-O5), the library list `components/club/LibraryPage.tsx` (M-O8), the entry view `components/club/LibraryEntryPage.tsx`, the publish panel `components/club/PublishPanel.tsx`, the panel `backend/training/outlines` pages (`OutlinesTable.tsx` on `DataTable`, `OutlineEditForm.tsx`), and `.ai/guides/backend-ui.md`. Member pages are Tailwind on Open Mercato tokens at 375 px (D-029); the panel uses `DataTable` and `CrudForm`. Every surface: loading, empty, error, conflict (409 with version), permission denied, keyboard, a11y, `en` and `pl`, light and dark; status shown by `StatusBadge` status variants, never `brand`. Section-specific words follow the section vocabulary (D-065) through `vocabularyT`.

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| `ExerciseLibrarySheet` in `/club/training/outlines/[id]` and `/backend/training/outlines/[id]` | search, filter, preview, "Add to <part>" | `GET /api/training/exercises`, `GET /api/training/library/exercises`, `POST /api/training/outlines/[id]/exercises` | `LibraryPage.tsx` filters; platform `Dialog`/sheet | bottom sheet on phone, `Dialog` in the panel; filter chips; cards | loading, empty (per tab, with "Save exercises from your outlines" / "No match — clear filters"), error, 409, part full | REQ-EX02, EX03, EX04 |
| Exercise menu "Save to my exercises" in both editors | save with tags | `POST /api/training/exercises` | `PublishPanel.tsx` | sheet / `Dialog` with required marks (`RequiredMark`, `ErrorSummary`) | saving, error, 422 per field | REQ-EX01 |
| `/club/training/exercises` | list mine and club, filters, open | `GET /api/training/exercises` | `OutlinesListPage.tsx` | member list | loading, empty, error | REQ-EX01 |
| `/club/training/exercises/[id]` | view, edit, delete, make club, share, withdraw | `PUT/DELETE /api/training/exercises/[id]`, `POST/DELETE …/publish` | `OutlineEditorPage.tsx`, `PublishPanel.tsx` | member form | conflict, 403 not editable, locked level | REQ-EX01, EX05 |
| `/club/training/library/exercises/[ref]` | view a library exercise, load into an outline (outline picker), rate, report | `GET /api/training/library/exercises/[ref]`, rating, report | `LibraryEntryPage.tsx`, `ReportForm.tsx` | member page | hidden → 404, rating disabled before a use | REQ-EX03, EX06 |
| `/backend/training/exercises` | administrator list of club exercises (own of departed coaches included), make club, delete | `GET/PUT/DELETE /api/training/exercises` | `OutlinesTable.tsx` | `DataTable`, `CrudForm` | standard | REQ-EX08 |
| `/library/e/[exerciseId]` (public, phase 3) | read a `public` shared exercise (starter exercises only once Q-EX07 makes them public), report | `GET /api/training/public/library/exercises/[id]` | `PublicLibraryEntry.tsx` (P-O1) | public page, `noindex` until Q-O03's lawyer item | 404 for non-public | REQ-EX05 |

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Coach | Training → Outlines, **Exercises** (new), Library | none | Today → session → outline → part → "Add from library" → card → "Add" (≤ 3 taps after the outline) |
| Administrator | panel Training → Outlines, **Exercises** | none | panel → Training → Exercises → row action |

| Surface / widget | Empty state guidance and action | Responsive behavior | Keyboard / focus behavior |
|---|---|---|---|
| Library sheet | "Mine and club": "Save an exercise from an outline to find it here"; "Library": "No exercise matches — clear filters" with a button | full-height sheet at 375 px; filters in a horizontal chip row with a "Filters" panel | focus moves to the search field on open; `Esc` closes; result count announced in a live region; "Add" returns focus to the new exercise |
| Exercises list | "No exercises yet — open an outline and use Save to my exercises" | single column | standard list navigation |

### `ExerciseLibrarySheet` (phone)

```text
┌───────────────────────────────────────┐
│ Add to warm-up                     [×] │
│ [ Mine and club | Library ]            │
│ 🔍 rondo                               │
│ [Warm-up ✓] [Orlik ✓] [Passing] [More] │
│ Sort: rating ▾                         │
├───────────────────────────────────────┤
│ Rondo 4v1           10 min  ★4.6 · 38 │
│ Cones · 5–10 players · Vereino starter │
│                              [Add]     │
│ Passing square      12 min  ★4.2 · 11 │
│ from an outline · Club A · J. K.       │
│                              [Add]     │
├───────────────────────────────────────┤
│ Load more                              │
└───────────────────────────────────────┘
```

- **Behavior:** search after 300 ms idle or Enter; page size 20 with "Load more"; the part filter defaults to the part the sheet was opened from and can be cleared; tapping a card opens a preview with all fields and the image; "Add" is disabled with the reason on a full part or locked outline.
- **Localization:** `training.exercises.*` keys in `en.json` and `pl.json`; tag labels from `training.exerciseTags.<discipline>.<list>.<value>`.
- **Design system:** tokens only; star rating reuses the library's rating display.

## Data Models

All new club-tenant and library-tenant tables join `training/lib/club-tables.ts` (AGENTS.md). Every migration below is **Ask First** (Q-EX10).

### `training_exercises` (new, club tenant)

| Field | Type / nullability | Scope / index | Sensitive | Lifecycle and validation |
|---|---|---|---|---|
| `id`, `tenant_id`, `organization_id` | uuid | `(tenant_id, organization_id)` | no | trusted scope |
| `author_person_id` | uuid | `(organization_id, author_person_id)` | scalar id | set at create |
| `visibility` | text `own`/`club` | `(organization_id, visibility)` | no | own → club by the author or administrator |
| `section_id` | uuid null | | no | the outline's section when saved from one |
| `discipline` | text | `(organization_id, discipline)` | no | `DisciplineId` |
| `language` | text `pl`/`en` | | no | the outline's |
| `name`, `minutes`, `organisation`, `coaching_points` | as `OUTLINE_LIMITS` | trigram-free `ILIKE` over name (club sizes are small) | no — coaching content | |
| `image` | json null `{ attachmentId }` | | no | owner `training:exercise` |
| `parts`, `age_categories`, `topics`, `equipment` | text[] | GIN on `topics` not needed in phase 1 | no | DD-EX07 |
| `players_min`, `players_max` | int null | | no | 1–200 |
| `origin` | json null | | no | the source it was saved from (own outline, library ref), credit kept |
| `published_exercise_id`, `published_visibility`, `published_version` | uuid/text/int null | | no | set by publish |
| `created_at`, `updated_at`, `deleted_at` | timestamps | | | soft delete; `updated_at` optimistic lock |

### `training_library_exercises` (new, library tenant)

`id`, library scope, `kind` (`shared`, `starter`), `source_organization_id` (null for starter), `source_exercise_id` (null for starter), `starter_key` (unique with `language` when set), `visibility` (`clubs`, `public`; starter `clubs`, Q-EX07), `status` (`listed`, `hidden_reported`, `removed`), `discipline`, `language`, the exercise fields, `image` (library attachment, null for starter), tags as above (club-added age categories dropped, DD-EX08), `credit` json (`{ clubName, authorName?, adaptedFrom?, sourceNote? }`; `authorName` only with the author's name consent), `licence`, `version`, `rating_sum`, `rating_count`, `user_count`, `report_count`, `published_at`, `updated_at`. Indexes: `(status, visibility, discipline)`, GIN on `topics` and `age_categories`, `(source_organization_id)`, unique `(starter_key, language)`.

### `training_library_entries` (changed)

`discipline` text not null default `football`; publish fills it from the outline's section from phase 2 on. Existing rows are corrected by a shell-only `yarn mercato training library-disciplines` that walks the clubs through the club list service (`clubCoreClubList`) and, in each club's own scope, reads the discipline of its published outlines' sections and sets it on their entries through `trainingLibrary` (a swimming design partner may already have published). Lets the library filter outline exercises by discipline.

### `training_library_ratings`, `_uses`, `_reports` (changed)

`subject` text not null default `outline` (`outline`, `exercise`); the unique keys `(entry_id, rater_key)` become `(subject, entry_id, rater_key)`. Existing rows keep `outline`.

### Outline `parts` json (changed, no migration)

`outlineExerciseSchema` and the library's `libraryExerciseSchema` (both `.strict()`) gain `origin` optional `{ kind, ref?: string, version?: int, clubName: string }` with a field-level `.catch(undefined)`, so an unknown or malformed origin never turns a whole outline's parts empty; `librarySnapshot` keeps `kind` and `clubName` and drops `ref` for `own`/`club`; `clubPartsOf` keeps the origin on a library copy. `training_outlines.age_category` stays a label; the sheet maps it to the category value through the club's dictionary.

## API, Command, and Error Contracts

| Method / command | Path / ID | Auth and feature gate | Input | Success / event | Errors | Requirement IDs |
|---|---|---|---|---|---|---|
| `GET` | `/api/training/exercises` | `training.outlines.write` | `q`, `scope=mine\|club\|all`, tag filters, `sort=newest\|name`, paging | `{ items, total, page, pageSize, totalPages }` | 400 | EX01, EX03 |
| `POST` → `training.exercises.create` | `/api/training/exercises` | `training.outlines.write`; `visibility=club` needs Q-EX05 rule | fields + tags, or `{ fromOutline: { outlineId, part, index } }` | 201, `training.exercise.created` | 404 outline not readable, 422 | EX01 |
| `PUT` / `DELETE` → `training.exercises.update/delete` | `/api/training/exercises/[id]` | author / section coordinator / `training.manage` | fields + `updatedAt` | 200 | 403 `exercise_not_editable`, 409 version | EX01 |
| `POST/DELETE` | `/api/training/exercises/[id]/image` | as update | file | 201 | 413/415 | EX01 |
| `POST` → `training.outlines.load_exercise` | `/api/training/outlines/[id]/exercises` | edit right on the outline (as today's update) | `{ part, source: { kind, ref }, outlineUpdatedAt }` | 201 with the outline | 409 `outline_locked`, `part_full`, `exercise_changed`, version; 404 source not visible; undo removes the exercise and releases its copied image | EX02, EX04 |
| `GET` | `/api/training/library/exercises` | `training.library.use` | `q`, `source=shared\|starter\|outline\|all`, tag filters, `discipline`, `sort=ranking\|used\|newest`, paging | list shape | 404 `library_not_configured` | EX03, EX04, EX07 |
| `GET` | `/api/training/library/exercises/[ref]` (+ `/image`) | `training.library.use` | — | the exercise | 404 hidden / not visible | EX03 |
| `POST/DELETE` → `training.library.publish_exercise` | `/api/training/exercises/[id]/publish` | `training.library.publish` | `{ visibility }` | 200, `training.exercise.published` | 403 `visibility_above_club_level`, 409 `terms_not_accepted` | EX05 |
| `PUT` → `training.library.rate` | `/api/training/library/exercises/[id]/rating` | `training.library.use` | `{ stars }` | 200 | 409 `rating_requires_use` | EX06 |
| `POST` | `/api/training/library/exercises/[id]/report` | `training.library.use` | `{ reason, note? }` | 201 | 409 already reported | EX06 |
| `GET` / `POST` | `/api/training/public/library/exercises/[id]` (+ `/report`) | public, rate-limited | — | — | 404 | EX05 |
| CLI | `yarn mercato training starter-sync [--discipline] [--dry-run]` | shell only | — | counts added / changed / removed | refuses without library configuration | EX07 |
| CLI | `yarn mercato training library-moderate --exercise <id> list\|restore\|remove` | shell only | — | — | — | EX06 |

Custom guarded routes (the list and image routes follow the outline routes' pattern); each declares per-method `metadata` and `openApi`, gets probes in `.ai/qa/tests/_fixtures/isolation/inventory/training.json` (a club B id answers 404), and new error codes go to `training/lib/error-codes.ts`. The commands store no personal data in `__redoInput` (exercise text is coaching content; the author id is a scalar), and `load_exercise` is undoable through the outline's existing snapshot undo.

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit |
|---|---|---|---|---|
| `training.exercise.created/updated/deleted` (ids only) | `training` | none in this spec (tests) | — | command audit |
| `training.exercise.published/withdrawn` | `training` | none | — | audit |
| `activities.occurrence.completed` | `activities` | `training/subscribers/library-uses.ts` (extended) | records a use per `origin.kind` `shared` or `starter` exercise of the session's outline, `subject = exercise` | idempotent by the unique key |
| `club_core.settings.updated` (level lowered) | `club_core` | `training/subscribers/library-level.ts` (extended) | withdraws the club's shared exercises above the level | idempotent |
| name consent withdrawn / anonymisation | `people` | `library-author.ts`, `people.departure.training` (extended) | strips the author name from the credit of the person's shared exercises (per-exercise credits in `parts` carry club names only, DD-EX03, so nothing else names them); erases rater rows of both subjects | in the erasure's transaction |
| club deletion | `club_core` | `club_core.clubDelete.training` (extended) | deletes `training_exercises`, withdraws the club's shared exercises, erases its rater rows | many-clubs BR-M4 |
| shell | operator | `starter-sync` | upserts starter rows by `starter_key` | idempotent; dry run prints the diff |

No new club job key, so `SWEEP_SCHEDULES`/`CLUB_JOBS` stay unchanged. No notification.

## Security, Privacy, and Compliance

- **Authorization:** existing `training.*` features plus record rules (author / section coordinator / administrator); never a role name.
- **Tenant isolation:** club exercises only in the club tenant; library rows only through `trainingLibrary` with configured scope; a club's own and club exercises never leave the tenant without an explicit publish; publish builds an allow-listed snapshot (no person, section or club-row ids; `origin.ref` of club rows dropped). The outline-exercise search reads only `listed` entries at visibilities the reader may see. Isolation probes cover every new route; `ISSUE-628-cross-club-isolation` proves a club B exercise id answers 404.
- **Personal data:** the author id (scalar) and, with the name consent, the author's "First L." in credits. Exercise text is coaching content and not encrypted (as outlines). Coaches are told in the save sheet not to write children's names; a report reason covers it.
- **Data export (#527):** the `training` contributor adds the exercises the person authored (fields and tags; the image as attachment id only) and leaves out other clubs' authors in credits (art. 15(4)), as for outlines.
- **Retention when an author leaves (Q-EX09):** a departure ends nothing: own exercises stay with the club, visible to the administrator on `/backend/training/exercises`, who may make them club exercises or delete them; anonymisation strips the author's name from shared exercises and credits and erases their rater rows; the exercises themselves stay (coaching content under the licence). A club leaving Vereino withdraws its shared exercises (Q-O08 rule).
- **Compliance pack:** `docs/compliance/ropa.md` A16 gains "shared exercises" (same purposes and recipients); `retention.md` R21 covers exercise rows.
- **Abuse:** reports, automatic hiding at 3 clubs, operator CLI; rate limits on the public routes; images checked by bytes and stripped of metadata at publish.

### ⚠ Legal questions for the batched lawyer list

These do not block building or staging; they block the **production release** of phase 3 (sharing) and phase 4 (starter base), like Q-O03.

| ID | Question | Working default |
|---|---|---|
| ⚠ L-EX1 | Licence of shared exercises: the same CC BY-SA 4.0 as shared outlines (D-038, Q-O03), and is one exercise of a shared outline, loaded on its own, a fine-grained reuse the licence allows with the credit we show? | CC BY-SA 4.0 for shared and starter exercises; credit shown on every copy; decided with the D-038 item |
| ⚠ L-EX2 | Terms of publishing: one terms text covering outlines and exercises (a new `LIBRARY_TERMS_VERSION`), and must authors who accepted the outline terms accept again before sharing an exercise? | one text, new version; acceptance asked again at the first exercise publication |
| ⚠ L-EX3 | Starter base based on published programmes: is a new text in Vereino's own words that names the programme (for example the PZPN *Program Szkolenia U6–U13*) free of the programme's copyright and of trademark issues in the naming? | ideas only, never text, tables or drawings; the programme named as "based on the ideas of", without logos; each programme's licence recorded in phase 4's licence check |
| ⚠ L-EX4 | Images in shared exercises uploaded by coaches (third-party diagrams, photos of children) | the publish sheet asks the author to confirm they hold the rights and that no child is recognisable; reports reason "copyright" |

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-EX01 | unit | — | `exercise-tags.ts`, `origin` schema, snapshot drops `ref`, tag validation, club-category drop | 100 % lines, branches, functions | EX01, EX05, EX09 |
| TEST-EX02 | integration (375 px, en/pl) | club, coach, outline with an image | save an exercise as own and as club from the editor; edit; delete | rows, tags, copied image; another coach sees the club one, not the own one; 409 on stale save | EX01 |
| TEST-EX03 | integration | outline with 11 and 12 exercises in a part; locked outline | load own, club exercise | copy with `origin` and credit; image copied; part full 409; locked 409; source edit does not change the outline; an update with a forged `origin` keeps the stored one; undo releases the copied image | EX02 |
| TEST-EX04 | integration (panel) | administrator | load in `/backend/training/outlines/[id]` | same result | EX02 |
| TEST-EX05 | integration | two clubs, library configured, published outline | club B searches, loads an outline exercise; another club rates the outline; club A edits and re-publishes, then B loads the old ref; club A withdraws | the rating does not break the ref; 409 `exercise_changed` after the edit; gone after withdrawal; topic filter leaves outline exercises out, part and age filters keep them | EX03, EX04 |
| TEST-EX06 | integration | club level `club` / `clubs` | publish exercise; lower the level | 403 above level; withdrawn after lowering; snapshot carries no club ids | EX05 |
| TEST-EX07 | integration | two clubs | B loads a shared exercise, closes the session, rates; three clubs report | rating before use 409; ranking; hidden after 3; CLI restores | EX06 |
| TEST-EX08 | integration | library configured | `starter-sync` twice, then with one entry changed and one removed | idempotent; version raised; removed row gone; a new club sees the starter set | EX07 |
| TEST-EX09 | integration / security | `ISSUE-628-cross-club-isolation` with the new inventory | run | every new route 404 for club B ids; library payloads carry no rater key or club ids | EX08 |
| TEST-EX10 | integration | coach with own and shared exercises; another club's outline loaded with a credit | data export; withdraw name consent; anonymise; delete club | exercises in the export; no author name in any outline's `parts`; name stripped from the shared exercise; club rows gone, shared exercises withdrawn, rater rows of both subjects gone | EX08 |
| TEST-EX12 | integration (no session) | a `public` and a `clubs` shared exercise | open `/library/e/[id]` for both; guest report | public 200, `clubs` 404; report rate-limited; routes in the isolation inventory | EX05 |
| TEST-EX11 | integration | swimming section | open the sheet in a swimming outline | swimming tag lists and age categories; football tags absent | EX09 |

## Implementation Phases

Stories are proposed as E52-S02…E52-S06 (filed after the spec is accepted).

### Phase 1 — Own and club exercises and loading them (E52-S02)

- **Depends on:** none (the training module is in production code); Q-EX01, Q-EX02, Q-EX03, Q-EX05, Q-EX09 answered; Ask First Q-EX10 (`training_exercises`), Q-EX12 (contracts).
- **Outcome:** a coach saves exercises and loads them into any part, phone and panel.
- **Why this order:** the most typing saved (D-069 *Why*) with no cross-club surface; works without the library tenant.
- **Deliverables:** `@vereino/core` `exercise-tags.ts` (football, swimming, other lists) + tests; `origin` on the exercise schema; migration and entity `training_exercises` (+ `club-tables.ts`); exercise routes, commands, image routes, `load_exercise`; `ExerciseLibrarySheet` (tab "Mine and club") in both editors; `/club/training/exercises` pages; `/backend/training/exercises`; data export, departure and club export/delete contributors; isolation inventory; i18n.
- **Independent slices / estimated commits:** core tags (1); data + commands + routes (2); editors and sheet (2); member and panel lists (1); contributors and inventory (1).
- **Requirements closed:** REQ-EX01, REQ-EX02, REQ-EX08 (club side), REQ-EX09. **Tests:** TEST-EX01, EX02, EX03, EX04, EX09, EX10 (club part), EX11.
- **Validation:** `yarn generate`, `yarn verify`, `yarn test:integration:vereino --filter <id>` per test.
- **Exit gate:** a coach on a 375 px phone saves an exercise and loads it into another outline in ≤ 3 taps; light, dark, en, pl.

### Phase 2 — Exercises of published outlines (E52-S03)

- **Depends on:** phase 1; Ask First Q-EX10 (`training_library_entries.discipline`), Q-EX13 (AGENTS.md wording).
- **Outcome:** the "Library" tab finds every exercise of listed outlines.
- **Scope note:** the "Library" tab serves only exercises of outlines (`source=outline`) in this phase; `shared` and `starter` arrive with their table in phases 3 and 4.
- **Deliverables:** `trainingLibrary.searchExercises` over expanded entry parts; `library-disciplines` shell command; the library exercise read route; load from `outline` source with stale check; discipline on entries filled at publish; the tab in the sheet.
- **Requirements closed:** REQ-EX03, REQ-EX04. **Tests:** TEST-EX05, EX09 (library part).
- **Exit gate:** a withdrawn outline's exercises are gone from search on the next request.

### Phase 3 — Sharing exercises with ratings and moderation (E52-S04)

- **Depends on:** phase 2; Ask First Q-EX10 (`training_library_exercises`), Q-EX11 (`subject` column); Q-EX06, Q-EX07, Q-EX08 answered; ⚠ L-EX1, L-EX2, L-EX4 before the production release.
- **Deliverables:** publish/withdraw, snapshot, image re-encode; uses, ratings, reports with `subject`; level subscriber, author subscriber, departure and club deletion extended; moderation CLI `--exercise`; public page `/library/e/[id]`; compliance pack A16/R21 text.
- **Requirements closed:** REQ-EX05, REQ-EX06, REQ-EX08 (library side). **Tests:** TEST-EX06, EX07, EX10, EX12.
- **Exit gate:** two clubs share, load, rate and report end to end; isolation green.

### Phase 4 — The football starter base (E52-S05)

- **Depends on:** phase 3 (table and search); the licence check of each source programme committed; ⚠ L-EX3 before the production release.
- **Deliverables:** `starter-sync` command; `data/starter/football.pl.json` (and `.en.json`) with **about 60 exercises** (Q-EX14): warm-up 15, main 35, cool-down 10, for the age categories Skrzat to Młodzik (U6–U13) first, topics ball mastery, dribbling and 1v1, passing and receiving, shooting, small-sided games, coordination and fun games; a licence check record `.ai/specs/research/2026-12-xx-starter-base-sources.md` (programme, publisher, licence, what is used — ideas only — and the verdict); review notes.
- **Who writes and reviews (Q-EX15, answered by the owner 2026-12-17 on #1690):** drafted by the Vereino team (AI-assisted drafting allowed, never pasting source text), reviewed for coaching sense by a licensed coach (UEFA C or higher) of a design-partner club, and checked against BR-EX5 by a second reviewer.
- **Requirements closed:** REQ-EX07 (football). **Tests:** TEST-EX08 plus a unit test of the content file (schema, tags in lists, no duplicate keys, a `sourceNote` on every row).
- **Exit gate:** a new football club sees ≥ 60 starter exercises on day one.

### Phase 5 — Starter sets for swimming and other disciplines (E52-S06)

- **Depends on:** phase 4; D-065 phases done for wording.
- **Deliverables:** `swimming.pl.json` (about 30: water familiarisation, breathing, kicking, strokes by level), `other.pl.json` (about 20 general warm-up, coordination and cool-down games); the same licence check and review (Q-EX15), except that the swimming set is reviewed by the swimming design partner's instructor.
- **Requirements closed:** REQ-EX07 (all disciplines). **Tests:** TEST-EX08 rerun with the new files; TEST-EX11.

### Ask First items (need the owner's yes before the phase starts)

| Item | Phase | Kind | Approval |
|---|---|---|---|
| `training_exercises` (new club-tenant table) | 1 | migration | approved — Q-EX10 (#1690, 2026-12-17) |
| New routes, commands, events, CLI `starter-sync`, the `origin` field in outline parts and in the library snapshot | 1–4 | contracts (additive) | approved — Q-EX12 (#1690, 2026-12-17) |
| `training_library_entries.discipline` | 2 | migration | approved — Q-EX10 (#1690, 2026-12-17) |
| Widening the `training` library exception in `AGENTS.md` (exercise publish, load, search and the shell starter sync) | 2 | architecture; scope rule | approved — Q-EX13 (#1690, 2026-12-17) |
| `training_library_exercises` (new library-tenant table) | 3 | migration | approved — Q-EX10 (#1690, 2026-12-17) |
| `subject` on `training_library_ratings`, `_uses`, `_reports` and their unique keys | 3 | migration on existing tables | approved — Q-EX11 (#1690, 2026-12-17) |
| New dependencies | — | none proposed | — |

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-EX01 | J-EX01, editors, `/club/training/exercises` | `training_exercises`, `POST /api/training/exercises` | 1 | TEST-EX01, EX02 | AC-EX01 |
| REQ-EX02 | J-EX02, sheet | `training.outlines.load_exercise` | 1 | TEST-EX03, EX04 | AC-EX02 |
| REQ-EX03 | J-EX03, sheet | `GET /api/training/exercises`, `GET /api/training/library/exercises` | 1, 2 | TEST-EX05 | AC-EX03 |
| REQ-EX04 | J-EX03 | `trainingLibrary.searchExercises` | 2 | TEST-EX05 | AC-EX04 |
| REQ-EX05 | J-EX04, `/library/e/[id]` | `training_library_exercises`, publish route | 3 | TEST-EX06, EX12 | AC-EX05 |
| REQ-EX06 | J-EX05 | `subject` on rating/use/report tables | 3 | TEST-EX07 | AC-EX06 |
| REQ-EX07 | J-EX03 | `starter-sync`, starter files | 4, 5 | TEST-EX08 | AC-EX07 |
| REQ-EX08 | — | contributors, inventory | 1, 3 | TEST-EX09, EX10 | AC-EX08 |
| REQ-EX09 | sheet filters | `exercise-tags.ts`, disciplines | 1 | TEST-EX01, EX11 | AC-EX09 |

## Rollout, Migration, and Rollback

- Migrations are additive (one new club table, one new library table, one defaulted column on entries, one defaulted column and a replaced unique index on three library tables); generated with `yarn db:generate`, reviewed, applied only after the owner's yes; never applied to validate.
- No feature flag: the sheet's "Library" tab hides itself while the library is not configured (404 `library_not_configured`), as the library page does today.
- Rollback: phase 1 can be reverted by hiding the menu items. `readParts` and `readLibraryParts` are strict: a build without `origin` in both schemas would read such outlines and entries as three empty parts, so a revert keeps the `origin` field in both schemas (a unit test pins it). Library rows can be withdrawn by the moderation CLI; starter rows are set to `removed` by syncing without them (ratings are kept).

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| `readParts` and `readLibraryParts` are strict: an older build reading parts with `origin` treats the outline or entry as empty | outlines appear empty after a rollback | keep `origin` in both schemas forever; field-level `.catch` so unknown origin kinds are tolerated; unit tests | none if the rule holds |
| Forged `origin` in an outline update | fake uses unlock ratings; fake credits | server-owned origin (DD-EX03); TEST-EX03 sends a forged origin and sees it dropped | none |
| A tag filter hides exercises of outlines | fewer results with topic, equipment or players filters | the sheet says "Filters by topic, equipment and players show exercises with tags only" | accepted |
| Expanding jsonb parts of every listed entry per search gets slow | slow sheet | page and filter in SQL on `status`, `visibility`, `discipline`, `age_category` first; measure at 5,000 entries in phase 2; an index table is the fallback (DD-EX04 alternative) | accepted until measured |
| Stale outline-exercise refs after re-publish | a load fails | 409 `exercise_changed` with automatic reload | minor friction |
| A coach writes a child's name in an exercise and shares it | personal data public | hint in the sheet, report reason, operator removal | accepted, as for outlines |
| Starter text too close to a source programme | copyright claim | BR-EX5 review, licence check record, ⚠ L-EX3 | low |
| Image limit of 12 per outline | an image is dropped on load | clear message; the exercise still loads | minor |
| Two copies of the same exercise multiply in a club | clutter | "Save" warns when an own exercise with the same name exists | accepted |

## Acceptance Criteria

- [x] **AC-EX01** — A coach saves an exercise from an outline as own or club with tags; another coach of the club sees club exercises only; tested at 375 px in en and pl. *Evidence:* phase 1 PR #1709; `TEST-EX02-save-and-load-exercises-on-the-phone.spec.ts` (375 px, en and pl, light and dark); `TEST-EX03` (another coach sees the club exercise, not the own one).
- [x] **AC-EX02** — A loaded exercise is a copy with its credit and image; editing the source changes no outline; locked outlines and full parts refuse with their codes. *Evidence:* PR #1709; `TEST-EX03-load-exercise-into-outline.spec.ts` (copy with `origin` and image, source edit leaves the outline, a stale version and a full part answer 409 (`part_full`), forged `origin` dropped); `TEST-EX04-load-exercise-in-the-panel.spec.ts` (the same in the panel); the locked outline is refused with 409 `outline_locked` by the shared `assertNotLocked` check in `training.outlines.load_exercise` (`training/commands/exercises.ts`), which no exercise test drives on its own.
- [x] **AC-EX03** — Search by text and every tag filter, sort by rating, use and newest, on the phone and in the panel. *Evidence:* PRs #1709, #1725, #1735; text and tag filters of club exercises in `TEST-EX03` (`topic`, `players`, `q`) and of the library in `TEST-EX05` (part, age category, discipline; topic, equipment and players leave outline exercises out, BR-EX2a); the ranking in `TEST-EX07`; the `used` and `newest` orders in the unit test `packages/app/src/modules/training/lib/__tests__/library.test.ts` (`compareEntries`); one `ExerciseLibrarySheet` serves the phone and the panel editor (`TEST-EX02`, `TEST-EX04`).
- [x] **AC-EX04** — An exercise of a listed outline is found and loaded; after withdrawal, hiding or removal it is not. *Evidence:* phase 2 PR #1725 (#1723); `TEST-EX05-exercises-of-published-outlines.spec.ts` (found, loaded, 409 `exercise_changed` after a re-publish, gone after withdrawal); the search reads only `status = 'listed'` entries (`training/data/queries.ts`, `services/library.ts`), so a hidden or removed entry is left out the same way.
- [x] **AC-EX05** — Publishing respects the club's widest level and lowering it withdraws exercises above it; the snapshot carries no club ids. *Evidence:* phase 3 PR #1735; `TEST-EX06-share-exercise-club-level.spec.ts` (403 above the level, withdrawn after lowering, no club id in the snapshot); `TEST-EX12-public-shared-exercise.spec.ts` (`public` 200, `clubs` 404 without a session).
- [x] **AC-EX06** — Ratings need a use; reports from three clubs hide; the operator restores or removes by CLI. *Evidence:* PR #1735; `TEST-EX07-shared-exercise-use-rate-report.spec.ts` (409 before a use, hidden after three clubs, `training library-moderate restore|remove --exercise`).
- [x] **AC-EX07** — A new football club sees at least 60 starter exercises, each with a source note, and the licence check record exists for every named programme. *Evidence:* phase 4 PR #1746 (#1736) and phase 5 PR #1748 (#1738); `TEST-EX08-starter-sync.spec.ts` (≥ 60 football, 30 swimming, 20 other, idempotent sync, each row with a source note); `packages/app/src/modules/training/data/__tests__/starter-files.test.ts`; the licence check record `.ai/specs/research/2026-12-18-starter-base-sources.md`. The human content reviews of Q-EX15 are not part of this criterion; they keep the spec open (*Close-out* below).
- [x] **AC-EX08** — Every new route passes the cross-club isolation test; export, departure and club deletion handle exercises. *Evidence:* the probes in `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/training.json` (enforced by `route-isolation:check` in `yarn verify`, run by `ISSUE-628-cross-club-isolation`); `TEST-EX03` (data export, club part) and `TEST-EX10-shared-exercise-erasure.spec.ts` (export, name consent, departure and anonymisation, `club_core delete-club`).
- [x] **AC-EX09** — A swimming outline shows swimming tags and categories only. *Evidence:* PRs #1709 and #1748; `TEST-EX11-swimming-exercise-tags.spec.ts`; the unit test `packages/core/src/__tests__/exercise-tags.test.mjs` (TEST-EX01).
- [x] Every listed surface matches its recorded reference, with complete loading, empty, error, conflict, keyboard, a11y, responsive, light and dark states. *Evidence:* axe scans at 375 px in en and pl, light and dark, in `TEST-EX02` (list and sheet), `TEST-EX05` ("Library" tab), `TEST-EX06` (share panel) and `TEST-EX12` (public page); the panel in `TEST-EX04`; the exercise wording fix #1743 (PR #1747) after the owner's QA.
- [x] Every affected API and UI path has self-contained integration coverage and `yarn verify` passes. *Evidence:* TEST-EX02…EX12 above, each self-contained; PRs #1709, #1725, #1735, #1746, #1747 and #1748 merged after the required checks (`yarn verify`) passed.

### Close-out (2026-12-20, #1767)

Every phase is merged and every criterion above is met. The spec stays `In progress` (Q-EX16) until these items outside the code are recorded:

- **Q-EX15 content reviews:** the coaching review of the 60 football exercises by a licensed coach (UEFA C or higher) of a design-partner club; the review of the 30 swimming exercises by the swimming design partner's instructor; the review of the 20 general games; the BR-EX5 own-words check of all three sets by a second reviewer (review table of `.ai/specs/research/2026-12-18-starter-base-sources.md`).
- **⚠ L-EX3** (batched lawyer list): blocks the production release of the starter base. ⚠ L-EX1, L-EX2 and L-EX4 block the production release of sharing (phase 3) but not this spec's close-out.

When both are recorded, a docs PR sets `Implemented` and moves the spec to `.ai/specs/implemented/` (fixing the links in `AGENTS.md`, `packages/app/src/modules/training/README.md`, the licence check record and the outline attachments spec).

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md`, `.ai/guides/spec-delivery.md`, `SPEC-000-template.md`, `om-spec-writing`; D-069, D-038 spec, any-discipline and section vocabulary specs |
| Data models, APIs, events, UI, and tests are internally consistent | pass | traceability table |
| Every workflow completes end to end without a catch-all integration phase | pass | phases 1–5 each close requirements |
| Platform-native reuse and extension points were chosen before custom code | pass | `trainingLibrary`, rater keys, existing tables, attachments, discipline templates |
| UI contracts identify references, canonical components, and theme/state coverage | pass | UI table |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | phases |
| Blocking open questions resolved and Ask First items approved | pass | Q-EX01…Q-EX07, Q-EX09, Q-EX14, Q-EX16 by the defaults applied on #1690 and Ask First Q-EX10…Q-EX13 approved there (2026-12-17); Q-EX08 and Q-EX15 answered by the owner on #1690 (2026-12-17). The ⚠ legal items L-EX1…L-EX4 block only the production releases named in *Security* |

Verdict: `In progress — every phase is merged and every acceptance criterion is met (close-out #1767, 2026-12-20); the Q-EX15 content reviews and ⚠ L-EX3 keep it open (Q-EX16); ⚠ L-EX1, L-EX2 and L-EX4 are still due before the production release of sharing.`

## Open Questions

Every question has a recommended default that the design above already assumes; "accept the defaults" is a valid answer. Q-EX10…Q-EX13 are **Ask First** items and need the owner's explicit yes. The ⚠ legal items (L-EX1…L-EX4, *Security*) go to the batched lawyer list and block only the production releases named there.

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-EX01 | Tags: fixed lists per discipline only, or may coaches also type free tags? | Władek Kuć | phase 1 | applied 2026-12-17 on #1690 (`## Default applied`) — recommended: fixed lists only (DD-EX07); text search covers the rest; a missing topic is added to the list in a PR |
| Q-EX02 | Which topics and equipment start the football list? | Władek Kuć | phase 1 | applied 2026-12-17 on #1690 (`## Default applied`) — recommended topics: ball mastery, dribbling and 1v1, passing and receiving, shooting, heading, defending, goalkeeping, small-sided games, coordination, speed, fun games; equipment: balls, cones, discs, poles, hurdles, ladders, bibs, mini goals, full goals, rebounder |
| Q-EX03 | Where does "Add from library" appear: only in the editor of each part, or also on the session's outline card? | Władek Kuć | phase 1 | applied 2026-12-17 on #1690 (`## Default applied`) — recommended: in each part of the phone and panel editors only; the session card opens the editor |
| Q-EX04 | Are the exercises of a published outline searchable automatically, or only when the author agrees per outline? | Władek Kuć | phase 2 | applied 2026-12-17 on #1690 (`## Default applied`) — recommended: automatically; publishing the outline under its licence already shares every exercise in it (DD-EX04); a withdrawn outline takes them out at once |
| Q-EX05 | Who may save an exercise "for the club": every coach, or only coordinators and the administrator? | Władek Kuć | phase 1 | applied 2026-12-17 on #1690 (`## Default applied`) — recommended: every coach with `training.outlines.write`; editing a club exercise stays with its author, the section's coordinator and the administrator; no new feature |
| Q-EX06 | Do exercises have their own ratings and reports, or inherit the outline's? | Władek Kuć | phase 3 | applied 2026-12-17 on #1690 (`## Default applied`) — recommended: shared and starter exercises have their own (rated after use, like outlines); exercises of outlines inherit their outline's rating and reports (DD-EX05) |
| Q-EX07 | At which level is the starter base visible: clubs on Vereino, or also public? | Władek Kuć | phase 4 | applied 2026-12-17 on #1690 (`## Default applied`) — recommended: clubs on Vereino first; public after ⚠ L-EX3 is answered |
| Q-EX08 | One terms text for outlines and exercises, accepted again at the first exercise publication? | Władek Kuć | phase 3 | answered 2026-12-17 on #1690 (`## Owner decision`) — as recommended: one terms text covers outlines and exercises; a new `LIBRARY_TERMS_VERSION` is introduced and every author, outline authors included, accepts again at their next publication (first exercise publication included); ⚠ L-EX2 (the lawyer confirms the wording) still blocks the production release |
| Q-EX09 | When a coach leaves the club, what happens to their own exercises: stay with the club for the administrator to keep or delete, become club exercises automatically, or be deleted? | Władek Kuć | phase 1 | applied 2026-12-17 on #1690 (`## Default applied`) — recommended: stay with the club as own exercises; the administrator decides on `/backend/training/exercises`; shared ones stay with the name stripped on anonymisation |
| Q-EX10 | **Ask First:** the migrations — `training_exercises` (phase 1), `training_library_entries.discipline` (phase 2), `training_library_exercises` (phase 3)? | Władek Kuć | phases 1, 2, 3 | approved 2026-12-17 on #1690 (`## Default applied`, owner account) — as recommended: yes, as specified in *Data Models* |
| Q-EX11 | **Ask First:** extend the three rating, use and report tables with `subject` and new unique keys instead of three new tables? | Władek Kuć | phase 3 | approved 2026-12-17 on #1690 (`## Default applied`, owner account) — as recommended: yes (DD-EX06); erasure and moderation then cover exercises with no new code path |
| Q-EX12 | **Ask First:** the new contracts — routes, commands, events, the `starter-sync` CLI and the optional `origin` field in outline parts and library snapshots? | Władek Kuć | phases 1, 2, 3, 4 | approved 2026-12-17 on #1690 (`## Default applied`, owner account) — as recommended: yes; all additive, no existing contract changes |
| Q-EX13 | **Ask First:** widen the `training` library exception in `AGENTS.md` to name exercise publish, load and search and the shell `starter-sync`? | Władek Kuć | phase 2 | approved 2026-12-17 on #1690 (`## Default applied`, owner account) — as recommended: yes; the scope rule stays "configured library scope only, never a scope from a request" |
| Q-EX14 | Starter base size and first topics: about 60 football exercises for U6–U13 (15 warm-up, 35 main, 10 cool-down), then about 30 swimming and 20 other? | Władek Kuć | phases 4, 5 | applied 2026-12-17 on #1690 (`## Default applied`) — recommended: yes; grow after the first month's searches with no load |
| Q-EX15 | Who writes and reviews the starter base: the Vereino team drafts, a licensed coach (UEFA C or higher) of a design-partner club reviews, a second reviewer checks the own-words rule? | Władek Kuć | phases 4, 5 | answered 2026-12-17 on #1690 (`## Owner decision`) — as recommended: the Vereino team drafts (AI-assisted drafting allowed, never pasting source text), a licensed coach (UEFA C or higher) of a design-partner club reviews for coaching sense, a second reviewer checks BR-EX5; the swimming set is reviewed by the swimming design partner's instructor |
| Q-EX16 | One spec with five phases, or split the starter base into its own spec? | Władek Kuć | no | applied 2026-12-17 on #1690 (`## Default applied`) — recommended: one spec, as the issue asks; the starter base is its own phases (4, 5) with their own stories and needs the phase 3 table. Trade-off: the spec moves to `implemented/` only after the starter content and ⚠ L-EX3; if that drags, phases 4–5 move to a content spec by a changelog entry |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-17-vereino-exercise-library-for-outlines/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row), so parallel PRs never conflict here; `cat .ai/specs/changelog/2026-12-17-vereino-exercise-library-for-outlines/*.md` lists them in date order. Never add rows to this section.
