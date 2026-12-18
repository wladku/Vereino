# Vereino — participation declarations confirmed in the app (E49, D-066)

**Date**: 2026-12-16
**Status**: Implemented — phases 1–3 on `main` (#1704, #1716, #1699), AC-PD01…AC-PD12 met; production enablement waits for the lawyer's answers L1, L3 and L4 (Q-PD01, Q-PD02, Q-PD11); approved by the owner on #1650 (decision sheet of 2026-12-17, Q-PD15); spec story #1654, epic E49 #1650, decision D-066.

> Use `om-spec-writing` for every new application, multi-module feature, or other non-trivial business slice. Keep every section below; write `N/A — {reason}` when a section does not apply. Change the status to `Ready for implementation` only after every blocking open question is resolved and the traceability table covers every requirement.

## TLDR

D-066 (owner, 2026-12-16) moves the club's paper declarations into the app. This spec designs that.

- **What is built:** **club documents**, such as a membership declaration, the rules of a section or a declaration of participation for a term.
  - Each document is a versioned text that applies to the club, to one section or to one group.
  - A guardian confirms a document for a child from the phone (D-029). An adult member confirms it for themself.
  - Vereino keeps an append-only **confirmation**: which version, for which person, who confirmed and when.
- **What staff get:**
  - a list of who has not confirmed, per document, section and group;
  - a reminder button;
  - a printable confirmation.
- **A new version asks again**, unless the club marks it as a correction that keeps the old confirmations.
- **Effects:** in v1 a missing confirmation is shown only. It never blocks sign-up, attendance or payment (Q-PD07).
- **What is reused:**
  - the append-only pattern and the wording hash of the consent log (`people_consent_events`, `AppendOnlyEntityBase`);
  - guardianships and the age rules (`people`);
  - rosters (`groups`);
  - the Today page spots, foundation dispatches (in-app and e-mail) and web push `reminders` (D-053);
  - the print-to-PDF pages (`training` outline print);
  - the person data export, departure and club data contributors;
  - the "All clubs" contributor (D-054);
  - the D-041 sign-up form (phase 3).
- **What is new:** one module `club_documents` with three tables in phase 1 and a fourth in phase 3. This is Ask First, Q-PD15.
- **Naming:** in code the feature is "documents" and "confirmations", never "declarations". `declaration` already means the attendance declaration (D-006, D-022, `activities_attendances.declared`). Polish UI text says "Deklaracje i regulaminy".
- **Smallest coherent outcome (phase 1):**
  1. The club administrator publishes the rules of a section.
  2. A guardian sees "1 dokument do potwierdzenia" on Today, reads it on the phone and confirms it for two children in one tap.
  3. The administrator sees who in the section is still missing and prints one confirmation.

## Problem Statement

- **Today.** Clubs and class organisers collect paper declarations:
  - a membership declaration;
  - the rules of a section;
  - a participation declaration for a term.

  One paper goes from the organiser to the person who runs the classes, then to the venue staff, to the parents, and back (team note 2026-12-07, not public; D-066 *Context*). Papers get lost, nobody knows who has not returned one, and a changed rules text means a new round of paper.
- **What Vereino has.**
  - Eight club consent texts (`club_core_club_settings.consent_texts`, `club_core/lib/consent-texts.ts`):
    - a closed list of keys with at most 1000 characters each;
    - **no versions**: a change overwrites the text and sets `changedAt`;
    - no section or group scope.
  - An append-only consent log, `people_consent_events`. It holds a wording hash and the time of the wording, for four fixed kinds: `regulations`, `image`, `trips`, `medical`.
  - Acceptance timestamps without a version:
    - the club's `rules_url` link, accepted at sign-up (`enrolment_applications.rules_accepted_at`);
    - open-event rules (`open_events_entries.rules_accepted_at`);
    - place regulations (`facilities_rentals.regulations_accepted_at`).
- **What is missing.** Nothing lets a club publish several documents of its own with versions and per-section or per-group scope. Nothing asks for a new confirmation of a changed text, lists who is missing per group, or gives a guardian or staff a copy of what was confirmed.

## Overview and Success Measures

- **Primary outcome:** a pilot club collects one term's declarations without paper. Target: within four weeks of publishing a document, at least 80 % of the people it applies to have a current confirmation.
- **Leading indicators:**
  - confirmations per document per day after publishing;
  - share confirmed after 7 and 28 days;
  - reminders sent per document;
  - share confirmed by a guardian, by an adult member, at sign-up and recorded from paper by staff.
- **Baseline:** none today; no club keeps declarations in Vereino. The first value is the share at 28 days for the first published document (phase 1 records it).
- **Market / product reference:**
  - **Jackrabbit Class (class organisers)**, from its help pages "Editing a Policy" and "Legal Policies and the Parent Portal":
    - editing a policy that families have agreed to makes the edit the current version, expires the old one, and asks families to agree again at their next login;
    - an edit before anyone agreed does not ask again;
    - families who have not agreed see a "Policy Agreement Required" alert;
    - the family record keeps an agreement history with dates.
  - **TeamSnap (registration waivers):**
    - it calls its waivers "an acknowledgement" rather than an electronic signature;
    - it offers a typed name that must match the account;
    - it keeps who agreed, when, and the signature type;
    - it recommends an uploaded physical signature where a legally enforceable document is needed.
  - **Adopted:** a new version asks again; the club may mark a correction that does not ask again; a persistent alert until confirmed (Today card); an agreement history per person; an honest name ("confirmation", not "signature"); a way to record that a paper was received.
  - **Rejected for v1:** a typed-name signature and the upload of a scanned paper. A signed-in account plus the log identifies the person better than a typed name. Uploads of signed papers belong to the lawyer's answer on Q-PD01 (deferred, DD-PD09).

## Goals

- **REQ-PD01** — The club administrator keeps club documents in Vereino: kind, title, scope (club, section or group) and text, with numbered versions. A published version never changes.
- **REQ-PD02** — Publishing a new version asks everyone in scope again by default. The administrator may mark it as a correction that keeps the earlier confirmations valid, and must give a short reason.
- **REQ-PD03** — A guardian sees on Today and on the documents page which documents await confirmation for which wards. They read the text on the phone and confirm for one or several wards in one action. An adult member does the same for themself.
- **REQ-PD04** — Each confirmation records the document, version, version number, text hash, subject person, confirming person, their role, guardianship, channel, locale and time. Confirmations are append-only.
- **REQ-PD05** — Who may confirm:
  - for a person under 18, any one of their active guardians;
  - for an adult, the person themself;
  - a ward with an own account (from the club's `ownAccountMinAge`, 16 by default) reads the document but does not confirm instead of the guardian (Q-PD03).
- **REQ-PD06** — The club administrator, and the section coordinator for their sections and groups, see per document who in scope has no current confirmation, filtered by section and group, and remind them. A coach sees the same for their groups on the phone, read-only.
- **REQ-PD07** — Reminders reach the people who confirm: the guardians of a minor, the adult themself.
  - Channels: in the app, by e-mail and by push in category `reminders`.
  - Sent automatically once when a version that asks again is published, and from then only when staff press "Remind", at most once per 3 days per document and recipient.
- **REQ-PD08** — A guardian, an adult member and staff in scope open a **printable confirmation** (A4, print or save as PDF from the browser). It shows the club, the document, the version, the full text confirmed, the subject, who confirmed, their role, the time, the channel and a reference number.
- **REQ-PD09** — Staff record that a signed paper was received for a person, with the version and the date on the paper. This is channel `paper`, for people without an account and for the switch-over term.
- **REQ-PD10** — A missing confirmation is shown only. Sign-up acceptance, attendance, check-off and payments do not change (Q-PD07).
- **REQ-PD11** — The D-041 sign-up form shows the club- and section-scoped documents that ask for confirmation, with the existing rules link. Each document is one required question of the DD-J17 contract, with a link to its text. The applicant confirms them in the form. On acceptance the confirmations are recorded for the new person with channel `signup` and the time of the application (phase 3).
- **REQ-PD12** — Isolation and data handling:
  - confirmations and documents are rows of one club (D-034);
  - a guardian in two clubs confirms in each club separately, and "All clubs" lists per club only the count awaiting confirmation (D-054);
  - the person data export lists the person's confirmations;
  - departure keeps them; the person's erasure (the anonymisation of the retention sweep, Q-PD11) and club deletion delete them.
- **REQ-PD14** — Print a document version for a paper signature (owner addition to Q-PD01, 2026-12-17 on #1650). The club administrator, the treasurer and the section coordinator (for the documents of their sections and their groups) open a **printable document version** (A4, print or save as PDF from the browser) from the panel and from the phone. It shows the club, the document title and kind, the version number and its publish date, the full text, and blank lines for the name, the date and the signature, so a family can sign it on paper. It names no person and is no confirmation; staff later record the signed paper as channel `paper` (REQ-PD09). The treasurer reads and prints only.
- **REQ-PD13** — Every write is in the action log. Staff reads of a person's confirmation list are not logged separately: it is no special category data (contrast D-059).

## Non-goals

- Qualified electronic signatures, trusted profile (ePUAP / Profil Zaufany) signatures, signing services or a typed-name signature (D-066 *Not in scope*).
- Uploading scans of signed papers. Channel `paper` records the fact only (DD-PD09).
- Contracts between the club and its staff.
- Writing clubs' documents, or shipping template texts beyond one neutral sample per kind in the catalogs (Q-PD13).
- Blocking sign-up, attendance or payment when a confirmation is missing (Q-PD07).
- Merging the existing `regulations` consent, the `rules_url` link, place regulations or open-event rules into documents (Q-PD10). They stay as they are.
- Fill-in fields in a document (medical details, allergies, phone numbers). A document is read and confirmed, never filled in.
- Health or other special category data in a document's confirmation.

## Proposed Solution

A new module `club_documents` owns three tables:

- **documents:** what the club asks for, and where;
- **versions:** the frozen texts;
- **confirmations:** the append-only log.

Who must confirm is **computed at read time** from the roster:

- the participants with an active membership in the document's scope today;
- for a club-scoped document, the participants of any group of the club.

So joining or leaving a group needs no subscriber and no stored "request" rows. Each participant without a current confirmation is "missing".

Confirming and publishing are commands with the action log. Reminders go through `foundation` dispatches, as medical reminders do (`people/services/medical-reminders.ts`). The guardian's pages are member pages under `/club`. The administrator's editor is a `/backend` page (`CrudForm`, `DataTable`), because the administrator works in the panel (D-029). Coaches and coordinators read status on the phone.

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| DD-PD01 A new module `club_documents` (Q-PD15) | documents, versions and confirmations are one invariant, with no transaction shared with another module; `people` is already the largest module | add the tables to `people` next to the consent log | it would grow `people` with club-authored content and an editor; `club_core` holds settings, not per-person logs |
| DD-PD02 Separate from `people_consent_events`; the same pattern (append-only, wording hash, locale) | consent kinds are a closed list of four with withdrawal semantics (GDPR Art. 7); documents are club-defined, versioned and scoped, and are confirmed, not withdrawn | new consent kinds per document | kinds are a closed `CONSENT_KINDS` list in code; a document id is not a kind; withdrawal has no meaning for the rules of a section |
| DD-PD03 "Who must confirm" is computed from the roster at read time | membership changes need no subscriber or backfill; a new member is missing at once; a leaver stops being missing | store a request row per person at publish | needs subscribers on every membership event and a backfill; drifts |
| DD-PD04 A published version is immutable; corrections are new versions with `asks_again = false` and a reason | proof of what exactly was confirmed (hash + full text kept); Jackrabbit's model | edit in place with a "minor edit" flag | the printable confirmation must show the exact confirmed text |
| DD-PD05 Current confirmation = any eligible confirmation of a version at or after the latest version with `asks_again = true` | one rule for corrections and new versions; a correction keeps people confirmed | per-version required flag per person | more state, same result |
| DD-PD06 One guardian is enough for a minor (Q-PD02) | the club needs one answer; either parent acts in ordinary matters; the second guardian sees it is done | both guardians must confirm | doubles the work of every family; ⚠ the lawyer confirms the default (L3) |
| DD-PD07 A term is a document with optional dates `valid_from` / `valid_until`; the next term is a copy | no season concept is needed; "Copy for the next term" is one action; renewal per term is explicit (Q-PD06) | automatic expiry of confirmations per season | Vereino has no season entity; hidden expiry would surprise families |
| DD-PD08 Text only in v1, at most 20 000 characters with paragraphs and simple lists (rendered as plain text blocks, no HTML), in the club's language | the text is hashed, printed and shown at 375 px; the same limit as place regulations | an uploaded PDF per version | a PDF cannot be read well on the phone, needs `attachments` retention, and the printable confirmation could not show the text (Q-PD08) |
| DD-PD09 Channel `paper` records that a paper was received; no scan upload | the switch-over term and people without accounts need it; a scan adds document storage and retention | upload the scan | deferred to the lawyer's answer on Q-PD01 |
| DD-PD10 Show only, no blocking (Q-PD07) | the least surprising first step; blocking sign-up or attendance changes other modules' contracts | block sign-up acceptance or check-off | ask again after the first term (D-066 *Revisit*) |
| DD-PD11 Printable HTML page, print or save as PDF in the browser; no PDF dependency | the same as `training/components/club/OutlinePrintPage.tsx` and the start-list print; no new dependency (Ask First avoided) | a server PDF library | a new dependency; fonts and Polish characters; little gain |
| DD-PD12 Automatic reminder once at publish; later only staff "Remind", rate-limited; no daily club job | fewer messages; no new club job key (`ISSUE-629` unchanged); the Today card stays until confirmed | weekly automatic reminders | message fatigue; a new club job; can be added after the first term (Q-PD05) |
| DD-PD13 Only the club administrator edits and publishes (panel); the coordinator reminds and records paper for their sections (Q-PD04) | long texts are edited at a desk (D-029); publishing asks a whole club again | coordinators publish section documents | can be granted later without a contract change |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| **Document** (*dokument*; UI group "Deklaracje i regulaminy") | something the club asks people to confirm. **Kind** is one of `membership` (*deklaracja członkowska*), `rules` (*regulamin*), `term_participation` (*deklaracja uczestnictwa*), `other`. Fields: title (1–120), scope, optional `valid_from` / `valid_until`, status, current version | `club_documents_documents` | 422 `club_documents_invalid` |
| **Kind has no own rules** | the kind labels and filters only. The confirmers, reminders and effects are the same for every kind (Q-PD09) | — | — |
| **Scope** | `club` (all participants of the club), `section` (`section_id`), `group` (`group_id`). Ids are read in the caller's scope | document row | 404 unknown section or group; 422 when the ids do not match the scope kind |
| **Status** | `draft` (no version published yet; editable; not shown to members) → `published` → `archived` (no longer asks; confirmations and versions kept; read-only for members who confirmed). `archived` → `published` restores it | document row | 409 `club_documents_wrong_status` |
| **Version** | number 1, 2, … per document; `body` (≤ 20 000 characters after trimming), `body_sha256` over the exact body, `asks_again`, `change_reason` (required when `asks_again = false`, ≤ 200), `published_at`, `published_by_person_id`. Immutable after insert | `club_documents_versions` | append-only guard refuses update or delete |
| **Draft text** | the next version's body is edited on the document (`draft_body`) and becomes a version only on **Publish** | document row | 409 stale `updatedAt` |
| **In scope (who must confirm)** | a person with a `participant` membership in a group of the scope, active today (`groups` roster read). Staff roles and guardians themselves are not in scope as subjects. Members of the association who are in no group (board, supporting members) are not in scope in v1 (Q-PD16) | `groups` memberships | a person leaving the group drops from the list at once |
| **Confirmer** | for a subject who holds their own consents today (`holdsOwnConsents`: 18 or older): the subject themself; otherwise (under 18, **or no birth date recorded**, as `holdsOwnConsents` returns false for a null birth date): any guardian with an active guardianship (`people.personDirectory.activeGuardians`). Staff only through channel `paper` | `people` guardianships and birth date | 403 `club_documents_not_confirmer` |
| **No confirmer** | a subject in scope whose confirmer rule finds nobody: no birth date (or under 18) and no active guardian. Status `no_confirmer` instead of `missing`. Staff see "brak osoby, która może potwierdzić" (no one who may confirm) and may record paper only; no reminder is sent | computed | — |
| **Confirmation** | one append-only row: document, version, version number, `body_sha256`, subject, the person whose confirmation it is (`by_person_id`: the guardian or the adult, also for `paper`, where it may be null when the paper names nobody known), `recorded_by_person_id` (the staff member for `paper`, else equal to `by_person_id`), `by_role` (`guardian`, `self`), guardianship, `channel` (`app`, `signup`, `paper`), `confirmed_at` (for `paper` the date on the paper; for `signup` the application time), `recorded_at`, locale | `club_documents_confirmations` | duplicate (same version, subject, `by_person_id` and channel) → 200 with the existing row, idempotent |
| **Current** | let V* be the highest published version with `asks_again = true` (version 1 always asks). A subject is **confirmed** when a confirmation of a version with number ≥ V* exists by anyone who was a confirmer at that time; otherwise **missing** (or **no confirmer**). A document asks from its publish date; `valid_from` is shown to members but does not delay asking, so an early confirmation counts. A document past `valid_until` asks nobody | computed (`lib/status.ts`) | — |
| **Coming of age** | a guardian's confirmation stays current after the subject turns 18 until a new version asks again (Q-PD03) | computed | — |
| **Reminder** | a dispatch to each confirmer of each missing subject; at most one per document and recipient within any 3 days, counting the automatic one at publish (idempotency keys, see *Events*; Q-PD05) | `foundation_dispatches` | 429 `club_documents_reminder_too_soon` with the next allowed time |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Guardian | read the published documents that apply to a ward; confirm for wards; read and print the wards' confirmations | active guardianship (`personScope` grant `guardian`) | `club_documents.confirm` (new; default for the member role) |
| Adult member | the same for themself | own person, 18 or older today (grant `self`) | `club_documents.confirm` |
| Ward with an own account (16–17) | read the documents that apply to them and their own confirmations; no confirm (Q-PD03) | own person | `club_documents.confirm` (the command refuses a minor subject confirming for themself) |
| Coach / instructor | read status (confirmed or missing, with the date) for participants of the groups they coach; read the text | `groups.membershipContribution.coachedGroupIds` | `club_documents.status` (new; coach role) |
| Section coordinator | the coach's view for their sections' groups; **Remind**; record a paper confirmation; print confirmations; print a blank version of their sections' documents (REQ-PD14, phase 2) | coordinator's sections | `club_documents.status` + `club_documents.remind` (new; coordinator role) |
| Club administrator | everything: create, edit drafts, publish, archive, copy; status, remind, paper, print for the whole club; print a blank document version (REQ-PD14) | the club | `club_documents.manage` (new; club admin role) |
| Treasurer | read the club's published documents and print a blank document version (REQ-PD14), nothing else (phase 2, on the phone) | the club (`treasurer` grant) | `club_documents.confirm` (held through `member`) + the `treasurer` record grant |
| Facility operator, other guardians and members | nothing beyond their own confirmations | — | — |

Scope is the session's tenant and organization. Every id in a payload (document, version, person, section, group) is read in that scope; a club B id answers 404 like an unknown id (D-034, D-024). No system-scope read is added. Record grants come from `personScope` and `authorizeScoped` (`foundation/services/authorize-scoped.ts`), never role names. The new features join the default role features in `club_documents/setup.ts` (Q-PD15).

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Documents, versions, confirmations | app-own | `club_documents` (new) | own entities, commands, routes | DD-PD01 |
| Append-only guard | reuse | `@vereino/db` (`AppendOnlyEntityBase`, `packages/db/src/append-only-entity.ts`) and `foundation` (`services/append-only-guard.ts`) | base class + guard | as `people_consent_events` |
| Guardians, ages, own-account age | reuse | `people` | existing DI services (`people.personDirectory.activeGuardians`, birth date, `holdsOwnConsents`) and `personScope` | as `activities` uses them |
| Rosters, coach groups | reuse | `groups` | `groups.membershipContribution.coachedGroupIds`, roster read service | DD-PD03 |
| Sections, club name, `ownAccountMinAge` | reuse | `club_core` | existing settings and section reads | — |
| Reminders | reuse | `foundation` dispatches (`foundationDispatch.enqueue`, in-app and e-mail); `web_push` | new notification types; allow-list entries in `web_push/lib/categories.ts`, category `reminders` | as medical reminders (`people/services/medical-reminders.ts`) |
| Today card | extend | `people` Today page | widget on spot `vereino:club:today:sections` from `club_documents/widgets/injection-table.ts` | feature-check before the first read (AGENTS.md `/club` spot rule) |
| Print | reuse pattern | `training` outline print page | own page `/club/documents/confirmations/[id]/print` | DD-PD11 |
| Person data export | extend | `people` | contributor `people.dataExport.club_documents` | REQ-PD12 |
| Departure, erasure | extend | `people` | contributor `people.departure.club_documents` (`people/services/departure.ts` contract): `preview` counts the person's confirmations; `apply`, `undo` and `afterCommit` do nothing (confirmations stay after leaving); `hasHistory` returns false, so a person created by mistake can still be deleted; `erase` deletes the rows whose subject is the person (`nativeDelete`, as `people/services/erasure.ts` does for consent events). Rows where an erased person is only the confirmer stay, and show "opiekun (dane usunięte)" (guardian, data deleted) | REQ-PD12 |
| Ward and profile pages | extend | `people` | existing spot `vereino:club:profile:sections` (own profile); **new spot** `vereino:club:ward:sections` on `people/components/club/ClubWardPage.tsx` (context `{ personId }`), in phase 1 | the existing `vereino:club:ward:groups` is for groups only |
| Club export and deletion | extend | `foundation` club data | `club_documents/lib/club-tables.ts` + `registerClubDataContributor` | AGENTS.md rule for new tables |
| Group page link | extend | `groups` | widget on the existing spot `vereino:club:group:actions` (`groups/components/club/ClubGroupPage.tsx`), linking to `/club/documents/status?groupId=`; the group page has no tab spot, so like D-059's absences link (`activities/widgets/injection/club-group-absences`) | phase 2 |
| "All clubs" | extend (closed list) | `account_links` | `account_links/lib/all-clubs.ts` fixes `ALL_CLUBS_MODULES` and `ACTION_KINDS`; phase 2 adds `club_documents` to the list and a kind `documents_unconfirmed` (with its pl/en words), then registers `account_links.allClubs.club_documents` | REQ-PD12, phase 2 |
| Sign-up | extend | `enrolment` | the existing DD-J17 contract `enrolment.questions.club_documents` (`enrolment/services/questions.ts`): `questions` (one required `yes_no` per document, label with the title, the optional question field `link` to its public text and `mustAgree`, so only "yes" answers it — both additive optional fields of the DD-J17 question, #1699), `store` (the ticked versions, in `club_documents_signup_answers`), `answers` (the review page), `clear` (anonymisation and deletion of the application); plus **one new optional method** `accepted(em, subject, persons)` that `enrolment.applications.accept` calls inside its transaction with the created or reused subject and guardian person ids | phase 3; the new method is additive (Q-PD15) |

## Architecture and Data Flow

```text
admin (panel) -> /backend/club/documents -> PUT draft, POST publish -> club_documents.documents.publish
                 -> club_documents_versions (insert, immutable)
                 -> event club_documents.version.published (ids only)
                     -> subscriber remind-on-publish (asks_again only) -> foundation dispatch (in-app, e-mail) -> web push 'reminders'
guardian (phone) -> Today card / /club/documents -> GET /api/club_documents/me/pending
                 -> /club/documents/[id] -> POST /api/club_documents/documents/{id}/confirmations
                 -> club_documents.confirmations.confirm -> club_documents_confirmations (append-only)
                 -> event club_documents.confirmation.recorded (ids only)
coach / coordinator (phone) -> /club/groups/[id] link "Dokumenty" (spot vereino:club:group:actions) -> /club/documents/status?groupId= -> GET /api/club_documents/status?groupId=
admin / coordinator -> POST /api/club_documents/documents/{id}/reminders -> foundation dispatch
anyone allowed -> /club/documents/confirmations/[id]/print -> GET /api/club_documents/confirmations/{id}
enrolment (phase 3) -> enrolment.questions.club_documents: questions / store (club_documents_signup_answers) / clear
                    -> accept (same transaction) -> accepted(...) -> confirmations with channel signup
```

- **Module boundaries:**
  - `club_documents` reads `people`, `groups` and `club_core` only through their DI services and stores scalar ids.
  - `enrolment` reaches `club_documents` only through its existing DD-J17 contributor contract, plus one new optional method. Without the module, the form shows no documents and acceptance records nothing.
  - No cross-module ORM relation.
- **Extension points:**
  - the Today spot `vereino:club:today:sections`;
  - the group page spot `vereino:club:group:actions`;
  - the profile spot `vereino:club:profile:sections`, and the new ward spot `vereino:club:ward:sections`;
  - the data export, departure, club tables and "All clubs" contributors (the last needs the closed list in `account_links` extended);
  - the `enrolment.questions` contract;
  - the web push allow-list.
- **Alternatives considered:**
  - new consent kinds (DD-PD02);
  - stored request rows (DD-PD03);
  - a server PDF (DD-PD11).
- **Compatibility:** everything is new except these additive changes:
  - the DD-J17 contributor contract gains an optional method `accepted` (phase 3). Existing contributors don't implement it; the public form and the application body are unchanged, because documents arrive as ordinary contributed questions;
  - `ALL_CLUBS_MODULES` and `ACTION_KINDS` gain one value each (phase 2);
  - `people` gains the spot `vereino:club:ward:sections`;
  - the web push allow-list gains an entry;
  - the person data export gains a part;
  - the default role features gain the new feature ids.

  Under `BACKWARD_COMPATIBILITY.md` all are additive.

## User Journeys

### Journey J-PD01 — The administrator publishes section rules (panel)

1. The administrator opens **Klub → Deklaracje i regulaminy** (`/backend/club/documents`) and chooses **Nowy dokument**.
2. They pick kind "Regulamin", scope "Sekcja: Pływanie", type the title and text, and save a draft. Members see nothing yet.
3. **Publikuj** shows "Opublikowanie poprosi 34 osoby o potwierdzenie (52 opiekunów i 3 dorosłych)" and asks to confirm.
4. On confirm, version 1 is published and the people who confirm are reminded once (in the app, by e-mail and by push).
5. Failures:
   - a stale draft (another tab saved it) → 409 with reload;
   - an empty body → 422 at the field;
   - a section of another club → 404.

### Journey J-PD02 — A guardian confirms for two children (phone, 375 px)

1. Today shows a card "2 dokumenty do potwierdzenia". A tap opens `/club/documents`, listing each document with the children it awaits.
2. The guardian opens "Regulamin sekcji Pływanie" and reads the text (title, version, date, scrollable body).
3. At the bottom, checkboxes name both children, both ticked, and a button **Potwierdzam, że zapoznałem/zapoznałam się z treścią** (exact wording in the catalogs).
4. The button records one confirmation per child. The card disappears and the page shows "Potwierdzone 16.12.2026, 18:04" with **Pobierz potwierdzenie**.
5. The second guardian later sees the document as confirmed, with the name of the guardian who confirmed.
6. Failures:
   - a version published while the page was open → 409 `club_documents_version_changed`, and the page reloads the new text;
   - a child no longer in scope → that child is skipped and reported;
   - no network → the error state with retry.

### Journey J-PD03 — An adult member confirms for themself

The same as J-PD02 for an adult's own person, from Today or the profile.

### Journey J-PD04 — The coordinator sees who is missing and reminds (phone)

1. On `/club/groups/[id]` the coordinator taps **Dokumenty** (a link in the group actions). The status page `/club/documents/status?groupId=` shows "28/34 potwierdzonych" for each document, with the names of those missing.
2. **Przypomnij** sends a reminder to the confirmers of the six missing people. The button then shows "Można ponownie przypomnieć od 19.12".
3. For a family that brought paper, **Zapisz papierową** records a `paper` confirmation with the date on the paper.
4. A coach sees the same list read-only, without the buttons.

### Journey J-PD05 — A new version asks again

1. The administrator edits the draft of the next version and publishes it, with **Poproś o ponowne potwierdzenie** on by default.
2. Everyone becomes missing and is reminded once. Each confirmation of version 1 stays in the history.
3. If the administrator turns the switch off and gives a reason ("poprawka literówki"), nobody is asked again. Members see "Wersja 2 (poprawka)" with the reason.

### Journey J-PD06 — Download

From the document page, the person's history (`/club/wards/[personId]` section "Dokumenty") or the staff list, **Pobierz potwierdzenie** opens the print page. The browser prints it or saves it as PDF.

### Journey J-PD07 — A new term (phase 2)

The administrator uses **Kopiuj na kolejny okres** on "Deklaracja uczestnictwa 2026/27". This creates a draft with the same scope and text and new dates. When it is published, everyone in scope is asked. The old document passes its `valid_until` and stops asking.

### Journey J-PD08 — Sign-up (phase 3)

The D-041 form shows, among its contributed questions, one required yes/no question per published club- or section-scoped document that applies: "Zapoznałem/zapoznałam się z: {title} (wersja N)". The hint links to the text. These sit next to the existing rules and information text. On acceptance the guardian's confirmations are recorded for the child with channel `signup`, and the child is not "missing".

## UI and Interaction Contracts

Member pages under `/club` are phone first (D-029), built with Tailwind and the `@vereino/ui` primitives. The administrator's editor is a `/backend` page with the platform `Page`, `DataTable` and `CrudForm`, as `/backend/club/settings` and the other club panel pages are.

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| `/backend/club/documents` | list documents (kind, title, scope, current version, status, confirmed/in scope); **Nowy dokument** | `GET /api/club_documents/documents` | `/backend/club/settings` group pages; panel `DataTable` lists of `club_core` | `Page`, `PageBody`, `DataTable` (filters kind, scope, status) | loading, empty ("Klub nie ma jeszcze dokumentów" + action), error, permission denied | REQ-PD01 |
| `/backend/club/documents/[id]` | phase 1: edit draft (kind, title, scope via section/group pickers, dates, text); **Publikuj** with count and "ask again" switch + reason; **Archiwizuj**, **Przywróć**; versions list; status table with filters section, group, state (confirmed / missing / no confirmer). Phase 2 adds **Kopiuj na kolejny okres**, **Przypomnij**, **Zapisz papierową** | `GET/PUT /documents/{id}`, `POST …/publish`, `…/archive`, `…/restore`, `GET /status`; phase 2: `…/copy`, `POST …/reminders`, `POST …/confirmations` (paper) | `club_core` section edit page (`CrudForm` + pickers) | `CrudForm`, section and group option sources of `club_core` and `groups`, `DataTable`, confirm dialog | validation, saving, conflict 409 → reload, publish confirmation, success | REQ-PD01, PD02, PD06, PD07, PD09 |
| Today card (spot `vereino:club:today:sections`) | "N dokumentów do potwierdzenia" → `/club/documents` | `GET /api/club_documents/me/pending` after `POST /api/auth/feature-check` for `club_documents.confirm` | `enrolment` applications tile on Today | `@vereino/ui` card | hidden when 0 or refused; error hidden silently (no toast) | REQ-PD03 |
| `/club/documents` | documents for me and my wards: awaiting first, then confirmed, then archived | `GET /api/club_documents/me/documents` | `/club/wards/[personId]` member pages | member shell, list rows, `Tag` status variants (`warning` awaiting, `success` confirmed; never `brand`) | loading, empty ("Klub nie prosi o żadne dokumenty"), error | REQ-PD03 |
| `/club/documents/[id]` | read the current version; choose wards; **Potwierdzam**; history; **Pobierz potwierdzenie** | `GET /api/club_documents/me/documents/{id}`; `POST /api/club_documents/documents/{id}/confirmations` | `training` outline read page (long text on the phone) | member shell, readable text block (max line length, 16 px), checkbox group with `FIELD_GROUP_ATTRIBUTE`, sticky action bar | loading, error, 409 new version → reload with notice, already confirmed, success | REQ-PD03, PD04, PD05 |
| `/club/wards/[personId]` (new spot `vereino:club:ward:sections`) and `/club/profile` (spot `vereino:club:profile:sections`), widget "Dokumenty" | the person's confirmations and missing documents | `GET /api/club_documents/me/documents?personId=` after the feature check | existing widgets on `vereino:club:profile:sections` | list rows | loading, empty, error; hidden when refused | REQ-PD08 |
| `/club/groups/[id]` link **Dokumenty** (widget on `vereino:club:group:actions`) → `/club/documents/status?groupId=` (phase 2) | per document confirmed count, missing names; **Przypomnij**, **Zapisz papierową** (coordinator); read-only for coach | `GET /api/club_documents/status?groupId=`; `POST …/reminders`; paper | `activities/widgets/injection/club-group-absences` (D-059 link on the same spot) and its target page | link widget (shown only after `POST /api/auth/feature-check` for `club_documents.status`); member page with list rows and a bottom sheet for the paper date | loading, empty, error, no access (link hidden; page read through `nullWhenForbidden`) | REQ-PD06, PD07, PD09 |
| `/club/documents/confirmations/[id]/print` | A4 confirmation | `GET /api/club_documents/confirmations/{id}` | `training/components/club/OutlinePrintPage.tsx` | print stylesheet, no app chrome when printing | loading, error, not found | REQ-PD08 |
| `/club/documents/versions/[id]/print` | A4 document version with blank lines for name, date and signature (REQ-PD14); opened from the panel editor's versions list (**Drukuj**, phase 1) and from the phone (phase 2) | `GET /api/club_documents/versions/{id}/print` | the confirmation print page above | the same print shell | loading, error, not found | REQ-PD14 |
| Sign-up form (phase 3) | one required yes/no contributed question per document; the hint links to the text | the existing form read and submit (`questions.club_documents.<key>`); the text from the public page `/p/[club]/documents/[versionId]` (Q-PD17) | `enrolment` apply page, contributed questions block | the form's existing contributed-question rendering | "no" or empty → the existing field error `questions.club_documents.<key>` | REQ-PD11 |

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Guardian / adult member | Today → card → document | Today card while anything awaits | Today → card → document → **Potwierdzam**: 3 taps |
| Coach | Groups → group → Dokumenty (link) | link on the group page | 3 taps |
| Coordinator | Groups → group → Dokumenty (link) → Przypomnij | link on the group page | 4 taps |
| Club administrator (panel) | Klub → Deklaracje i regulaminy | none | menu → document → status table |

| Surface / widget | Empty state guidance and action | Responsive behavior | Keyboard / focus behavior |
|---|---|---|---|
| Document page | — | one column at 375 px; the action bar stays visible at the bottom; text wraps, no horizontal scroll | focus starts on the title; the checkbox group and button are reachable after the text; the result is announced in `aria-live` |
| Group status page | "Wszyscy potwierdzili" per document | rows stack date under name | buttons in order, the paper sheet traps focus |
| Panel list | "Klub nie ma jeszcze dokumentów" + **Nowy dokument** | platform `DataTable` responsive | platform |

### `/club/documents/[id]` — Read and confirm (phone)

```text
┌───────────────────────────────────┐
│ ← Regulamin sekcji Pływanie       │
│ Wersja 2 · od 16.12.2026          │
│ Sekcja Pływanie                   │
├───────────────────────────────────┤
│ §1. Zajęcia odbywają się …        │
│ §2. Uczestnik przychodzi …        │
│ … (scroll)                        │
├───────────────────────────────────┤
│ Potwierdzam za:                   │
│ [x] Jan Kowalski                  │
│ [x] Ola Kowalska                  │
│ [ Potwierdzam, że zapoznałem/     │
│   zapoznałam się z treścią ]      │
└───────────────────────────────────┘
```

- **Behavior:**
  - The button is disabled until at least one ward is ticked.
  - Wards already confirmed show "Potwierdzone 12.12 przez Annę K." instead of a checkbox.
  - After success, the page shows the confirmation and the download link.
  - Members see no "scroll to the end" gate; the wording says "zapoznałem/zapoznałam się" (Q-PD12).
- **Localization:** `club_documents.*` in `i18n/en.json` and `i18n/pl.json`. Polish UI uses "prowadzący" in generic texts (glossary rules, `check-glossary.mjs`). The document body is the club's text and is never translated.
- **Design-system and theming:** semantic tokens; `Tag` status variants; light and dark checked; contrast of the long text.

### `/club/documents/confirmations/[id]/print` — Confirmation (A4)

```text
{Club name}                                     Nr potwierdzenia: 7F3A-91C2
Potwierdzenie zapoznania się z dokumentem
Dokument: Regulamin sekcji Pływanie (regulamin), wersja 2 z 16.12.2026
Dotyczy: Jan Kowalski, ur. 2015
Potwierdził(a): Anna Kowalska, opiekun, w aplikacji Vereino, 16.12.2026 18:04 (Europe/Warsaw)
Skrót treści (SHA-256): 4be1…9c0d
─── Treść dokumentu ───
{full body of version 2}
```

The print page shows the birth year, never the full birth date or PESEL. The reference number is the first 8 hex characters of the confirmation id, grouped.

## Data Models

All tables are new in `club_documents/data/entities.ts`: three in phase 1, plus `club_documents_signup_answers` in phase 3. Each joins `CLUB_DOCUMENTS_CLUB_TABLES` in `club_documents/lib/club-tables.ts`, registered with `registerClubDataContributor` in `di.ts`, in the same PR as its migration.

### `ClubDocument` / `club_documents_documents`

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `id` | uuid | primary key | no | immutable |
| `tenant_id` / `organization_id` | uuid | `(tenant_id, organization_id)`; `(organization_id, status)` | no | trusted context only |
| `kind` | text: `membership` / `rules` / `term_participation` / `other` | — | no | editable while `draft`; fixed after the first publish |
| `title` | text 1–120 | — | no | editable; a published title change takes effect at the next publish |
| `scope_kind` | text: `club` / `section` / `group` | `(organization_id, scope_kind, section_id, group_id)` | no | fixed after the first publish |
| `section_id`, `group_id` | uuid null (scalar ids) | as above | no | set per scope kind; a group's section is not stored |
| `valid_from`, `valid_until` | date null | — | no | `valid_until ≥ valid_from` |
| `status` | text: `draft` / `published` / `archived` | indexed | no | `lib/documents.ts` transitions |
| `current_version_id` | uuid null | — | no | set on publish |
| `draft_body` | text null, ≤ 20 000 | — | no (club text, not personal) | cleared on publish |
| `created_at`, `updated_at`, `deleted_at` | timestamps | — | no | `updated_at` is the optimistic-lock version; a document with confirmations is never deleted, only archived |

### `ClubDocumentVersion` / `club_documents_versions` (append-only)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `id`, `tenant_id`, `organization_id` | uuid | unique `(organization_id, document_id, number)` | no | — |
| `document_id` | uuid | indexed | no | — |
| `number` | int ≥ 1 | — | no | next number under a row lock on the document |
| `title` | text | — | no | snapshot of the title at publish |
| `body` | text ≤ 20 000 | — | no | immutable |
| `body_sha256` | char(64) | — | no | over the exact body |
| `asks_again` | boolean | — | no | true for number 1 |
| `change_reason` | text ≤ 200 null | — | no | required when `asks_again = false` |
| `published_at`, `published_by_person_id` | timestamp, uuid | — | no | — |

### `ClubDocumentConfirmation` / `club_documents_confirmations` (append-only)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `id`, `tenant_id`, `organization_id` | uuid | `(organization_id, document_id, subject_person_id, version_number)`; `(organization_id, subject_person_id)`; unique `(organization_id, version_id, subject_person_id, by_person_id, channel)` (nulls not distinct) | no | — |
| `document_id`, `version_id` | uuid | — | no | — |
| `version_number` | int | — | no | copy for the current-status query |
| `body_sha256` | char(64) | — | no | copy of the version's hash |
| `subject_person_id` | uuid (scalar, `people_persons`) | indexed | personal data (id) | — |
| `by_person_id` | uuid (scalar), null only for `paper` | — | personal data (id) | the guardian or the adult whose confirmation it is; for `paper`, the guardian named on the paper (picker of the subject's guardians), or null when it names nobody known |
| `recorded_by_person_id` | uuid (scalar) | — | personal data (id) | who entered it: the staff member for `paper`, otherwise `by_person_id` |
| `by_role` | text: `guardian` / `self` | — | no | null when `by_person_id` is null |
| `guardianship_id` | uuid null | — | no | for `guardian` |
| `channel` | text: `app` / `signup` / `paper` | — | no | — |
| `confirmed_at` | timestamp | — | no | `paper`: the date on the paper (not in the future, not before the version's publish date); `signup`: the application time |
| `recorded_at` | timestamp | — | no | now |
| `locale` | text(8) | — | no | the UI locale at confirming |
| `note` | text ≤ 200 null | — | **encrypted** (`club_documents/encryption.ts`) | only for `paper` ("paper in the section binder") |

### `ClubDocumentSignupAnswer` / `club_documents_signup_answers` (phase 3)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `id`, `tenant_id`, `organization_id` | uuid | unique `(organization_id, application_id, version_id)` | no | — |
| `application_id` | uuid (scalar, `enrolment_applications`) | indexed | no | written by `store`, deleted by `clear` (application anonymised or deleted, D-041 retention) |
| `document_id`, `version_id`, `body_sha256` | uuid, uuid, char(64) | — | no | the version shown in the form |
| `answered_at` | timestamp | — | no | the submit time |

Append-only rows are deleted only by the person's erasure (the anonymisation of the retention sweep) and by club deletion (`nativeDelete`), as for `people_consent_events`. No row stores the document text per person: the hash plus the version row is the proof. A version row is never deleted while a confirmation references it, except by club deletion.

## API, Command, and Error Contracts

All routes are custom guarded command routes in `club_documents/api/`, with per-method `metadata` and `openApi`. Scope comes from the session. Error codes live in `club_documents/lib/error-codes.ts` and are thrown from `api/errors.ts`. Lists answer `{ items, total, page, pageSize, totalPages }`. Every new route gets cross-club probes in `.ai/qa/tests/_fixtures/isolation/inventory/club_documents.json` and records in `seed-club_documents.ts`.

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| `GET` | `/api/club_documents/documents` | `club_documents.manage` | `status?`, `kind?`, `scopeKind?`, paging | list with `confirmedCount`, `inScopeCount` | 400 | REQ-PD01 |
| `POST` → `club_documents.documents.create` | `/api/club_documents/documents` | `club_documents.manage` | `kind`, `title`, `scopeKind`, `sectionId?`, `groupId?`, `validFrom?`, `validUntil?`, `draftBody?` | 201 `{ id }` | 404 section or group; 422 `club_documents_invalid` | REQ-PD01 |
| `GET` / `PUT` → `club_documents.documents.update` | `/api/club_documents/documents/{id}` | `club_documents.manage` | fields + `updatedAt` | 200 with versions | 409 stale; 409 `club_documents_wrong_status`; 422 | REQ-PD01 |
| `POST` → `club_documents.documents.publish` | `/api/club_documents/documents/{id}/publish` | `club_documents.manage` | `asksAgain` (default true), `changeReason?`, `updatedAt` | 200 `{ versionId, number, askedCount }`; event `club_documents.version.published` `{ documentId, versionId, asksAgain }` | 409 stale; 422 `club_documents_empty_body`, `…_reason_required` | REQ-PD01, PD02 |
| `GET` | `/api/club_documents/documents/{id}/publish-preview` | `club_documents.manage` | — | `{ inScope, confirmers }` | 404 | REQ-PD02 |
| `POST` → `…archive` / `…restore` / `…copy` | `/api/club_documents/documents/{id}/archive|restore|copy` | `club_documents.manage` | `updatedAt`; copy: `validFrom?`, `validUntil?`, `title?` | 200 / 201 `{ id }`; events `club_documents.document.archived|restored` | 409 | REQ-PD01 |
| `GET` | `/api/club_documents/status` | `club_documents.status` (record grant per group) or `manage` | `documentId?`, `sectionId?`, `groupId?`, `state?` (`missing`/`confirmed`), paging | rows `{ personId, displayName, groupName, state, confirmedAt?, confirmedByName?, channel?, versionNumber? }` | 400; groups outside the grant not listed; 404 unknown group | REQ-PD06 |
| `GET` (phase 2) | `/api/club_documents/groups/{id}/status` | `club_documents.status`; the group in the caller's reach (administrator: any; coordinator: their sections' groups; coach: their groups), else 404 | — | `{ group, today, canRemind, items: [{ id, kind, title, scopeKind, validFrom, validUntil, asking, currentVersion, counts, reminder, rows }] }`: the published documents covering the group, each with the group's participants (`state`, `confirmedAt`, `confirmedByName`, `channel`, `versionNumber`); with `canRemind` (coordinator or administrator holding `remind` or `manage`) also `reminder { recipients, available, nextAllowedOn }`, each open row's `confirmers` (the paper picker) and the `confirmationId` (print) | 404 `club_documents_scope_not_found` | REQ-PD06, PD07, PD09 |
| `GET` (phase 2) | `/api/club_documents/staff/documents` | `club_documents.confirm` + the `club_admin` or `treasurer` grant (every published document) or the `coordinator` grant (their sections' and their sections' groups' documents); anyone else: an empty list | — | list of `{ id, kind, title, scopeKind, scopeName, validFrom, validUntil, currentVersion }` | — | REQ-PD14 |
| `POST` → `club_documents.reminders.send` | `/api/club_documents/documents/{id}/reminders` | `club_documents.remind` or `manage` | `groupId?`, `personIds?` (missing only) | 202 `{ recipients, nextAllowedAt }` | 429 `club_documents_reminder_too_soon`; 404 | REQ-PD07 |
| `GET` | `/api/club_documents/me/pending` | `club_documents.confirm` | — | `{ count }` | — | REQ-PD03 |
| `GET` | `/api/club_documents/me/documents` (+ `/{id}`) | `club_documents.confirm` | `personId?` | documents that apply to me or my wards; per subject state; current version body on `/{id}` | 404 not applicable or other club | REQ-PD03 |
| `POST` → `club_documents.confirmations.confirm`; with `channel = paper` → `club_documents.confirmations.record_paper` (phase 2) | `/api/club_documents/documents/{id}/confirmations` | `club_documents.confirm` (guardian or self), or (phase 2) `club_documents.remind` / `manage` with `channel = paper` (the `club_admin` grant, or the `coordinator` grant of a section of the subject's group) | `versionId`, `subjectPersonIds[]` (1–10); paper: `confirmedOn`, `byPersonId?` (the guardian named on the paper, picker of the subject's guardians), `note?` | 201 `{ items: [{ subjectPersonId, confirmationId, created }] , skipped: [{ subjectPersonId, reason }] }`; event `club_documents.confirmation.recorded` per row | 409 `club_documents_version_changed` (not the current version); 403 `club_documents_not_confirmer`; 422 paper date | REQ-PD03–PD05, PD09 |
| `GET` | `/api/club_documents/confirmations/{id}` | confirm (own or ward) or status/manage in scope | — | the print payload (club, document, version body, subject name and birth year, confirmer, role, channel, times, hash, reference) | 404 | REQ-PD08 |
| `GET` | `/api/club_documents/versions/{id}/print` | phase 1: `club_documents.manage`; phase 2 adds `club_documents.confirm` with the `treasurer` grant (club-wide) or the `coordinator` grant of the document's section (a group document: the group's section) | — | `{ clubName, documentTitle, kind, scopeKind, scopeName, number, publishedAt, asksAgain, changeReason, body, bodySha256 }`; names no person | 404 unknown version, a draft or another club; 404 (not 403) outside the caller's grants | REQ-PD14 |
| `accepted(em, subject, persons)` of `enrolment.questions.club_documents` (no route, no command) | called by `enrolment.applications.accept` inside its transaction | the accepting command's scope | the application id; the created or reused subject and guardian person ids | reads the application's `club_documents_signup_answers` and writes rows with `channel = signup`, `confirmed_at` = `answered_at` | a version superseded since the application is still recorded (the confirmed text is proof). A failure rolls back the acceptance, as `store` does for submit. Acceptance is not undoable (DD-J10), so there is no reverse path | REQ-PD11 |
| `GET` | `/p/[club]/documents/[versionId]` (public page, phase 3) | none; the club from the page's slug through `clubCorePublicSite.clubFrame` (the D-024 slug lookup, as every public club page, which also gives the page header; a new caller, Q-PD15 and Q-PD17); data route `GET /api/club_documents/public/{clubSlug}/versions/{versionId}` | — | the title and body of a **published** version of a club- or section-scoped document that is not archived | 404 for anything else | REQ-PD11 |

Commands are in the action log, and payloads hold ids only (lesson `action-log-columns-encrypted-at-rest`).

- **Undo:** create, update, archive and restore are undoable. Publish and confirm write append-only rows and are **not undoable**: a mistaken version is corrected by the next version; a mistaken paper record is out of scope in v1 (it shows who recorded it).
- **Idempotency:** the `confirm` command is idempotent per (version, subject, `by_person_id`, channel).
- **Concurrency:**
  - Publishing takes a `FOR UPDATE` row lock on the document, so two parallel publishes produce one version and one 409.
  - Confirming takes a `FOR SHARE` lock on the document row and checks inside its transaction that `versionId` is still the current version. A confirm that read the old version therefore cannot commit after a new version is published; it answers 409 `club_documents_version_changed`.
- **Events** carry ids only.

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| `club_documents.version.published` (`asksAgain = true`) | `club_documents` | `subscribers/remind-on-publish.ts` | dispatch `club_documents.confirmation_requested` to every confirmer of every missing subject in scope (in the app, e-mail; push `reminders`) | post-commit; batch via `foundationDispatch`; same key namespace as below |
| `POST …/reminders` (phase 2) | `club_documents` | same template | dispatch to confirmers of missing subjects | one key namespace for both: `club_documents:remind:{documentId}:{recipientPersonId}:{date}` (club-time-zone date). Before sending, `foundationDispatch.existingKeys` is asked for the keys of the same day and the two days before; a recipient with any of them is skipped. This is a true rolling 3-day limit, including the reminder at publish, with no extra table (`lib/reminders.ts`). 429 `club_documents_reminder_too_soon` when every recipient was skipped, with the next allowed date |
| `club_documents.confirmation.recorded` | `club_documents` | none in v1 | — | available for later effects (Q-PD07) |
| `people.departure` | `people` | `people.departure.club_documents` | `preview` counts; `apply` keeps the rows (Q-PD11); `hasHistory` false | existing contract |
| person erasure (anonymisation by the retention sweep, or a data-subject erasure) | `people` | the same contributor's `erase` | delete the rows whose subject is the person; keep the rows where the person was only the confirmer | existing contract |
| `club_core delete-club` / `export-club` | `club_core` | club tables list | delete / export the module's tables | existing contract |
| Sign-up submit / acceptance / anonymisation (phase 3) | `enrolment` | `enrolment.questions.club_documents` `store` / `accepted` / `clear` | answers kept per application; confirmations with `channel = signup` at acceptance; answers cleared with the application | inside the application's transactions; nothing happens when the module is absent |

- **Notifications:**
  - New in-app type: `club_documents.confirmation_requested`.
  - New e-mail template: `club_documents.confirmation_requested`.
  - Push allow-list entry in `web_push/lib/categories.ts`, category `reminders`, no parameters. The lock-screen text is generic ("Klub prosi o potwierdzenie dokumentu"), with no child's name and no title (D-053).
  - The e-mail names the club, the document title and the first names of the wards, with a link to `/club/documents`.
- **No club job** (DD-PD12), so `SWEEP_SCHEDULES` and `CLUB_JOBS` in `ISSUE-629` do not change.

## Security, Privacy, and Compliance

- **Authorization:**
  - three new features plus the existing record grants (guardianship, self, coached groups, coordinator's sections);
  - never role names;
  - a coach sees status only for participants of groups they coach;
  - a coordinator sees and reminds only within their sections;
  - the print payload follows the same grants.
- **Tenant isolation:**
  - every read and write is scoped to the session's tenant and organization, and payload ids are read in scope;
  - a club B id answers 404 (`ISSUE-628` probes, inventory and seed);
  - "All clubs" (phase 2) shows only per-club counts computed in each club's scope, as that club's user.
- **Personal data:**
  - confirmations hold ids and times; names are read at display time;
  - the only free text is the paper note, encrypted;
  - documents are club texts, not personal data, but the form warns not to put personal data into a document's text;
  - no special category data.
- **Legal (⚠ batched lawyer list, not decided here; recommended working defaults in Open Questions):**
  - L1, Q-PD01: does a confirmation in the app (a signed-in account plus this log) replace a signed paper for each kind? In particular, does the club's statute (*statut*) require a written membership declaration?
    - Working default: treat an app confirmation as a confirmation in documentary form, adequate for rules and term participation.
    - A club whose statute requires a written membership declaration keeps paper and records it as `paper` (REQ-PD09).
  - L2, Q-PD01: when is a handwritten or qualified signature needed? The working default is never through Vereino (non-goal).
  - L3, Q-PD02: is one guardian's confirmation enough for a minor? The working default is yes.
  - L4, Q-PD11: how long are confirmations kept after a person leaves? The working default is the same as consent events, until the person's data is anonymised by the existing retention sweep (`docs/compliance/retention.md` R3, R25).
  - L5, Q-PD14: the legal basis and the information text for keeping confirmations. The working default is Art. 6(1)(b) and (c) or (f), mentioned in the club's existing information text.
  - Production enablement waits for L1, L3 and L4; building does not.
- **Abuse and failure modes:**
  - `subjectPersonIds` is capped at 10 per call;
  - the reminder rate limit stops message flooding;
  - a paper date cannot be in the future or before the version's publish date;
  - a confirmation of a superseded version returns 409, so nobody confirms text they did not see;
  - a document with confirmations cannot be deleted.

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-PD01 | integration (UI panel + API) | club, section with two groups, admin; one adult participant without a birth date and without a guardian | create a section rules draft, publish; open the status table | version 1 immutable (PUT on the version refused), `askedCount` equals in-scope participants; draft not visible to members before publish; 409 on stale `updatedAt`; status table counts match, the adult without a birth date shows "no confirmer" | REQ-PD01, PD06 |
| TEST-PD14 | integration (API) | as TEST-PD01, three guardians, one adult | publish version 1; publish a correction | one dispatch per confirmer (in-app and e-mail rows), push payload generic; no dispatch for the correction; nobody reminded for the "no confirmer" person | REQ-PD07 |
| TEST-PD15 | integration (API) | a confirm request reading version 1 | publish version 2 between the read and the confirm | the confirm answers 409 `club_documents_version_changed`; no row for version 1 | REQ-PD02 |
| TEST-PD02 | integration (UI, 375 px, pl and en) | guardian of two children in the section | Today card → document → confirm both | two confirmation rows (`guardian`, `app`, hash = version hash); card gone; second guardian sees "confirmed by"; no console errors, no 403/404 on Today | REQ-PD03, PD04, PD05 |
| TEST-PD03 | integration (API) | adult member; ward 16 with own account; guardian | adult confirms self; ward tries self; another guardian of a different child tries | adult row `self`; ward 403 `club_documents_not_confirmer`; foreign child 403/404 | REQ-PD05 |
| TEST-PD04 | integration (API) | version 1 confirmed by all | publish version 2 with ask again; then version 3 as a correction with a reason | after v2 everyone missing; after v3 v2-confirmers still confirmed; 422 without reason; confirm with v2 id after v3 → 409 `version_changed` | REQ-PD02 |
| TEST-PD05 | integration (UI, 375 px) | coach of group A, coordinator of the section, 3 missing, version published today | open the group page link and the status page as coach and as coordinator; remind; remind again | coach sees names, no buttons; the first "Remind" on the publish day → 429 (the publish reminder counts); with the clock 3 days later it sends dispatch rows to the guardians of missing people only; again the same day → 429; no 403/404 on the group page for a guardian | REQ-PD06, PD07 |
| TEST-PD06 | integration (API + UI) | confirmation exists | open the print page as guardian, as coordinator; as treasurer; open the document version print as the administrator (phase 1), as treasurer and coordinator (phase 2), and as a guardian | the confirmation page shows title, version, body, birth year only, confirmer, hash prefix; treasurer 403/404 on a confirmation; the version print shows title, version, date, body and the blank name, date and signature lines and names no person; a guardian 403/404 on the version print | REQ-PD08, PD14 |
| TEST-PD07 | integration (API) | coordinator, child without account | record a paper confirmation with a date and the guardian named; one naming nobody; future date | rows `paper` with `by_person_id` = guardian (or null) and `recorded_by_person_id` = coordinator, note encrypted; future date 422 | REQ-PD09 |
| TEST-PD08 | integration (API) | missing confirmations | sign-up acceptance, check-off, payment in the same club | all unchanged (no new error codes) | REQ-PD10 |
| TEST-PD09 | security (isolation) | clubs A and B | `ISSUE-628` probes every route with B ids; guardian of A reads B's document | 404 like unknown | REQ-PD12 |
| TEST-PD10 | integration (CLI / API) | person with confirmations; a guardian who confirmed for a ward | data export; departure; erasure of the ward; erasure of the guardian; `club_core export-club`, `delete-club`; delete a person created by mistake who has a confirmation | export lists confirmations with document title and version; departure keeps them; the ward's erasure deletes their rows; the guardian's erasure keeps the ward's rows, and the print shows "guardian (data deleted)"; club deletion leaves no rows; the mistaken person can be deleted | REQ-PD12 |
| TEST-PD11 | integration (API) | guardian linked to two clubs, pending in A | "All clubs" actions | A shows "1 document to confirm"; nothing of A in B | REQ-PD12 |
| TEST-PD12 | integration (API) | term document with `valid_until` yesterday; copy | copy and publish | old asks nobody; new asks everyone in scope | REQ-PD01 |
| TEST-PD13 | integration (UI public + API) | section accepting applications, club and section documents | open the document's public page; apply with the documents answered yes; accept; anonymise a second, rejected application | form lists one question per document; the public page shows a published version and 404s for a draft, an archived document or a group-scoped document; "no" → field error; on accept rows `signup` for the child by the guardian; the rejected application's answers are cleared | REQ-PD11 |

Unit tests (100 % lines, branches, functions) cover:

- `lib/status.ts`: current-version rule, coming of age, `valid_from` / `valid_until`, scope membership, "no confirmer";
- `lib/documents.ts`: transitions, validation, hash;
- `lib/confirmers.ts`: who may confirm, by age and guardianship;
- `lib/reminders.ts`: the 3-day window and dedupe keys;
- `lib/print.ts`: the reference number and birth year.

## Implementation Phases

### Phase 1 — Publish, confirm, see who is missing, print

- **Depends on:**
  - Q-PD15 (module, tables, migration, contracts) approved;
  - Q-PD02, Q-PD03, Q-PD04, Q-PD07, Q-PD08, Q-PD12 answered.
- **Outcome:** J-PD01, J-PD02, J-PD03, J-PD05 and J-PD06 work. The administrator sees missing people in the panel status table.
- **Why this order / value delivered:** paper stops for the first document, and the club sees who is missing.
- **Deliverables:**
  - the module, registered in `src/modules.ts` and `vereino-modules.json`;
  - entities and migration; encryption map; `lib/*` with unit tests; error codes;
  - commands create, update, publish, archive, restore, confirm (app);
  - routes;
  - the remind-on-publish subscriber, notification type, e-mail template and push allow-list entry;
  - panel pages (editor, publish, status table); the Today card; member pages; the confirmation print page;
  - the printable document version (REQ-PD14) for the club administrator: the route `GET /api/club_documents/versions/{id}/print` and the page `/club/documents/versions/[id]/print`, opened with **Drukuj** from the editor's versions list;
  - the ward and profile widgets, with the new spot `vereino:club:ward:sections` in `people`;
  - the club tables list, data export and departure contributors;
  - the isolation inventory and seed; features `confirm` and `manage` with role defaults; i18n en and pl.
- **Independent slices / estimated commits:**
  - (a) module, entities, migration, lib and unit tests;
  - (b) commands and routes;
  - (c) panel pages;
  - (d) member pages, Today card and print page;
  - (e) notifications;
  - (f) contributors and isolation.

  About 7 commits.
- **Requirements closed:** REQ-PD01 (without copy), REQ-PD02–REQ-PD05, REQ-PD08, REQ-PD10, REQ-PD12 (except "All clubs"), REQ-PD13. Partly closed: REQ-PD06 (the administrator's panel status table), REQ-PD07 (the reminder at publish) and REQ-PD14 (the administrator's print).
- **Tests:** TEST-PD01–TEST-PD04, TEST-PD06, TEST-PD08–TEST-PD10, TEST-PD14, TEST-PD15.
- **Validation:** `yarn generate`, `yarn db:generate` (reviewed; applied only through the release flow), `yarn verify`, and `yarn test:integration:vereino --filter` for each TEST id.
- **Exit gate:** J-PD02 at 375 px in pl and en, light and dark. The status table matches the confirmations. Isolation probes are green.

### Phase 2 — Staff on the phone, reminders, paper, terms, "All clubs"

- **Depends on:** the phase 1 exit gate; Q-PD05, Q-PD06 and Q-PD09 answered.
- **Outcome:** J-PD04 and J-PD07 work. A guardian in two clubs sees the counts in "All clubs".
- **Deliverables:**
  - the group page link widget (spot `vereino:club:group:actions`) and the status page `/club/documents/status`;
  - the remind command and route, in the panel and on the phone;
  - paper confirmations;
  - copy for the next term;
  - "All clubs": `club_documents` added to `ALL_CLUBS_MODULES`, the kind `documents_unconfirmed` to `ACTION_KINDS` (pl and en words in `account_links`), and the contributor;
  - the features `status` and `remind` with role defaults for coach and coordinator;
  - the printable document version on the phone (REQ-PD14): a staff documents list on `/club/documents` for the section coordinator (their sections' documents) and the treasurer (every published document, read and print only), each row with **Drukuj** opening `/club/documents/versions/[id]/print`; the version print route admits the `treasurer` and `coordinator` grants.
- **Independent slices / estimated commits:** (a) the link widget, status page and status route grants; (b) reminders; (c) paper; (d) copy; (e) "All clubs"; (f) the phone print for coordinator and treasurer. About 6 commits.
- **Requirements closed:** REQ-PD01 (copy), REQ-PD06, REQ-PD07, REQ-PD09, REQ-PD12 ("All clubs"), REQ-PD14.
- **Tests:** TEST-PD05, TEST-PD07, TEST-PD11, TEST-PD12.
- **Validation:** as phase 1.
- **Exit gate:**
  - the coordinator reminds and records paper on the phone;
  - the coach's view is read-only;
  - "All clubs" shows the counts without leaking across clubs.

### Phase 3 — Documents in the sign-up form

- **Depends on:** the phase 1 exit gate; Q-PD10 and Q-PD17 answered (the existing `rules_url` checkbox stays next to the documents).
- **Outcome:** J-PD08 works. A new child is never "missing" for the documents confirmed at sign-up.
- **Deliverables:**
  - in `club_documents`:
    - the contributor `enrolment.questions.club_documents` (`questions`, `store`, `answers`, `clear`, `accepted`);
    - the table `club_documents_signup_answers` and its migration;
    - the public page `/p/[club]/documents/[versionId]`;
  - in `enrolment`: the optional `accepted` method on the contract, called by `enrolment.applications.accept` inside its transaction.
- **Independent slices / estimated commits:** (a) the `club_documents` contributor, table and public page; (b) the `enrolment` contract method and its call. About 2 commits.
- **Requirements closed:** REQ-PD11.
- **Tests:** TEST-PD13; rerun the existing `enrolment` integration tests.
- **Validation:** as phase 1.
- **Exit gate:**
  - an applicant confirms in the form, and after acceptance the child counts as confirmed;
  - without the module, the form is unchanged.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-PD01 | J-PD01, J-PD07, panel pages | documents, versions; create, update, publish, archive, copy | 1 (copy: 2) | TEST-PD01, TEST-PD12 | AC-PD01 |
| REQ-PD02 | J-PD05 | publish `asksAgain`, `changeReason`; `lib/status.ts`; confirm's share lock | 1 | TEST-PD04, TEST-PD15 | AC-PD02 |
| REQ-PD03 | J-PD02, J-PD03, Today card, `/club/documents` | `me/pending`, `me/documents`, confirm | 1 | TEST-PD02 | AC-PD03 |
| REQ-PD04 | — | confirmations table | 1 | TEST-PD02 | AC-PD03 |
| REQ-PD05 | — | `lib/confirmers.ts`, confirm | 1 | TEST-PD03 | AC-PD04 |
| REQ-PD06 | J-PD04, panel status, group status page | `GET /status` | 1 (panel), 2 (phone) | TEST-PD01, TEST-PD05 | AC-PD05 |
| REQ-PD07 | J-PD01, J-PD04 | subscriber, reminders route, push entry | 1 (on publish), 2 (button) | TEST-PD14, TEST-PD05 | AC-PD06 |
| REQ-PD08 | J-PD06, print page | `GET /confirmations/{id}` | 1 | TEST-PD06 | AC-PD07 |
| REQ-PD09 | J-PD04 | confirm with `channel = paper` | 2 | TEST-PD07 | AC-PD08 |
| REQ-PD10 | — | no change to other modules | 1 | TEST-PD08 | AC-PD09 |
| REQ-PD11 | J-PD08 | `enrolment.questions.club_documents` (+ `accepted`), `club_documents_signup_answers`, public page | 3 | TEST-PD13 | AC-PD10 |
| REQ-PD12 | — | isolation inventory, contributors | 1, 2 | TEST-PD09, TEST-PD10, TEST-PD11 | AC-PD11 |
| REQ-PD13 | — | action log | 1 | TEST-PD01, TEST-PD02 | AC-PD03 |
| REQ-PD14 | panel editor, `/club/documents/versions/[id]/print`, phone staff list | `GET /versions/{id}/print` | 1 (administrator), 2 (coordinator, treasurer) | TEST-PD06 | AC-PD12 |

## Rollout, Migration, and Rollback

- **Phase 1 migration:** one additive migration creates the three tables, generated by `yarn db:generate` and reviewed in the PR. It is applied only through the normal release flow after the owner's yes on Q-PD15, never from an agent run.
- **Phase 3 migration:** one additive migration creates `club_documents_signup_answers`. `enrolment` gets no schema change.
- **Club switch:** none. The menu entry and the Today card appear once the module ships. A club with no documents sees nothing new except the empty panel page.
- **Rollback:**
  - the module's routes and pages are new, so disabling the module removes them;
  - the tables can stay, or be dropped and lose only documents and confirmations;
  - nothing else reads them except the optional `enrolment` hook, which degrades to no documents.
- **Production enablement:** waits for the lawyer's answers L1, L3 and L4 (Q-PD01, Q-PD02, Q-PD11) on the batched list, as for D-046, D-054 and D-059. The owner's defaults are the build target until then.

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| An app confirmation is not legally enough for a membership declaration under some statutes | the club still needs paper | channel `paper`; ⚠ L1; the module never claims a "signature" | clubs keep paper for that kind until the lawyer answers |
| A long text is not read on the phone | confirmation without reading | honest wording ("zapoznałem/zapoznałam się"), full text on the print copy; no reading gate (Q-PD12) | accepted, as on paper |
| A new version asks hundreds of families at once | message burst | one reminder per version; dispatch batching; quiet hours of D-053 | acceptable |
| Read-time scope computation is slow for a large club document | slow status page | index on memberships, paging, counts per group; checked against the D-034 target in TEST-PD05 timings | acceptable at pilot scale |
| A child moves group after confirming a group document | shows missing in the new group's documents only | correct by design (each group document is its own) | none |
| Two guardians disagree | one confirms, the other objects | either guardian's confirmation counts (DD-PD06); the other sees who confirmed; staff can be told | ⚠ L3 |
| Confusion with attendance declarations | wrong words in code and UI | code says documents and confirmations; Polish UI groups them as "Deklaracje i regulaminy", never "deklaracja obecności" | none known |
| Duplicate confirmation of club rules: the existing `regulations` consent and a `rules` document | families confirm twice | Q-PD10: the panel hint says to point `rules_url` at the document or leave the consent text empty; merging is out of v1 | some duplication in the switch-over term |

## Acceptance Criteria

- [x] **AC-PD01** — The administrator creates, publishes, archives and copies documents of each kind and scope in the panel. Published versions cannot be changed. (phases 1–2: TEST-PD01, TEST-PD12)
- [x] **AC-PD02** — A new version makes everyone in scope missing unless it is a correction with a reason. A confirmation of a superseded version is refused with 409. (phase 1: TEST-PD04, TEST-PD15)
- [x] **AC-PD03** — A guardian confirms for two wards in one action on a 375 px phone in pl and en. Each confirmation row holds version, hash, subject, confirmer, role, channel and time, and appears in the action log. (phase 1: TEST-PD02)
- [x] **AC-PD04** — Only a guardian (for a minor) or the person (for an adult) confirms in the app. A ward of 16–17 cannot confirm for themself. (phase 1: TEST-PD03)
- [x] **AC-PD05** — The administrator, the coordinator (their sections) and the coach (their groups, read-only) see who is missing per group. (phases 1–2: TEST-PD01, TEST-PD05)
- [x] **AC-PD06** — Publishing a version that asks again reminds each confirmer once. "Remind" is limited to once in any 3 days per document and recipient, counting the reminder at publish. The push text names neither a child nor a document. (phases 1–2: TEST-PD14, TEST-PD05)
- [x] **AC-PD07** — The print page shows the exact confirmed text, version, confirmer, time, hash and reference, with the birth year only. (phase 1: TEST-PD06)
- [x] **AC-PD08** — Staff record a paper confirmation with the date on the paper. A future date is refused. (phase 2: TEST-PD07)
- [x] **AC-PD09** — Sign-up acceptance, attendance and payment behave exactly as before when confirmations are missing. (phase 1: TEST-PD08)
- [x] **AC-PD10** — Documents confirmed in the sign-up form are recorded at acceptance with channel `signup`. (phase 3 (#1699): TEST-PD13)
- [x] **AC-PD11** — Club B ids answer 404 on every route. "All clubs" shows only per-club counts. Export, departure and club deletion handle the tables. (phases 1–2: TEST-PD09 (`ISSUE-628`), TEST-PD10, TEST-PD11)
- [x] **AC-PD12** — The club administrator (panel), the section coordinator (their sections) and the treasurer (phone) print a document version with its full text and blank lines for name, date and signature; no member or guardian can open it. (phases 1–2: TEST-PD06)
- [x] Every listed surface uses the canonical shells, `@vereino/ui` or platform primitives and semantic tokens, with loading, empty, error, conflict, keyboard, accessibility, responsive, light and dark states.
- [x] Every affected API and UI path has self-contained integration coverage and `yarn verify` passes.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md` (club tables, isolation inventory, `/club` spot widgets, 403 toast rule, `Tag` brand variant, required fields, encrypted `action_logs`, new club jobs), `SPEC-000-template.md`, `.ai/guides/spec-delivery.md`, D-006, D-022, D-029, D-034, D-041, D-053, D-054, D-059, D-066 |
| Data models, APIs, events, UI, and tests are internally consistent | pass | Requirement Traceability |
| Every workflow completes end to end without a catch-all integration phase | pass | phase 1 ends in J-PD01–03, 05, 06; phase 2 in J-PD04, 07; phase 3 in J-PD08 |
| Platform-native reuse and extension points were chosen before custom code | pass | Reuse and Ownership Map |
| UI contracts identify references, canonical components, and theme/state coverage | pass | UI and Interaction Contracts |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | Implementation Phases |
| Blocking open questions resolved and Ask First items approved | pass | owner decision of 2026-12-17 on #1650: Q-PD15 approved, Q-PD01 default plus the print addition (REQ-PD14), every other question at its recommended default; Q-PD01, Q-PD02, Q-PD11 and Q-PD14 stay on the lawyer list and block production enablement only |

Verdict: `Ready for implementation` (2026-12-17).

## Open Questions

Each question had a recommended default. ⚠ marks items that also go to the batched lawyer list; they block only production enablement. The owner answered all of them on 2026-12-17 on #1650 (decision sheet): every recommended default accepted, Q-PD01 with the print addition (REQ-PD14), Q-PD15 approved.

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-PD01 | Does a confirmation in the app replace a signed paper? When is a signature still needed (for example a membership declaration the statute requires in writing)? ⚠ | Władek Kuć; lawyer list | no | **answered 2026-12-17 (#1650): the recommended default, plus the print addition** (REQ-PD14: the club administrator, the treasurer and the section coordinator print a document version with blank lines for name, date and signature; phase 1 print page for the administrator, phase 2 phone for the coordinator; the treasurer reads and prints only). Default: treat it as a confirmation in documentary form, enough for rules and term participation; a club whose statute requires a written membership declaration keeps paper and staff record it as "paper received"; Vereino never offers a signature. Blocks production enablement only |
| Q-PD02 | For a child, is one parent's confirmation enough, or must both parents confirm? ⚠ | Władek Kuć; lawyer list | phase 1 | **answered 2026-12-17 (#1650): the recommended default** — one parent is enough; the other parent sees who confirmed and when |
| Q-PD03 | May a 16- or 17-year-old with their own account confirm for themself? After they turn 18, does a parent's confirmation still count? | Władek Kuć | phase 1 | **answered 2026-12-17 (#1650): the recommended default** — no, a parent confirms until 18 (the teenager can read the document); the parent's confirmation counts after 18 until a new version asks again |
| Q-PD04 | Who writes and publishes documents: only the club administrator, or also the section coordinator for their section? | Władek Kuć | phase 1 | **answered 2026-12-17 (#1650): the recommended default** — only the club administrator, in the panel; coordinators remind and record paper |
| Q-PD05 | How often are people reminded? | Władek Kuć | phase 2 | **answered 2026-12-17 (#1650): the recommended default** — once automatically when a version is published, then only when staff press "Remind", at most every 3 days; the Today card stays until confirmed; no weekly automatic reminders in v1 |
| Q-PD06 | Must a declaration be confirmed again every season or term, or only when the text changes? | Władek Kuć | phase 2 | **answered 2026-12-17 (#1650): the recommended default** — only when the text changes; a term document has optional dates, and the next term is a copy the club publishes |
| Q-PD07 | What happens when someone has not confirmed: only shown, or does it block sign-up, attendance or payment? | Władek Kuć | phase 1 | **answered 2026-12-17 (#1650): the recommended default** — only shown in v1; decide blocking after the first term (D-066 *Revisit*) |
| Q-PD08 | Is a document a text typed into Vereino, or may the club upload a PDF? | Władek Kuć | phase 1 | **answered 2026-12-17 (#1650): the recommended default** — text only (up to 20 000 characters), so it reads well on a phone and the printed confirmation shows the exact text; PDF upload later if clubs ask |
| Q-PD09 | Should the kinds (membership declaration, rules, term participation, other) behave differently? | Władek Kuć | phase 2 | **answered 2026-12-17 (#1650): the recommended default** — no, the kind is a label and a filter only |
| Q-PD10 | The club already has a "club rules" consent and a rules link in sign-up. Should they become a document? | Władek Kuć | phase 3 | **answered 2026-12-17 (#1650): the recommended default** — not in this spec; they stay as they are, and the panel shows a hint to point the rules link at the document; merging them is its own later change |
| Q-PD11 | How long are confirmations kept after a person leaves the club? ⚠ | Władek Kuć; lawyer list | no | **answered 2026-12-17 (#1650): the recommended default** — as long as the club's existing consent decisions: until the person's data is anonymised by the existing retention rule (12 months after leaving by default); deleted with the club. Blocks production enablement only |
| Q-PD12 | Should a person have to scroll to the end of the text before the confirm button works? | Władek Kuć | phase 1 | **answered 2026-12-17 (#1650): the recommended default** — no; the button says "I have read the content" and the full text is in the downloaded copy |
| Q-PD13 | Should Vereino ship sample texts for each kind? | Władek Kuć | no | **answered 2026-12-17 (#1650): the recommended default** — one short neutral sample per kind in the catalogs, clearly marked as a sample to edit; no legal template |
| Q-PD14 | What is the legal basis for keeping confirmations, and must the information text mention it? ⚠ | Władek Kuć; lawyer list | no | **answered 2026-12-17 (#1650): the recommended default** — the membership or participation agreement and the club's legitimate interest in proving it; mentioned in the club's existing information text. Blocks production enablement only |
| Q-PD15 | **Ask First:** approve the following. No new dependency; nothing existing breaks.<br>• The new module `club_documents`, registered in `src/modules.ts` and `vereino-modules.json`.<br>• Three new tables `club_documents_documents`, `club_documents_versions` and `club_documents_confirmations`, in one additive migration (phase 1).<br>• One new table `club_documents_signup_answers`, in a second additive migration (phase 3).<br>• The new routes, commands and events `club_documents.*`.<br>• The features `club_documents.confirm`, `.status`, `.remind` and `.manage`, with default role grants.<br>• The notification type, the e-mail template and the push allow-list entry.<br>• The contributors: data export, departure, club tables and "All clubs".<br>• Additive changes to other modules' contracts: a new spot `vereino:club:ward:sections` in `people`; `club_documents` added to `ALL_CLUBS_MODULES` and the kind `documents_unconfirmed` to `ACTION_KINDS` in `account_links`; an optional method `accepted` on the `enrolment.questions` contract (DD-J17).<br>• The public page `/p/[club]/documents/[versionId]` as a new caller of the D-024 slug lookup (`clubCorePublicSite.clubForHost`). This needs a line in the `AGENTS.md` exception list in the phase 3 PR. | Władek Kuć | phases 1, 2, 3 | **approved** by the owner on 2026-12-17 (#1650): everything listed above; no new dependency |
| Q-PD16 | Should a club-wide membership declaration also ask members of the association who are in no group (board, supporting members)? | Władek Kuć | phase 1 | **answered 2026-12-17 (#1650): the recommended default** — not in v1; only participants of groups are asked, and staff record paper for the others. Asking members outside groups needs a membership list Vereino does not keep |
| Q-PD17 | In the sign-up form, how does the applicant read a document's full text before ticking it? | Władek Kuć | phase 3 | **answered 2026-12-17 (#1650): the recommended default** — a public page of the club's address shows the published text (club- and section-wide documents only), linked from the question. The alternative, putting the whole text into the form, would change the sign-up form's question format, which allows 300 characters |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-16-vereino-participation-declarations/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row), so parallel PRs never conflict here; `cat .ai/specs/changelog/2026-12-16-vereino-participation-declarations/*.md` lists them in date order. Never add rows to this section; the first entry is `2026-12-16-initial-draft.md` holding `| 2026-12-16 | Initial draft |`.
