# Section vocabulary for roles: a section speaks its own language for people (D-065)

**Date**: 2026-12-16
**Status**: Implemented — every phase merged (#1681, #1684, #1685, #1742) and every acceptance criterion met; closed out on #1765 (epic E55, #1758), 2026-12-20. Spec story #1653 (epic E48, #1649; decision D-065); defaults and owner decisions recorded on #1649 (2026-12-16 and 2026-12-18).

> Use `om-spec-writing` for every new application, multi-module feature, or other non-trivial business slice. Keep every section below; write `N/A — {reason}` when a section does not apply. Change the status to `Ready for implementation` only after every blocking open question is resolved and the traceability table covers every requirement.

## TLDR

D-065 decides that the words for people come with the section. A swimming section says "instruktor / uczestnik", extracurricular classes say "prowadzący / uczestnik", and football keeps "trener / zawodnik". Only labels change: role codes, permissions, data and APIs stay as they are. An existing football club sees exactly what it sees today.

- **What changes:** about 190 Polish strings in 14 modules that name the person who runs a group ("trener") or the person in it ("zawodnik"). Each one gets whole-sentence variants for the other vocabularies, in `pl.json` and `en.json` of its module.
- **How the words are chosen:** `@vereino/core` gains a small, closed catalogue of **vocabularies**: `sport` (today's words), `instruction` and `classes`. Each discipline template of the any-discipline spec (#1455) names its default vocabulary: football → `sport`, swimming → `instruction`, other → `classes`. A screen that belongs to one section uses that section's vocabulary. A club-wide screen uses the club's vocabulary: the one all live sections share, or the neutral `classes` when they differ.
- **Grammar:** no noun is put into a sentence by a placeholder. A variant is a whole sentence (`<key>__instruction`, `<key>__classes`), written by a native speaker, with its own cases and plural forms. Missing variants fall back to the base key, which is today's text. A new check keeps the variants complete.
- **What is reused:** the section's discipline and the templates (#1455, `packages/core/src/disciplines.ts`); the platform translator, which already answers a missing key with the key itself; the glossary check (`packages/app/scripts/check-glossary.mjs`, D-031 §2) and the en/pl key parity of `contracts:check`; stored notifications that already carry their `bodyKey`.
- **Smallest coherent outcome (phase 1):** a coach opens a session of a swimming group. The session page, the attendance list and the group page say "instruktor" and "uczestnicy". The same pages of a football group in the same club say "trener" and "zawodnicy", exactly as today. No migration.
- **Boundary with the any-discipline spec (#1455).** That spec owns the discipline of a section and its template (age categories, levels, event types). This spec adds one field to the template, `vocabulary`, and owns everything about words for people. It changes no dictionary, no event type and no group rule. A club override of the vocabulary (phase 4) is this spec's, not #1455's.
- **Boundary with the glossary (D-031 §2).** The glossary fixes words that do not depend on the section: "termin" for one meeting, "prowadzący" on the labels of the person running a given session or activity, "miejsce", "zgłoszenie". Those labels are already neutral and get no variants. This spec varies only what the glossary leaves as "trener" (the role, the member context) and "zawodnik".

## Problem Statement

- **Football words everywhere.** 195 keys of the Polish catalogues contain "trener" or "zawodni…" (count on `ac4685cd1`, value match `/[Tt]rener|[Zz]awodni/`). 186 of them are club-facing, in 14 modules; the other 9 are in `pilot_register`, the operator's own screens.
- **Real users stop at them.** At a team meeting on 2026-12-07 (D-065 *Context*), a team member who runs extracurricular robotics classes stopped at "trener" while entering data. An extracurricular provider says "prowadzący" and "uczestnicy"; a swimming school says "instruktor".
- **The section already knows its discipline.** Since #1501 every section has `discipline` (`club_core_sections.discipline`, default `football`), and each discipline has a template in `@vereino/core`. The words for people did not move with it.
- **A placeholder will not do.** Polish nouns change by case and number ("trenera", "trenerom", "instruktorów", "uczestnikami"), and verbs and adjectives agree with them. A sentence like "Napisz do {coach.gen}" breaks agreement elsewhere in the sentence and hides the grammar from the translator.

## Overview and Success Measures

- **Primary outcome:** a club with a non-football section sees no football words for people on that section's screens. Target: zero "trener"/"zawodnik" texts on the screens and messages of a swimming or other section of a pilot club, in a manual walk-through of the phase exit gates, within one month of the last phase.
- **Leading indicators:**
  - variant coverage: the share of inventory keys with complete variants in both catalogues (`glossary:check` prints it; target 100 % at the end of phase 2);
  - sections per resolved vocabulary per club (from `club_core_sections.discipline` and, after phase 4, the override);
  - support questions or feedback that mention "trener" from non-football clubs (expected to fall to zero).
- **Baseline:** 0 % variant coverage; 186 club-facing keys by the Polish match, 273 with the English one; every club sees `sport` words.
- **Market / product reference:** general club and class-booking apps let the operator rename the staff role ("Coach", "Instructor", "Teacher") once per account, with free text.
  - **Adopted:** a short list of ready-made wordings, so no club has to configure anything (D-065 point 2).
  - **Rejected:** free-text renaming. It works in English, where the noun does not change; in Polish the club would have to type every case and plural form, and the result would still not agree with the rest of each sentence.

## Goals

- **REQ-SV01** — `@vereino/core` holds a closed catalogue of vocabularies (`sport`, `instruction`, `classes`) with the Polish and English words each one uses, and every discipline template names its default vocabulary: football `sport`, swimming `instruction`, other `classes`.
- **REQ-SV02** — A screen, message or file that belongs to one section uses that section's vocabulary. The section's vocabulary is its override (phase 4) or else its discipline's default.
- **REQ-SV03** — A club-wide screen uses the club's vocabulary: the vocabulary shared by all live sections of the club; `classes` when they differ; `sport` when the club has no live section.
- **REQ-SV04** — A label about one person's roles across the club (the member context "jako trener", the role chips on the person's profile and in the people list) uses the vocabulary of the sections in which the person holds that role; when those differ, the club's vocabulary.
- **REQ-SV05** — Every inventory key has a variant per non-default vocabulary in both `pl.json` and `en.json` of its module, written as a whole sentence with its own cases and plural forms. A missing variant falls back to the base key; nothing ever shows a raw key.
- **REQ-SV06** — A club whose sections are all football sees every text exactly as before: same keys, same values, same responses (backward compatibility).
- **REQ-SV07** — Role codes, ACL features, database columns, API request and response shapes, event payloads and error codes stay unchanged. The vocabulary changes texts only.
- **REQ-SV08** — E-mails, in-app notifications, push messages (D-053) and the public club page use the vocabulary of the section they are about, else the club's, resolved when they are built, in the recipient's language.
- **REQ-SV09** — The guardian's views use the vocabulary of the section of the child's group on screens about one group or session, and the club's vocabulary on screens about all wards.
- **REQ-SV10** — On an instance with many clubs (D-034), each club's vocabulary is resolved in that club's scope only. "All clubs" views show each club's part in that club's words.
- **REQ-SV11** — A club administrator may override the vocabulary of a section by picking one of the catalogue's vocabularies, and may set the wording of club-wide screens (phase 4, Ask First).
- **REQ-SV12** — `yarn verify` fails when an inventory key lacks a variant, when a variant has no base key, or when a variant contains a default word ("trener", "zawodni…") in Polish or ("coach", "player" as whole words) in English. The inventory is every key whose Polish **or** English value names the default words.

## Non-goals

- New roles, permissions or ACL features; renaming role codes (`coach`, `participant`, `guardian`, `coordinator`) or columns.
- Translating club-entered content (N11 stays): group names, activity names, section names, descriptions.
- Free-text words typed by a club (Q-SV04).
- Feminine or masculine forms chosen per person (Q-SV05). The texts keep today's generic forms; a sentence about one person names that person.
- Varying "trening", "drużyna", "mecz" or "koordynator" (Q-SV03). Group kinds (`team` "drużyna", `class_group` "grupa zajęciowa") and activity types already carry their own labels.
- PZPN and SZSP texts (football-federation features, `pzpnFeatures`), the operator's `pilot_register` screens, and audit-log labels (DD-SV07).
- Column headers of CSV exports (file contracts that people's spreadsheets read; DD-SV08).
- Languages other than Polish and English.

## Proposed Solution

1. **Vocabulary catalogue in code.** `packages/core/src/vocabulary.ts` exports `VOCABULARY_IDS = ['sport', 'instruction', 'classes']`, `DEFAULT_VOCABULARY = 'sport'`, `NEUTRAL_VOCABULARY = 'classes'`, the words of each vocabulary (`VOCABULARY_WORDS`, used by the check and by documentation, never interpolated into texts), and three pure functions:
   - `vocabularyKey(baseKey, vocabulary)`: `baseKey` for `sport`, else `` `${baseKey}__${vocabulary}` ``;
   - `clubVocabulary(sectionVocabularies)`: the shared one, `classes` when they differ, `sport` for an empty list (REQ-SV03);
   - `personVocabulary(sectionVocabularies, club)`: the shared one, else `club` (REQ-SV04).
   `DisciplineTemplate` gains `vocabulary: VocabularyId` (football `sport`, swimming `instruction`, other `classes`).
2. **Variant keys in the catalogues.** For each inventory key `K` the module's `pl.json` and `en.json` add `K__instruction` and `K__classes`. A plural key keeps its form suffix first: `K.few__classes`. The base key stays and keeps today's value, so football is unchanged. Words per vocabulary (proposal, Q-SV01):

   | Vocabulary | Runs a group (pl) | In a group (pl) | Runs a group (en) | In a group (en) |
   |---|---|---|---|---|
   | `sport` (today) | trener, trenerka | zawodnik, zawodniczka | coach | player |
   | `instruction` | instruktor, instruktorka | uczestnik, uczestniczka | instructor | participant |
   | `classes` | prowadzący, prowadząca | uczestnik, uczestniczka | instructor | participant |

   English `instruction` and `classes` texts may be identical; both keys exist, because `contracts:check` requires identical key sets in both catalogues.
3. **One key picker.** `@vereino/core` exports `pickVocabularyKey(has, baseKey, vocabulary)`: it returns the variant key when `has(variantKey)` is true, else the base key. The server passes a lookup on the loaded dictionary; the browser builds `vocabularyT` on it (below).
4. **Resolution on the server.** `club_core` registers the DI service `club_core.vocabulary` with `ofSection(scope, sectionId)`, `ofClub(scope)` and `ofPerson(scope, personId, role)`. It reads `club_core_sections` (and the override, phase 4) in the caller's scope; for `ofPerson` it asks the optional `groups.personSections(scope, personId, role)` for the sections of the groups the person coaches or belongs to. Producers of e-mails, notifications and push messages call it and pick the key with `pickVocabularyKey`.
5. **Resolution in the browser.** A new read `GET /api/club_core/vocabulary` answers `{ club, sections: [{ sectionId, vocabulary }], person: { coach, participant } }` for the signed-in user's club. `sections` lists every live section for a user with `club_core.view`; any other user gets only the public sections and the sections of the groups the user or the user's wards coach or belong to (`groups.personSections`, guardianships). A page of a section not in the map uses `club`. A shared hook (`useVocabulary` in `@vereino/ui`, which takes the app's API client as an argument; the foundation index is server-only) caches it per page load; `VocabularyScope` / `SectionVocabularyScope` set the words of a section-scoped part of a page and `useVocabularyT(useT())` reads them. `@vereino/ui` exports the pure `vocabularyT(t, vocabulary)`: it calls `t(variantKey, params)` **without a fallback string** and returns `t(key, …)` (with the call site's own fallback, if any) when the answer equals the variant key. The platform translator answers `dict[key] ?? fallback ?? key`, so forwarding a call site's fallback to the variant lookup would return that fallback instead of the base text; the unit tests cover this case. A page that belongs to a section passes that section's vocabulary; other pages pass `club` or `person`.
6. **The check.** `check-glossary.mjs` (the `glossary:check` step of `yarn verify`) gains the vocabulary rule (REQ-SV12): the inventory is every key whose Polish value matches the `sport` words or whose English value names "coach" or "player" as a whole word, minus the stays-list `scripts/check-glossary.vocabulary-stays.json` (`{ key, reason }`, same staleness rule as the allow-list). Each inventory key needs both variants in both locales; a `__<vocabulary>` key needs its base; a variant must not contain the `sport` words of its locale; and variants pass the retired-term rules like any value.
7. **Club override (phase 4, Ask First).** `club_core_sections.vocabulary` (text, nullable; null = discipline default) and `club_core_club_settings.club_vocabulary` (text, nullable; null = the derived rule of REQ-SV03). The section form and the club settings page offer a select with the three vocabularies and "Domyślnie dla dyscypliny" / "Automatycznie".

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| DD-SV01 Whole-sentence variant keys, not noun placeholders | each sentence is translated with its own cases, plurals and agreement; the base key stays untouched, so football is unchanged by construction; a missing variant falls back safely | placeholders `{coach}`, `{coach.gen}` filled from a declension table | breaks verb and adjective agreement, hides grammar from the translator, and changes every one of the 186 base texts |
| DD-SV02 A small closed catalogue of vocabularies, chosen per discipline | no club configures anything (D-065 point 2); three wordings cover the cases D-065 names; a new vocabulary is one reviewed PR with all variants | words per discipline (one set per template) | each new discipline would add 186 × 2 × 2 texts even when its words equal another discipline's |
| DD-SV03 Club-wide screens use the shared vocabulary, else the neutral `classes` | a club with only swimming sees "instruktor" everywhere; a mixed club sees "prowadzący / uczestnik", which fits every section and is already the glossary's word for the person running a session | always `sport` on club-wide screens | a swimming-only club would still meet "trener" on the people list and payments |
| DD-SV04 Suffix `__<vocabulary>` after the full key (after the plural form) | one rule for every key; the existing plural helpers (`Intl.PluralRules` → `.one/.few/.many/.other`) build the base key first and stay unchanged | a nested object per key | the catalogues are flat; every check and the `uiText` fixture read flat keys |
| DD-SV05 One browser read `GET /api/club_core/vocabulary` instead of a new field on every response | no existing DTO changes (REQ-SV07); pages already know their section id; one cached read per session | add `vocabulary` to groups, activities, sessions, enrolment and open-event responses | widens a dozen response contracts for a label |
| DD-SV06 Notifications store the chosen variant key in their `bodyKey`/`titleKey` when they are created | a stored notification keeps the words of the section it was about, even after a later override; no change to the notifications contract (the key is a string) | resolve the vocabulary when the notification is read | needs the section at read time, which the stored notification does not carry |
| DD-SV07 PZPN, SZSP, `pilot_register` and audit labels stay | PZPN/SZSP are football-federation features (`pzpnFeatures`); the operator tenant is no club; audit entries are a technical record read by admins | vary them too | adds variants that no non-football club ever reads |
| DD-SV08 CSV export headers stay | a header is a column name that spreadsheets and re-imports read; changing it per club breaks them (BC) | vary headers | no reported need; revisit with Q-SV08 |
| DD-SV09 The override is a pick from the catalogue, per section and one club-wide setting | the club gets control without typing grammar; both are nullable, so nothing changes until a club sets them | edit per discipline | two swimming sections of one club (school pool and competitive squad) may want different words |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Vocabulary | one of `VOCABULARY_IDS`: the wording a section uses for the person who runs a group and the person in it | `@vereino/core` `vocabulary.ts` | unknown id read from the database → treated as `sport` (`isVocabularyId`); unknown id in a write (phase 4) → 422 `section_vocabulary_unknown` |
| Default wording | `sport`, today's texts; the base key of every catalogue entry | catalogues | — |
| Section vocabulary | the section's override (phase 4), else `disciplineTemplate(section.discipline).vocabulary` | `club_core_sections` | a deleted or unknown section → the club's vocabulary |
| Club vocabulary | `club_core_club_settings.club_vocabulary` (phase 4), else `clubVocabulary(vocabularies of the live sections)` | `club_core` | — |
| Person vocabulary | for a role (`coach` or `participant`): `personVocabulary(vocabularies of the sections of the groups where the person holds that role, club vocabulary)` | `groups.personSections` (optional DI) | `groups` absent → club vocabulary |
| Section-scoped surface | a screen, message or file about one group, activity, session, enrolment form, section page or open event held by one section; role labels on it ("instruktor" next to the session's coach) are section-scoped too | the surface's own record (`sectionId`) | a club event with parts in several sections → club vocabulary |
| Variant key | `<base key>__<vocabulary>` for a non-default vocabulary; the plural form comes before the suffix | catalogues | absent → base key (never a raw key) |
| Inventory key | a key whose Polish value matches `/[Tt]rener\|[Zz]awodni/` **or** whose English value matches `/\b(coach\|coaches\|player\|players)\b/i` (whole words, so "coaching" and "multiplayer" do not count), and is not on the stays-list | `check-glossary.mjs` | missing variant → `yarn verify` fails |
| Stays-list | keys that keep the default words in every vocabulary, each with a reason: PZPN, SZSP, `pilot_register.*`, `*.audit.*`. The glossary rule 2 keys (Polish already "prowadzący", English "coach") are inventory keys through their English value: their Polish variants repeat the base text and only the English variants change | `scripts/check-glossary.vocabulary-stays.json` | an entry whose key no longer matches → stale, `yarn verify` fails |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Any signed-in user of a club (staff or member) | read the club's vocabulary map | own club; `tenantId`/`organizationId` from the session; members see only public sections and the sections of their own and their wards' groups | authenticated; all sections with existing `club_core.view` |
| Club administrator | set a section's vocabulary and the club-wide wording (phase 4) | own club | existing `club_core.manage` (sections and club settings) |
| Public visitor | sees the public club page in the section's or club's words | sessionless public route already narrowed by the club slug (D-024); no new lookup | — |

No new system-scope operation. The vocabulary service reads only in the caller's scope; the public page calls it after its existing D-024 narrowing.

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Vocabulary catalogue and pure resolution | app-own (pure) | `@vereino/core` `vocabulary.ts` | import | framework-free, used by server and browser |
| Default vocabulary per discipline | extend | `@vereino/core` `disciplines.ts` (#1455) | new template field | the template already carries the discipline's defaults |
| Section and club vocabulary | extend | `club_core` | DI `club_core.vocabulary`; `GET /api/club_core/vocabulary` | sections and club settings are `club_core`'s |
| Sections of a person's groups | expose | `groups` | optional DI `groups.personSections` | group memberships and coaches are `groups`'; no cross-module ORM relation |
| Variant lookup in the browser | app-own (pure) | `@vereino/ui` `vocabularyT` | import; takes `t` as an argument (no platform client import) | shared by every module's pages |
| Variant texts | extend | each module's `i18n/pl.json`, `i18n/en.json` | catalogues | texts stay with their module |
| Check | extend | `packages/app/scripts/check-glossary.mjs` | `glossary:check` step of `yarn verify` | the glossary check already reads every catalogue and owns word rules |
| Stored notifications | reuse | platform `notifications` | `bodyKey`/`titleKey` hold the chosen key | no contract change |

## Architecture and Data Flow

```text
Browser page (section-scoped) ──GET /api/club_core/vocabulary (cached)──> club_core.vocabulary
                              └─ vocabularyT(t, sections[sectionId]) ──> "K__instruction" or "K"
Server producer (e-mail, notification, push, public page)
   └─ club_core.vocabulary.ofSection / ofClub / ofPerson (caller's scope)
        ├─ club_core_sections.discipline (+ override, phase 4) → template.vocabulary
        └─ groups.personSections (optional DI) for ofPerson
   └─ pickVocabularyKey(dictionary, K, vocabulary) → stored bodyKey / rendered text
```

- **Module boundaries:** `club_core` owns resolution; `groups` only lists section ids for a person. Business modules call the optional DI service and fall back to the base key when it is absent.
- **Extension points:** optional DI services `club_core.vocabulary` and `groups.personSections`; the existing translator; the existing notification keys.
- **Alternatives considered:** a React context set by the page shell. Rejected: member pages, dialogs and widgets on `/club` spots render outside a page's own tree, and a widget would still need the section map.
- **Compatibility:** every existing key keeps its value; every response keeps its shape; one new route (DD-SV05). See *Rollout, Migration, and Rollback*.

## User Journeys

### Journey J-SV01 — A coach of a swimming group opens a session

1. A club has the sections "Piłka nożna" (football) and "Basen" (swimming). The coach of the group "Delfinki" (section "Basen") opens the session from Today.
2. The session page reads the vocabulary map once; the session's section resolves to `instruction`.
3. The attendance card says "Uczestnicy", the role chip says "instruktor", an empty list says "W tym terminie nie ma uczestników."
4. The same coach also coaches a football group. That group's session says "Zawodnicy" and "trener". The member context switcher says "jako prowadzący", because the person's coach sections differ (REQ-SV04).
5. If the vocabulary read fails, the page renders the base texts (today's words) and logs nothing to the user; the next page load retries.

### Journey J-SV02 — A guardian gets a cancellation

1. The instructor cancels a swimming session. The cancellation notice is built in the section's scope: `club_core.vocabulary.ofSection` answers `instruction`.
2. The stored notification gets `bodyKey = activities.notifications.occurrenceCancelled.bodyByCoach__instruction`; the push message (D-053) and the e-mail use the same variant in the guardian's language.
3. The guardian reads "Odwołany przez: Anna Nowak (instruktor)". A guardian of a football player reads today's text.

### Journey J-SV03 — An existing football club after the release

1. A club with only football sections signs in. The vocabulary map answers `sport` for the club and every section.
2. Every page calls the base keys; every text, notification and e-mail is identical to the text before the release. The football regression test asserts a sample of texts on the session, people and payments pages.

### Journey J-SV04 — A mixed club's club-wide screens

1. The club of J-SV01 opens the people list and payments. Its sections differ (`sport`, `instruction`), so the club vocabulary is `classes`: the role filter says "Prowadzący", the payment settings tab says "Prowadzący i uczestnicy".
2. Phase 4: the administrator sets the club-wide wording to "Sport" in club settings; club-wide screens say "trener / zawodnik" again; the swimming section's own screens keep "instruktor".

## UI and Interaction Contracts

No new page in phases 1–3: existing pages change texts only, through `vocabularyT`. Phase 4 adds one field to two existing forms.

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| Section-scoped pages: `/club/occurrences/[id]`, `/club/groups/[id]`, `/backend/groups/...`, `/backend/activities/...`, enrolment forms, open events, the public section page | same as today, words from the section | `GET /api/club_core/vocabulary` | the pages themselves | unchanged | loading (base texts until the map arrives; no flash on a cache hit), error (base texts) | REQ-SV02, SV05, SV09 |
| Club-wide pages: people list, payments, dashboard, member Today headings, member context switcher | same as today, club or person words | same read | the pages themselves | unchanged | as above | REQ-SV03, SV04 |
| `/backend/club/sections/[id]/edit` (phase 4) | pick the section's vocabulary | `PUT /api/club_core/sections/{id}` with `vocabulary` | the section form's "Dyscyplina" select (#1501) | `CrudForm` select | validation 422, conflict 409 (existing `updatedAt` lock) | REQ-SV11 |
| `/backend/club/settings` (phase 4) | pick the club-wide wording | existing `PUT /api/club_core/settings` with `clubVocabulary` | the settings page's existing selects | `CrudForm` select | as above | REQ-SV11 |

### UI architecture

N/A — no navigation group, menu item or widget changes; every surface keeps its route and place.

| Surface / widget | Empty state guidance and action | Responsive behavior | Keyboard / focus behavior |
|---|---|---|---|
| Phase 4 selects | help text: "Słowa dla osób w tej sekcji. Domyślnie wynikają z dyscypliny." | full width at 375 px, as other `CrudForm` selects | native select order, unchanged |

- **Localization:** the vocabulary names live in `club_core.vocabulary.<id>` (pl: "Sport — trener i zawodnicy", "Nauka — instruktor i uczestnicy", "Zajęcia — prowadzący i uczestnicy"; en matching). Variant texts in each module's catalogues.
- **Design-system and theming:** no new component; existing tokens. A longer variant text must fit the same place: the native-reader review checks the longest variant at 375 px.

## Data Models

Phases 1–3: N/A — no new or changed table. The vocabulary is computed from `club_core_sections.discipline` and code.

### `club_core_sections` (changed, phase 4, Ask First Q-SV09)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `vocabulary` | text, nullable | none (read with the section) | no | null = the discipline's default; a value must be in `VOCABULARY_IDS`; set through the section update command; covered by the club data export and deletion as part of the section row |

### `club_core_club_settings` (changed, phase 4, Ask First Q-SV09)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `club_vocabulary` | text, nullable | none | no | null = derived rule (REQ-SV03); a value must be in `VOCABULARY_IDS` |

Both migrations are additive, nullable and without a backfill: every existing row stays null, so every club resolves exactly as in phases 1–3. Rollback drops two nullable columns.

## API, Command, and Error Contracts

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| `GET` (new, phase 1, Ask First Q-SV10) | `/api/club_core/vocabulary` | authenticated club user; no feature; per-method `metadata` + `openApi`; custom guarded route | none | `{ club: VocabularyId, sections: { sectionId, vocabulary }[], person: { coach: VocabularyId, participant: VocabularyId } }` | 401 without a session; a user without a person record gets `person` equal to `club` | REQ-SV02…SV04 |
| DI (new, phase 1) | `club_core.vocabulary` | in-process, caller's scope | `scope`, `sectionId` / `personId`, `role` | `VocabularyId` | never throws for an unknown section (club vocabulary) | REQ-SV02, SV08 |
| DI (new, optional, phase 1) | `groups.personSections` | in-process, caller's scope | `scope`, `personId`, `role` | `string[]` section ids | — | REQ-SV04 |
| `PUT` (changed, phase 4, Ask First Q-SV11) | `/api/club_core/sections/{id}` | existing | optional `vocabulary: VocabularyId \| null` | existing response plus `vocabulary` | 422 `section_vocabulary_unknown`; 409 existing lock | REQ-SV11 |
| `PUT` (changed, phase 4, Ask First Q-SV11) | `/api/club_core/settings` | existing | optional `clubVocabulary: VocabularyId \| null` | existing response plus `clubVocabulary` | 422 `club_vocabulary_unknown` | REQ-SV11 |

No other route, command, event payload or error code changes (REQ-SV07). Error messages that name a role get variants like any text; their codes stay. The new route joins `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/club_core.json` (a club B session reads club B's map only; no id is addressed, so the probe asserts the answer holds only the caller's section ids).

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| any existing notification about a session, group or enrolment | its module (`activities`, `groups`, `enrolment`, `payments`, `people`, `club_core`, `web_push`) | platform `notifications`, web push, e-mail | the producer resolves the section's vocabulary and stores or renders the variant key | unchanged; the key choice is deterministic for a given section, so a retry builds the same text |
| scheduled e-mails and reminders (club jobs) | their module | e-mail | same resolution inside the job's club scope | unchanged |

No new event, subscriber or job. When `club_core.vocabulary` cannot be resolved (optional DI absent, read error), the producer uses the base key and the message goes out with today's words; it never fails because of wording.

## Security, Privacy, and Compliance

- **Authorization:** the new read needs a session of the club; it returns section ids and wording ids only. All live sections go to users with `club_core.view`; anyone else gets only public sections and the sections of their own and their wards' groups, so a hidden section's id never reaches a member who has no group in it. No role-name checks: the person rule reads group memberships through `groups.personSections`.
- **Tenant isolation:** every read narrows to the session's `tenantId` and `organizationId`; the public page resolves after its existing D-024 narrowing; "All clubs" contributors resolve in each club's own scope (REQ-SV10). An unknown section id resolves to the club's vocabulary and reveals nothing.
- **Sensitive data:** none; no personal data in the map.
- **Abuse and failure modes:** wording ids are a closed list validated on write (phase 4). A broken catalogue entry cannot show a raw key, because the fallback is the base key and `contracts:check` keeps both catalogues complete.

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-SV01 | unit | — | `vocabularyKey`, `clubVocabulary`, `personVocabulary`, `pickVocabularyKey`, `vocabularyT`, template field | 100 % lines, branches, functions; plural key + suffix order; fallback on a missing variant | REQ-SV01, SV03, SV04, SV05 |
| TEST-SV02 | unit (script) | fixture catalogues | `check-glossary.mjs` vocabulary rule | fails on a missing variant, an orphan variant, a default word in a variant, a stale stays entry; passes on the real catalogues | REQ-SV12 |
| TEST-SV03 | integration | one club, sections football + swimming + a hidden third section, a coach in both, a participant in the swimming group | `GET /api/club_core/vocabulary` as the coach, as the participant, as a second club's user | map values per DD-SV03 and REQ-SV04; the participant's map holds no hidden section; a club B user never sees club A's section ids | REQ-SV02…SV04, SV10 |
| TEST-SV04 | UI | as TEST-SV03 | open the swimming session and the football session as the coach, both locales | "Uczestnicy"/"instruktor" vs "Zawodnicy"/"trener" through `uiText('<key>__instruction')` and `uiText('<key>')`; member context says "jako prowadzący" | REQ-SV02, SV04, SV05 |
| TEST-SV05 | regression | a football-only club | open session, group, people list, payments settings; trigger a cancellation | every asserted text equals the base key's value; stored `bodyKey` has no suffix | REQ-SV06, SV07 |
| TEST-SV06 | integration | as TEST-SV03 + a guardian of the swimming participant | cancel the swimming session as the coach | stored notification `bodyKey` ends with `__instruction`; e-mail body uses the variant; guardian's session view uses the variant | REQ-SV08, SV09 |
| TEST-SV07 | integration | a club with only a swimming section, and the mixed club of TEST-SV03 | people list and payment settings in both clubs; public club page of the swimming club (phase 3) | `instruction` texts in the swimming club, `classes` texts in the mixed club | REQ-SV03, SV08 |
| TEST-SV09 | UI | as TEST-SV03 + a guardian of the swimming participant | the guardian opens the child's swimming session and the wards overview | session texts in `instruction`; the overview headings in the club vocabulary | REQ-SV09 |
| TEST-SV10 | integration | two clubs on one instance (football-only; swimming-only) and one person linked in both (`account_links`) | open "All clubs" | each club's part in its own words; the swimming club's map is never read in the football club's scope | REQ-SV10 |
| TEST-SV08 | integration (phase 4) | as TEST-SV03 | set the swimming section to `sport`, then the club-wide wording to `sport`; send an unknown id | texts follow; 422 `section_vocabulary_unknown`; 409 on a stale `updatedAt` | REQ-SV11 |

The existing `ISSUE-628-cross-club-isolation` runs the new route's probe; every older test that asserts a changed text keeps passing because base keys keep their values.

## Implementation Phases

### Phase 1 — Vocabulary foundation and the session and group pages

- **Depends on:** none in this spec; the any-discipline spec's phase 1 (#1501, merged: `disciplines.ts`, `club_core_sections.discipline`). Blocked by Q-SV01, Q-SV02 and Q-SV10.
- **Outcome:** J-SV01 steps 1–3 and 5, and J-SV03.
- **Why this order / value delivered:** the coach's session page is where the words are read every day; the mechanism and the check exist before any other module adds variants.
- **Deliverables:** `@vereino/core` `vocabulary.ts` + tests and the template field; `club_core.vocabulary` DI service and `GET /api/club_core/vocabulary` with its full shape, `person` included (+ OpenAPI, isolation inventory); `groups.personSections`; `vocabularyT` and `useVocabulary` in `@vereino/ui`; the vocabulary rule of `check-glossary.mjs` with its stays-list, applied **only to `activities` and `groups`** in this phase (a module list in the rule, widened per phase); variants for every inventory key of `activities` and `groups` (67 by the Polish match, messages included, minus stays entries; the producers that use the message variants are wired in phase 3); native-reader review of the variants.
- **Independent slices / estimated commits:** core + check (1); `club_core` service and route (1); `activities` + `groups` variants and page wiring (2).
- **Requirements closed:** REQ-SV01, SV05 and SV12 (for the two modules), SV06, SV07
- **Tests:** TEST-SV01, TEST-SV02, TEST-SV03, TEST-SV04 (without the context switcher), TEST-SV05
- **Validation:** `yarn generate`, `yarn verify`, `yarn test:integration:vereino --filter TEST-SV03` (one id per run, then each other test)
- **Exit gate:** J-SV01 steps 1–3 and J-SV03 pass in the browser at 375 px and desktop, light and dark, both locales.

### Phase 2 — Every other screen: club-wide and person rules

- **Depends on:** phase 1 merged
- **Outcome:** J-SV01 step 4 and J-SV04 step 1; every club-facing screen of the 14 modules.
- **Deliverables:** variants for every remaining inventory key (messages included) and screen wiring for `club_core`, `people`, `payments`, `open_events`, `communication`, `training`, `duties`, `enrolment`, `facilities`, `lifts`, `account_links` (the member context keys of every module); guardian views (REQ-SV09); the check's module list becomes "every Vereino module".
- **Independent slices / estimated commits:** person rule (1); one commit per two or three modules' variants (4).
- **Requirements closed:** REQ-SV03, SV04, SV05 and SV12 (all modules), SV09
- **Tests:** TEST-SV04 (context switcher), TEST-SV07 (club-wide screens), TEST-SV09
- **Validation:** as phase 1
- **Exit gate:** J-SV04 step 1 passes; `glossary:check` reports 100 % variant coverage in every module.

### Phase 3 — Messages and the public page

- **Depends on:** phase 2 merged
- **Outcome:** J-SV02.
- **Deliverables:** `pickVocabularyKey` in every producer of the inventory's e-mail, notification and push keys (`activities`, `club_core`, `payments`, `people`, `web_push`), the public club page and the public open-event page; "All clubs" contributors pass each club's vocabulary (REQ-SV10).
- **Independent slices / estimated commits:** notifications and push (1); e-mails (1); public page (1).
- **Requirements closed:** REQ-SV08, SV10
- **Tests:** TEST-SV06, TEST-SV07 (public page), TEST-SV10
- **Validation:** as phase 1
- **Exit gate:** J-SV02 passes with the e-mail read from the test mailbox.

### Phase 4 — Club override (Ask First)

- **Depends on:** phase 2 merged (the club-wide wording it overrides exists from phase 2); the owner's yes on Q-SV09 and Q-SV11
- **Outcome:** J-SV04 step 2.
- **Deliverables:** the two nullable columns and their migrations; section and settings commands, validators and forms; the vocabulary names in `club_core` i18n; error codes in `club_core/lib/error-codes.ts`.
- **Independent slices / estimated commits:** data + API (1); forms (1).
- **Requirements closed:** REQ-SV11
- **Tests:** TEST-SV08
- **Validation:** as phase 1; `yarn db:generate` reviewed, not applied to any real database
- **Exit gate:** J-SV04 step 2 passes in the browser.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-SV01 | — | `vocabulary.ts`, template field | 1 | TEST-SV01 | AC-SV01 |
| REQ-SV02 | J-SV01, section-scoped pages | `GET /api/club_core/vocabulary`, `club_core.vocabulary` | 1 | TEST-SV03, SV04 | AC-SV02 |
| REQ-SV03 | J-SV04, club-wide pages | same | 2 | TEST-SV01, SV07 | AC-SV03 |
| REQ-SV04 | J-SV01 step 4 | `person` in the map (phase 1), `groups.personSections` | 2 | TEST-SV01, SV03, SV04 | AC-SV03 |
| REQ-SV05 | all | catalogues | 1–2 | TEST-SV01, SV02, SV04 | AC-SV04 |
| REQ-SV06 | J-SV03 | base keys | 1 | TEST-SV05 | AC-SV05 |
| REQ-SV07 | — | no contract change | 1 | TEST-SV05 | AC-SV05 |
| REQ-SV08 | J-SV02 | `pickVocabularyKey`, stored `bodyKey` | 3 | TEST-SV06, SV07 | AC-SV06 |
| REQ-SV09 | J-SV02 step 3 | guardian views | 2 | TEST-SV09, SV06 | AC-SV06 |
| REQ-SV10 | "All clubs" | scope rules | 3 | TEST-SV03, SV10 | AC-SV07 |
| REQ-SV11 | J-SV04 step 2 | two columns, section and settings updates | 4 | TEST-SV08 | AC-SV08 |
| REQ-SV12 | — | `check-glossary.mjs` | 1–2 | TEST-SV02 | AC-SV04 |

## Rollout, Migration, and Rollback

- **Stored keys are permanent.** Once a producer stores a variant key in a notification, that key stays in both catalogues for as long as its base key does; the completeness rule of the check already refuses a base key without its variants, and a PR that removes a notification text keeps its variants with it.
- **Phases 1–3:** no migration, no flag. Base keys keep their values, so a deploy changes nothing for football-only clubs (REQ-SV06). Rollback is a revert of the PR; stored notifications that already carry a variant key keep rendering as long as the catalogue keeps the key, so a revert keeps the variant entries in the catalogues and removes only the code that picks them.
- **Phase 4:** two additive nullable columns, generated with `yarn db:generate` and reviewed; never applied to a dev or real database by an agent. Rollback: clear the values (null = derived rule), then drop the columns.
- **Observability:** `glossary:check` prints the coverage per module in `yarn verify`; the pilot register's usage counts may later add sections per vocabulary (not in this spec).

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| 273 keys × 2 vocabularies × 2 languages ≈ 1,100 new entries (about 350 of them copies of an already neutral Polish base) | translation effort; weak Polish in a variant | variants written per module by phase; native-reader review in each phase PR (as #1189); the check forbids the default words in variants | wording polish after pilot feedback |
| A variant key lands without the page wiring (or the reverse) | the old text shows; no breakage | fallback to the base key; TEST-SV04 asserts the variant on the key screens | a less-used screen keeps football words until noticed |
| A future text with "trener" skips variants | football word on a swimming screen | the check fails on any new inventory key without variants | none once the rule covers every module (phase 2) |
| Mixed clubs see "prowadzący" on club-wide screens instead of "trener" | an existing football club that adds a swimming section sees a change on club-wide screens | it happens only after the club's own action; phase 4 club-wide setting restores "trener"; Q-SV02 lets the owner pick another rule | acceptable per D-065 (the football club without other sections sees no change) |
| The browser map arrives after the first render | a flash of base words on a cold load | react-query cache per session; the map is small and read once | first page of a session on a slow network |
| Older integration tests assert a base text on a page that now resolves a variant | failing tests | tests run on football fixtures (base keys); new tests use `uiText('<key>__instruction')`; AGENTS.md testid/text rule applied | none |

## Acceptance Criteria

Evidence checked on #1765 (2026-12-20). Test files are under `packages/app/.ai/qa/tests/`.

- [x] **AC-SV01** — `@vereino/core` exports the vocabulary catalogue and the resolution functions with 100 % coverage; every discipline template names a vocabulary. *Evidence:* PR #1681; `packages/core/src/vocabulary.ts` with `packages/core/src/__tests__/vocabulary.test.mjs` (TEST-SV01, under the 100 % threshold of `yarn test:scripts`); `vocabulary` on every template in `packages/core/src/disciplines.ts` (football `sport`, swimming `instruction`, other `classes`); `vocabularyT` in `packages/ui/src/i18n/vocabulary.ts` with `packages/ui/src/__tests__/vocabulary.test.mjs`.
- [x] **AC-SV02** — On a swimming section's session and group pages, no text says "trener" or "zawodnik" in Polish, or "coach" or "player" in English (except stays-list keys). *Evidence:* PR #1681; `activities/TEST-SV04-session-group-vocabulary.spec.ts` (swimming and football session and group pages, both locales); `club_core/TEST-SV03-vocabulary-map.spec.ts`.
- [x] **AC-SV03** — Club-wide pages and the member context follow REQ-SV03 and REQ-SV04 in a mixed club and in a swimming-only club. *Evidence:* PR #1684; `people/TEST-SV07-club-wide-vocabulary.spec.ts` (people list and payment settings in a swimming-only and a mixed club); TEST-SV04 (context switcher "jako prowadzący"); `clubVocabulary` and `personVocabulary` unit tests (TEST-SV01).
- [x] **AC-SV04** — `yarn verify` fails on a missing or orphan variant and on a default word inside a variant; it passes with 100 % variant coverage after phase 2. *Evidence:* PRs #1681 and #1684; `checkVocabulary` in `packages/app/scripts/check-glossary.mjs` with `VOCABULARY_MODULES = null` (every module) and `packages/app/scripts/__tests__/check-glossary.test.mjs` (TEST-SV02); `node packages/app/scripts/check-glossary.mjs` on 2026-12-20 printed every module at full coverage (for example `people: 28/28`, `training: 18/18`) and `40 Polish and English catalog(s), 0 problem(s)`.
- [x] **AC-SV05** — A football-only club sees every asserted text, response and stored notification key exactly as before; no role code, feature, column, response shape or error code changed. *Evidence:* PR #1681; `activities/TEST-SV05-football-club-unchanged.spec.ts` (texts and the stored notice key without a suffix). The additive `vocabulary` fields of phase 3 (public and "All clubs" answers, deviation from DD-SV05) and the phase 4 fields and error codes were approved under Q-SV10 and Q-SV11; no existing field or code changed.
- [x] **AC-SV06** — A cancellation of a swimming session reaches the guardian (in-app, push, e-mail) in the `instruction` wording, in the guardian's language. *Evidence:* PR #1685; `activities/TEST-SV06-cancellation-vocabulary.spec.ts` (stored notification key ends with `__instruction`, e-mail from the test mailbox in the variant); web push renders from the same stored notification keys (phase 3 changelog); guardian views in `people/TEST-SV09-guardian-vocabulary.spec.ts`.
- [x] **AC-SV07** — The vocabulary read of club B never contains club A's section ids; "All clubs" shows each club's words. *Evidence:* PRs #1681 and #1685; TEST-SV03 (a second club's user); the `/api/club_core/vocabulary` probe in `_fixtures/isolation/inventory/club_core.json`, run by `ISSUE-628-cross-club-isolation`; `account_links/TEST-SV10-all-clubs-vocabulary.spec.ts`.
- [x] **AC-SV08** — (phase 4) An administrator overrides a section's and the club-wide wording; unknown values are refused with 422. *Evidence:* PR #1742; `club_core/TEST-SV08-vocabulary-override.spec.ts`; `section_vocabulary_unknown` and `club_vocabulary_unknown` in `club_core/lib/error-codes.ts`; migration `Migration20261218161051_club_core`.
- [x] Every changed surface keeps its loading, empty, error, keyboard, accessibility, responsive, light and dark states; every affected path has self-contained integration coverage and `yarn verify` passes. *Evidence:* phases 1–3 change texts only and phase 4 adds one `CrudForm` select to two existing forms; each phase PR (#1681, #1684, #1685, #1742) merged after the required checks passed (`yarn verify`, integration tests, `browser-smoke`), with TEST-SV03…SV10 as their integration coverage.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md`, `.ai/guides/spec-delivery.md`, `SPEC-000-template.md`, `om-spec-writing`; D-065, D-031 §2 glossary, any-discipline spec |
| Data models, APIs, events, UI, and tests are internally consistent | pass | traceability rows REQ-SV01…SV12 |
| Every workflow completes end to end without a catch-all integration phase | pass | J-SV01…J-SV04 map to phases 1–4 |
| Platform-native reuse and extension points were chosen before custom code | pass | translator fallback, notification keys, glossary check, discipline templates |
| UI contracts identify references, canonical components, and theme/state coverage | pass | *UI and Interaction Contracts*; phase 4 reuses the section form's discipline select |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | *Implementation Phases* |

Verdict: `Implemented — phases 1–4 merged (#1681, #1684, #1685, #1742); every acceptance criterion met with evidence (close-out #1765, 2026-12-20); no open question remains (defaults applied on #1649 2026-12-16; Q-SV09 and Q-SV11 approved by the owner on #1649 2026-12-18).`

## Inventory

Keys whose Polish value contains "trener" or "zawodni…", on `ac4685cd1` (2026-12-16). The check's English match ("coach", "player" as whole words) adds 87 more club-facing keys (273 in total), mostly the glossary rule 2 labels whose Polish value already says "prowadzący": their Polish variants repeat the base text and only English changes. The check prints the final list. "Screen" includes errors shown on screens. Phase 1 counts only the modules it covers; the exact key list is what `check-glossary.mjs` prints, so this table sizes the work and is not a list to keep in sync.

| Module | Keys | Screens | Errors | E-mails | Notifications / push | Public page | Audit (stays) | Variants written / messages wired |
|---|---|---|---|---|---|---|---|---|
| `activities` | 54 | 34 | 10 | 1 | 6 | — | 3 | 1 / 3 |
| `club_core` | 34 | 26 | 4 | 2 | — | 2 | — | 2 / 3 |
| `people` | 27 | 24 | — | 2 | — | 1 | — | 2 / 3 |
| `payments` | 15 | 11 | 1 | 3 | — | — | — | 2 / 3 |
| `groups` | 13 | 13 | — | — | — | — | — | 1 |
| `open_events` | 13 | 8 | 3 | — | — | 2 | — | 2 / 3 |
| `communication` | 10 | 9 | — | — | — | — | 1 | 2 |
| `training` | 7 | 7 | — | — | — | — | — | 2 |
| `duties` | 4 | 4 | — | — | — | — | — | 2 |
| `enrolment` | 3 | 3 | — | — | — | — | — | 2 |
| `account_links` | 2 | 2 | — | — | — | — | — | 2 |
| `facilities` | 2 | 2 | — | — | — | — | — | 2 |
| `lifts` | 1 | 1 | — | — | — | — | — | 2 |
| `web_push` | 1 | — | — | — | 1 | — | — | 2 / 3 |
| `pilot_register` (stays, operator) | 9 | 8 | 1 | — | — | — | — | — |
| **Total** | **195** (186 club-facing) | | | | | | | |

- 18 of the screen keys are the member context labels `<module>.…nav.contextCoach` and `contextCoachCoordinator`, repeated in nine modules; they follow the person rule (REQ-SV04).
- No PDF built by Vereino names these roles today (contract attachments are uploaded files). A later PDF uses `club_core.vocabulary` like an e-mail.
- Related words, counted for Q-SV03 and not varied by this spec: "trening" 89 values (38 in `enrolment`, mostly the trial session), "drużyn…" 86, "uczestni…" 67 (already neutral), "mecz" 29.

## Open Questions

Every question has a recommended default; "accept the defaults" is a valid answer. Q-SV09…Q-SV11 are **Ask First** items and need the owner's explicit yes.

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-SV01 | Are the three wordings right: football "trener / zawodnik", swimming "instruktor / uczestnik", other "prowadzący / uczestnik"; English "coach / player", "instructor / participant" for both others? | Władek Kuć | phases 1, 2, 3 | applied 2026-12-16 on #1649 (`## Default applied`) — recommended: yes, as proposed in D-065; a later discipline (for example martial arts, "instruktor") picks one of the three |
| Q-SV02 | What do club-wide screens say when sections differ: the neutral "prowadzący / uczestnik", today's "trener / zawodnik", or the wording of the largest section? | Władek Kuć | phase 2 | applied 2026-12-16 on #1649 (`## Default applied`) — recommended: the neutral wording (DD-SV03); it is stable and fits every section; phase 4 lets a club choose |
| Q-SV03 | Should other words vary too: "trening" vs "zajęcia", "drużyna", "mecz", "koordynator"? | Władek Kuć | no | applied 2026-12-16 on #1649 (`## Default applied`) — recommended: not in this spec. Group kinds and activity types already have their own labels; "koordynator" fits every discipline. Revisit with D-065's review after the first non-football month |
| Q-SV04 | May a club type its own words instead of picking one of the three wordings? | Władek Kuć | no | applied 2026-12-16 on #1649 (`## Default applied`) — recommended: no; Polish needs every case and plural form, and the sentences would not agree. Add a fourth wording by PR on request |
| Q-SV05 | Feminine forms per person ("trenerka", "instruktorka", "prowadząca") where a text names one person? | Władek Kuć | no | applied 2026-12-16 on #1649 (`## Default applied`) — recommended: not now; texts keep today's generic forms, and sentences about one person show the person's name. It needs a per-person grammatical gender that Vereino does not store |
| Q-SV06 | A person who coaches in sections with different words: should the member context say the neutral "jako prowadzący" or list both ("jako trener i instruktor")? | Władek Kuć | phase 2 | applied 2026-12-16 on #1649 (`## Default applied`) — recommended: the club's vocabulary (REQ-SV04), which is neutral in a mixed club; one short label fits the switcher at 375 px |
| Q-SV07 | Should texts about a club event with parts in several sections use the club's words? | Władek Kuć | phase 3 | applied 2026-12-16 on #1649 (`## Default applied`) — recommended: yes; a part held by one section uses that section's words |
| Q-SV08 | Should CSV export headers and the PZPN/SZSP texts stay in football words? | Władek Kuć | no | applied 2026-12-16 on #1649 (`## Default applied`) — recommended: yes (DD-SV07, DD-SV08); PZPN and SZSP are football-only, and headers are file contracts |
| Q-SV09 | **Ask First (migrations, phase 4):** approve two additive nullable columns, `club_core_sections.vocabulary` and `club_core_club_settings.club_vocabulary`, with no backfill? | Władek Kuć | phase 4 | approved 2026-12-18 on #1649 (`## Owner decision`) — as specified; nothing changes until a club sets them; phases 1–3 need no migration |
| Q-SV10 | **Ask First (contracts, phase 1):** approve the new route `GET /api/club_core/vocabulary`, the DI services `club_core.vocabulary` and `groups.personSections` (optional), the new `@vereino/core` and `@vereino/ui` exports, the required template field `vocabulary` (an exported type change; every in-repo template and fixture is updated in the same PR), and variant keys `<key>__<vocabulary>` as a catalogue convention? | Władek Kuć | phases 1, 2, 3 | applied 2026-12-16 on #1649 (`## Default applied`) — approved as specified; all additive; no existing response, event or code changes |
| Q-SV11 | **Ask First (contracts, phase 4):** approve the optional `vocabulary` and `clubVocabulary` fields on the section and settings updates and responses, and the error codes `section_vocabulary_unknown`, `club_vocabulary_unknown`? | Władek Kuć | phase 4 | approved 2026-12-18 on #1649 (`## Owner decision`) — as specified; additive; every in-repo reader updated in the same PR |
| Q-SV12 | One spec with four phases, or a separate spec for the club override (phase 4)? | Władek Kuć | no | applied 2026-12-16 on #1649 (`## Default applied`) — recommended: one spec as #1653 asks; phase 4 needs phase 2 and is independent of phase 3 |

No new module and no new dependency is proposed.

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-16-vereino-section-vocabulary-for-roles/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row), so parallel PRs never conflict here; `cat .ai/specs/changelog/2026-12-16-vereino-section-vocabulary-for-roles/*.md` lists them in date order. Never add rows to this section; the first entry is `2026-12-16-initial-draft.md` holding `| 2026-12-16 | Initial draft |`.
