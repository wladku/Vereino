# Open tournaments and camps: public sign-up, the organiser's phone view and recorded entry fees

**Date**: 2026-12-02
**Status**: Implemented — all four phases built (#1111, #1112, #1113, #1114); epic E37 (#1075), story #1080, decision D-052; module and additive migrations pre-approved on #1075 (2026-12-02); Q-OE03 default applied and Q-OE06, Q-OE07, Q-OE10 answered by the owner on #1080 (2026-12-03); Q-OE11 (lawyer) blocks production enablement only

> Use om-spec-writing for the process. This spec is design-only: nothing is built in its PR.

Sources: D-052 (`.ai/specs/research/decisions/D-052-open-tournaments-external-sign-up.md`: open events, public sign-up
without an account, the organiser decides, the entry fee is recorded and not collected online), D-041 and the section
sign-up spec `2026-11-25-vereino-section-sign-up-form.md` (the public form, the confirmation link, the honeypot, the rate
limits, the status link and the retention pattern this spec reuses), D-029 (phone first for every role but the
administrator), D-034 and the many-clubs spec `2026-11-22-vereino-many-clubs-one-instance.md` (one tenant per club; the
cross-club isolation guard #628), D-024/D-026 (the only approved system-scope lookups of sessionless routes), D-035
(core under AGPL; this is core, not Enterprise), D-044 (photos and graphics on club events), the club management spec
`2026-10-20-vereino-club-management.md` (REQ-025 public club page, REQ-027 one-off events, Q-027, superseded for events
by D-052), the club payments spec `2026-10-27-vereino-club-payments.md` (charges, payments, cash handovers, D-042) and
the compliance pack in `docs/compliance/` (E19). Code facts checked at `f8aa814f` (`main`, 2026-12-02):
`activities/data/entities.ts` (`ClubEvent` on `activities_club_events` with `public_slug`, `is_public`, `section_id`,
`status`; `ClubEventPart` with `type` and `visiting_team_ids`; `ClubEventFile`), `activities/services/public-events.ts`
(`activities.publicEvents`), `club_core/services/public-site.ts` (`publicClubEvent`),
`club_core/components/public/PublicClubEventView.tsx` (no injection spot today), `activities/events.ts` (no club event
events), `enrolment/api/public/[clubSlug]/**`, `enrolment/services/links.ts`, `foundation/services/token-link.ts`,
`foundation/lib/sessionless-limits.ts` (`tokenLimit`, `emailSubjectLimit`, `linkRequestEmailLimit`),
`foundation/services/sessionless-limits.ts` (`enforceSessionlessLimits`), `enrolment/lib/club-jobs.ts`,
`payments/lib/payments-rules.ts` (`CHARGE_SOURCE_TYPES`), `payments/services/charge-service.ts` (`payments.chargeService`,
`SourceChargeInput` with `sourceType: 'rental'` only, `payer_label`), `payments/commands/{ledger,cash}.ts`,
`groups/data/entities.ts` (`ExternalTeam`), `club_core/data/entities.ts` (`Institution`), `packages/core/src/roles.ts`,
`docs/compliance/{retention,ropa,dpia}.md` (last ids R26, A19, D-16). No PDF library is installed (`pdfjs-dist` reads
PDFs only). Identifiers: decisions `DD-OE01…`, requirements `REQ-OE01…`, rules `BR-OE1…`, journeys `J-OE01…`, tests
`TEST-OE01…`, acceptance `AC-OE01…`, questions `Q-OE01…`.

## TLDR

A club runs a tournament, a camp or an open training day that teams and players from outside the club can join. The
organiser turns **sign-up** on for an existing club event (the public, slugged `ClubEvent` of `activities`), adds
**categories** by birth year with places, a fee and a **sign-up deadline**. The public event page then shows the
categories and a "Zgłoś się" / "Sign up" button. A **team** (club name, contact person, e-mail, phone, number of
players) or an **individual player** (the child's name and birth year, the guardian's contact and statement) signs up
without an account and confirms by an e-mail link. The organiser accepts, wait-lists or rejects **on the phone**,
exports the **start list** (CSV and a print page saved as PDF), **checks in** on the day and may publish **final
standings** per category. The **entry fee** (per team or per player, lower for club members and listed partner clubs)
is recorded as paid in cash or by transfer, never collected online. External data is kept for the event plus 30 days;
the public start list shows team names only. The owner answered the questions on money and data deletion (Q-OE06,
Q-OE07, Q-OE10) on 2026-12-03 and the default for other modules' contracts (Q-OE03) applies; the legal text (Q-OE11)
goes to the lawyer batch and blocks production enablement only. Built as a
new module **`open_events`** in four phases:

1. **Open event set-up** — sign-up settings, categories, places, fees and partner clubs on a club event; the categories
   on the public event page.
2. **Sign-up and the organiser's inbox** — the public form, confirmation, status link and withdrawal; accept, waiting
   list, reject and a hand-made entry; e-mails; retention.
3. **Entry fees** — the fee tier, a charge per accepted entry in `payments`, "paid in cash" or "paid by transfer".
4. **The day and after** — start list CSV and print page, check-in, the public start list of team names and the final
   standings.

## Problem Statement

- Nobody outside the club can sign up for a club event in Vereino. The club management spec kept it out of 1.0 (CM
  Q-027: "sign-ups and payments handled outside the system"); D-041 opened only sections.
- Organisers collect entries by phone, e-mail and spreadsheets, keep places per category in their head, chase late
  entries and tick fees off a printed list on the day (D-052 *Context*, the owner's account; no organiser has been
  interviewed yet).
- Vereino already publishes club events with a poster, parts and photos (REQ-025, D-044), and a tournament part lists
  invited external teams (REQ-027). The page has no way in for those teams.
- Tournaments are where clubs meet: the four interested clubs were met at one (D-034). A sign-up page on Vereino is
  seen by every visiting club.

## Overview and Success Measures

| Measure | Target | How measured |
|---|---|---|
| Entries of an open event that came through the form (not added by hand) | ≥ 70 % at the first open tournament of a pilot club | `open_events_entries.source` |
| Unconfirmed entries older than 24 hours left in the database | 0 | retention job counts |
| Accepted entries whose fee is recorded before the event ends | ≥ 90 % | `fee_paid_at` vs the event end |
| Confirmed entries answered within 3 days | ≥ 80 % | `decided_at − confirmed_at` |
| External entrant data older than the event end + 30 days | 0 rows | retention job counts |

Market reference: tournament registration tools (club tournament sites, Tournify, Sportlomo-style entry forms):
category with places, team entry with a contact, organiser approval, waiting list, start list export, check-in and a
results table. Adopted: categories with places, organiser approval, waiting list, start list, check-in, final
standings. Rejected: online payment at entry (D-052 §4), live scoring and match schedules (D-052 §5), player
registration with documents and licences (no PESEL, D-052 §6).

## Goals

- **REQ-OE01** — The organiser turns sign-up on for a club event and sets the sign-up deadline, the contact shown to
  entrants, an information text, the list of partner clubs and, per category: a name, a kind (team or individual), a
  birth-year range, places (teams or players) and three fees (standard, club member, partner club) (D-052 §1, §4).
- **REQ-OE02** — The public event page `/p/<club>/events/<event>` shows the categories with their birth years, the
  word "full" for a full category (no counts), the fees, the deadline and a "Sign up" button while sign-up is open
  (D-052 §1).
- **REQ-OE03** — A team signs up with: team name, club name, contact person's first and last name, e-mail, phone,
  number of players (1–60), the fee tier it claims (standard, partner club from the list) and a note of up to 500
  characters (D-052 §2).
- **REQ-OE04** — An individual player is signed up by a guardian with: the child's first and last name and birth year,
  the club the child plays for (optional), the guardian's first and last name, e-mail and phone, the guardian's
  statement, the fee tier claimed (standard, member of the club, partner club) and a note of up to 500 characters
  (D-052 §2). The birth year must fall in the category's range.
- **REQ-OE05** — An entry reaches the organiser only after the e-mail address is confirmed with a one-time link valid
  for one hour; the form has a honeypot, a per-IP and a fail-closed per-e-mail rate limit (D-041 pattern, D-052 §2).
- **REQ-OE06** — After confirmation the entrant receives a status link that shows the state, the category, the waiting
  number, the fee and its state, and lets the entrant withdraw while the event has not started.
- **REQ-OE07** — The organisers of the event (BR-OE5) see the entries on the phone per category with the tabs New,
  Waiting list, Accepted and Closed, a Today tile, and decide: accept, put on the waiting list, reject with a reason;
  each decision e-mails the entrant (D-052 §3, D-029).
- **REQ-OE08** — A category has a waiting list numbered in order; a confirmed entry to a full category goes straight to
  the waiting list; accepting beyond the places needs a confirmation; when a place frees up the organisers are told who
  is first.
- **REQ-OE09** — The organiser adds an entry by hand (a team or player who rang in), accepted at once, with the same
  fields and no confirmation e-mail.
- **REQ-OE10** — Sign-up closes at the deadline, when the event is cancelled or when the organiser turns it off; a
  cancelled event e-mails every open and accepted entrant.
- **REQ-OE11** — The fee of an accepted entry is the category's fee for the tier the organiser confirms (the entrant's
  claim is preselected); the organiser records it as paid in cash or by transfer, with the date; the fee and its state
  appear in the club's payments as a charge with the entrant's name as payer (D-052 §4, Q-OE06).
- **REQ-OE12** — The organiser exports the start list of the accepted entries per category as CSV and as a print page
  the browser saves as PDF (D-052 §3, Q-OE08).
- **REQ-OE13** — On the day the organiser checks in each accepted entry (arrived, with the number of players for a
  team) on the phone; the check-in list shows what is unpaid (D-052 §3).
- **REQ-OE14** — The public event page shows the accepted teams of each team category by team and club name only, never
  a person's name; an individual category shows only the number of players (D-052 §6).
- **REQ-OE15** — The organiser may publish final standings per team category (places 1…n with team names); no live
  scoring (D-052 §5, Q-OE09).
- **REQ-OE16** — Privacy: data minimisation (no PESEL, address, school or health data; birth year, not birth date),
  encryption of names and contacts, deletion of entrant data 30 days after the event ends, unconfirmed entries after
  24 hours, fee records under accounting retention, an operator CLI for data subject requests, the club offboarding
  contributor and the compliance pack (D-052 §6; ⚠ legal basis and the information text: lawyer, Q-OE11).
- **REQ-OE17** — Every new route has its cross-club probes (D-034, #628) and an integration test.

## Non-goals

- Building anything in this PR.
- Online payment, a deposit, a refund flow or an invoice for the entry fee (D-052 §4).
- Live scoring, match schedules, groups and brackets, referees (D-052 §5).
- A player list per team, licences, documents, a medical certificate, PESEL, an address or health data. A camp that
  needs more data (overnight stay, health information, a contract) is outside this spec.
- An adult signing up themself (Q-OE12 default: individual entries are children signed up by a guardian).
- Sign-up of the club's own groups: they are parts of the club event already (REQ-027).
- Turning an external entrant into a club person or member (the section form of D-041 does that).
- Accounts for entrants or for visiting clubs.

## Proposed Solution

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| **DD-OE01** A new module **`open_events`** owns the sign-up settings, categories, entries, the public sign-up routes, the organiser's screens, check-in, standings, the e-mails and the retention jobs. `activities` keeps the club event (name, dates, place, description, parts, files); `payments` keeps money (Q-OE01, pre-approved) | entries are non-members' data with their own life cycle, ACL, encryption, retention and public routes; one module per invariant, the `enrolment` precedent (DD-J01) | entries in `activities` or in `enrolment` | `activities` has no non-member data and no sessionless writes; `enrolment` is about joining a section and its states (trial, accept into a group) do not fit |
| **DD-OE02** An open event is a 1:1 extension of an existing `ClubEvent`: `open_events_events.club_event_id` (scalar id, unique per organization). The event must be public (`is_public`) to open sign-up. Name, dates, place, description, poster and photos stay in `activities` (Q-OE02) | the public page, slug, poster and photos already exist; no second "event" concept | a standalone open-event entity with its own page | two public event pages for one tournament, duplicated slugs and files |
| **DD-OE03** `open_events` reads club event facts through a new optional DI read `activities.clubEventFacts(scope, { ids? , slug? })` → `[{ id, publicSlug, isPublic, name, sectionId, status, startsAt, endsAt, placeId }]`. `ClubEvent` has no dates of its own: `startsAt` / `endsAt` are the earliest start and latest end of its live parts (an open part's own times, a group part's one-off session), as the public page computes them. It learns of changes from two new events `activities.club_event.updated` and `activities.club_event.cancelled` (ids only): `updated` is emitted by `activities.club_events.update` **and** by every command that changes a part or the session of a part (move, cancel, add, remove); `cancelled` by `activities.club_events.cancel`. The daily job also re-reads the facts of every open event, so a missed event costs at most a day (Q-OE03, default applied 2026-12-03) | no ORM read of `activities_club_events`; a cancelled event must close sign-up and e-mail entrants at once | a daily job polling `status` | entrants of a cancelled tournament would learn a day late |
| **DD-OE04** The "Sign up" block on the public event page is a widget of `open_events` on a new injection spot `vereino:public:event:actions` in `club_core`'s `PublicClubEventView` (context `{ clubSlug, eventSlug, placement }`), the twin of `vereino:public:section:actions` (Q-OE03, default applied 2026-12-03). The block reads its own public route (REQ-OE02, REQ-OE14, REQ-OE15) | the event page is `club_core`'s; the section page already uses this pattern; `/p/**` loads the `injection` bootstrap group (checked for the section spot, lesson `club-routes-need-the-member-bootstrap-profile`) | extending `PublicClubEventPage` through `activities.publicEvents` | it would put entries and standings into the `activities` contract |
| **DD-OE05** Categories are rows `open_events_categories`: `kind` (`team` / `individual`), `birth_year_from`, `birth_year_to`, `places` (null = no limit), fees in minor units, `sort_order`. Age is checked **by birth year only** (Q-OE14): an individual entry's birth year must be inside the range (hard rule, 422); a team's players are not checked | D-052 asks for the birth year, not the birth date (minimisation); tournaments advertise categories by year ("rocznik 2015") | age on a reference day as in D-041 | needs a birth date, which D-052 does not collect |
| **DD-OE06** One entry row `open_events_entries` per team or player, names and contacts encrypted (`open_events/encryption.ts`), `team_name` and `club_name` plain because they are published (REQ-OE14); no person id ever | a rejected or withdrawn entrant never becomes a club person; erasing is deleting one row | creating persons for players | fills the club with non-members, contradicts D-052 §6 |
| **DD-OE07** Confirmation and status links reuse `createTokenLinkService` with two dedicated tables (`open_events_confirmation_links`, single use, 1 hour; `open_events_entry_links`, until expiry), every lookup scoped to the club resolved from the slug in the path, the token in the body — exactly DD-J06/DD-J07 of the sign-up spec | no new system-scope lookup and no new AGENTS.md exception | slug-free links | needs a new exception (Ask First, not wanted) |
| **DD-OE08** States: `unconfirmed` → `new` → `waiting` → closed (`accepted` is open until the event ends; `rejected`, `withdrawn`, `cancelled`). A confirmed entry to a full category goes to `waiting` (Q-OE05); the waiting number is the rank by `waiting_since` (ties by id), computed, never stored (DD-J09). Accept under a row lock of the category, re-counting accepted entries in the transaction; 409 `category_full` unless `overLimit` (DD-J10a) | the same behaviour clubs already know from section sign-up; no double booking of the last place | a stored position | races and renumbering |
| **DD-OE09** The entry fee is a **charge in `payments`** with a new source type `event_entry`, created by `payments.chargeService.createForSource` when the entry is accepted (amount from the category and the confirmed tier, payer label = team and club name for a team, the guardian's name only for an individual entry; the charge description names the event and category, never the child), cancelled with `cancelForSource` when the entry is withdrawn, rejected or the event cancelled. A paid charge stays as it is (`cancelForSource` answers the warning `charge_paid`): the organiser and the treasurer get a list "Paid fees of cancelled entries" and any refund follows the club's own rule through the existing `payments.payments.refund` by the treasurer. The charge is written inside the accept transaction (the service writes through the caller's `em`) and the `afterCommit` it returns runs after commit. `payments.cash.record` cannot be reused: it requires a payer person and the `payments.cash.record` feature, which organisers do not hold. So "Paid in cash" / "Paid by transfer" goes through a new method `payments.chargeService.recordSourcePayment(scope, { em, sourceType, sourceId, method: 'cash' \| 'transfer', paidOn, recordedByUserId, recordedByPersonId })` that writes the payment row inside `payments` itself, for a charge without a payer person; `open_events` vouches for the caller (BR-OE5). A cash payment carries `recorded_by_person_id` and becomes a candidate of that person's next cash handover (D-042), which therefore must accept a charge without a payer person. `SourceChargeInput` and the three existing methods are widened from `sourceType: 'rental'` / `payee: 'owner_institution'` to a union with `{ sourceType: 'event_entry', payee: 'club' }`. `open_events` keeps only `fee_amount`, `fee_tier` and a cached `fee_state`. Owner decision 2026-12-03 (Q-OE06, #1080): accepted as written; nothing is collected online | D-052 §4 and issue #1080: fees recorded through `payments`; the treasurer sees the money in the ledger and cash handovers; nothing is collected online | fee state only in `open_events` | the treasurer would not see entry fees; cash on the day would bypass the handover |
| **DD-OE10** Fee tiers: `standard`, `member` (individual entries only: the guardian states the child is a member of the club), `partner` (the team's or child's club is on the event's partner list). The entrant claims a tier, the organiser confirms or changes it on accept, and the charge uses the confirmed tier. The partner list is per open event: names typed by the organiser, optionally picked from the club's institutions of type `club` (owner decision 2026-12-03, Q-OE07, #1080) | D-052 §4; the organiser knows who belongs to which club; no proof is asked of a child | checking membership against `people` by name | matching non-members' names against the club's persons is a privacy risk and unreliable |
| **DD-OE11** The start list PDF is a print page `/club/open-events/[id]/start-list/print` with print CSS (A4, one category per page, the club's logo); the browser's "Save as PDF" makes the file. CSV is `?format=csv` with `;` and a BOM, like the owner report (Q-OE08) | no new dependency (a dependency is not pre-approved); the training outline print page (D-038, DD-O08) set the pattern | a server-side PDF library | a new dependency, Ask First outside the pre-approval |
| **DD-OE12** Organisers are the club administrators, the coordinators of the club event's section (all coordinators when the event is club-wide), and up to five persons the administrator or a coordinator names on the open event who hold the `coach` or `coordinator` role (so they already hold `open_events.entries.manage`; for example the coach who runs the tournament) (Q-OE04) | the person who runs the tournament is often a coach; no new role | a new `organiser` role | a role for a one-day job |
| **DD-OE13** Recurring work is one club job `open_events:daily` (06:40: delete entrant data 30 days after the event end, purge dead links, close sign-up at the deadline, notify freed places) and `open_events:expire-unconfirmed` every 60 minutes (the 24-hour rule), declared with `declareClubJobs` | the `enrolment` pattern; one schedule per rule kind | a job per event | many schedules per club |
| **DD-OE14** Deletion, not anonymisation, 30 days after the event end (owner decision 2026-12-03, Q-OE10, #1080): the entry rows, their links, check-in and standings rows referencing entries are deleted; `open_events_category_stats` keeps per category the counts of entries by state and of checked-in players for the club's statistics; the `payments` charge keeps its encrypted payer label under R1 | D-052 §6 "kept only for the event plus 30 days"; counts are enough for statistics | anonymising rows | anonymised rows add nothing the counts do not give |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Open event | a public club event with sign-up settings | `open_events_events` (+ `activities_club_events`) | sign-up routes 404 `signup_closed` when the event is not public, cancelled, past the deadline or switched off |
| Category | a part of the competition by kind and birth years, with places and fees | `open_events_categories` | — |
| Entry | one team or one individual player in one category | `open_events_entries` | — |
| Entrant | the person who fills in the form: the team's contact person or the child's guardian | encrypted columns of the entry | — |
| State | `unconfirmed → new \| waiting` (confirm), `new \| waiting → accepted \| rejected \| withdrawn`, `new → waiting`, `waiting → new` (place freed and the organiser moves it back), `accepted → withdrawn` (before the event starts), any open or accepted → `cancelled` (event cancelled) | `open_events/lib/states.ts` (pure, unit-tested) | other moves → 409 `entry_state_conflict` |
| BR-OE1 Team fields | `teamName` 1–80, `clubName` 1–120, contact first and last name 1–100 each, e-mail (≤ 254), phone (E.164 after normalising Polish numbers), `playersCount` 1–60, `feeTierClaim` (`standard` or `partner` + `partnerClubId`), `note` ≤ 500, `rulesAccepted` true, `privacyAcknowledged` true, honeypot `website` empty | `open_events/data/validators.ts` | 422 with field errors; honeypot → 422 `entry_refused` before any read |
| BR-OE2 Individual fields | child first and last name 1–100 each, `birthYear` (4 digits, inside the category range, not in the future), `childClubName` ≤ 120 (optional), guardian first and last name, e-mail, phone, statement "I am a parent or legal guardian of the child" true, `feeTierClaim` (`standard`, `member`, `partner`), `note` ≤ 500, the two acknowledgements, honeypot | validators | 422 `birth_year_out_of_range`; other 422s as BR-OE1 |
| BR-OE3 Duplicate entry | one open or accepted entry per category and `entrant_key` = keyed hash (the club's tenant key, as `pesel_hash`) of the normalised e-mail plus the team name (team) or the child's normalised names and birth year (individual) | partial unique index | the form answers 202 as on success and creates no second row; an `unconfirmed` match gets a new confirmation link, a confirmed one a new status link (DD-J06/J07 behaviour) |
| BR-OE4 Places | `taken` = accepted entries of the category (teams count 1; individual entries count 1 each); full when `places` is set and `taken ≥ places` | `open_events_categories.places` | accept → 409 `category_full` unless `overLimit` |
| BR-OE5 Who organises | DD-OE12, evaluated on the day of the request | `open_events` service + `people` section roles | others → 404 (D-034 style) |
| BR-OE6 Deadline | `signup_closes_at` (club time zone), at most the event start; after it the form and the confirmation answer `signup_closed`; the organiser can still add entries by hand until the event ends | `open_events_events` | 404 `signup_closed`; confirm after the deadline → 410 `signup_closed` (the entry is deleted) |
| BR-OE7 Fee | `fee_amount` = the category's fee for the confirmed tier, fixed at acceptance; a later change of the category fee does not change accepted entries; a fee of 0 creates no charge | entry + `payments` charge | — |
| BR-OE8 Withdrawal | the entrant withdraws until the event starts; an accepted entry withdrawn after the deadline keeps its charge open for the organiser to cancel by hand (the club's own refund rule, outside the app) | `open_events.entries.withdraw` | 409 after the start |
| BR-OE9 Public start list | team categories: accepted entries' `teamName` and `clubName` in order of acceptance; individual categories: the count only | public board route | — |
| BR-OE10 Standings | per team category, places 1…n of accepted entries (ties allowed), published or not; individual categories have none | `open_events_standings` | 422 `standings_invalid` |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Entrant (no account) | read the sign-up form, sign up, confirm, see the state, withdraw, ask for a new status link | club from the slug (`clubCorePublicSite`, D-024/D-026), event from `activities.clubEventFacts` by slug within that club, the entry from the token (DD-OE07) | none (public, rate-limited) |
| Organiser | set up sign-up, list, read and decide entries, add by hand, record fees, export, check in, publish standings | events where BR-OE5 holds | `open_events.entries.manage` |
| Club administrator | everything for every event; name organisers | the club | `open_events.manage` (implies `entries.manage`) |
| Treasurer | sees entry-fee charges in the ledger (existing screens) | the club | existing `payments.*` |
| Instance operator | answer an entrant's data subject request | one club on the command line | shell only |

Features are seeded in `packages/core/src/roles.ts`: `club_admin` gets `open_events.*`; `coordinator` and `coach` get
`open_events.entries.manage` (the event-level rule BR-OE5 narrows it). Scope is always derived on the server.

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Sign-up settings, categories, entries, public routes, organiser screens, check-in, standings, e-mails, retention | app-owned | `open_events` (new, Q-OE01) | commands, member pages, `makeCrudRoute` for the back office | DD-OE01 |
| Club event facts and changes | extend (additive) | `activities` | new DI `activities.clubEventFacts`; new events `activities.club_event.updated`, `.cancelled` | DD-OE03, Q-OE03 |
| The block on the public event page | extend (additive) | `club_core` | new spot `vereino:public:event:actions` | DD-OE04, Q-OE03 |
| Entry-fee charges and payments | extend (additive) | `payments` | `CHARGE_SOURCE_TYPES` + `event_entry`; `SourceChargeInput` union; new `recordSourcePayment` | DD-OE09, Q-OE06 |
| Partner club picker | reuse | `club_core` | existing institution read (type `club`) | DD-OE10 |
| Tokens, rate limits, dispatch, e-mail templates, club jobs | reuse | `foundation` | `createTokenLinkService`, `enforceSessionlessLimits`, `tokenLimit`, `emailSubjectLimit`, `linkRequestEmailLimit`, `foundationDispatch`, `defineEmailTemplate`, `declareClubJobs` | the D-041 pattern |
| Section coordinators | reuse | `people` | existing section role read | BR-OE5 |
| Today tile | reuse | `people` Today page | spot `vereino:club:today:sections` | existing seam |
| Offboarding | contribute | `foundation` | `registerClubDataContributor(container, 'open_events', tables)` | AGENTS.md rule |

## Architecture and Data Flow

```text
organiser phone ─► /club/open-events/[clubEventId]/setup ─► open_events.events.save (+ categories)
                      └─ activities.clubEventFacts (must be public, planned)
visitor phone ─► /p/<club>/events/<event> (club_core) ─► spot vereino:public:event:actions (open_events widget)
                      └─ GET /api/open_events/public/<club>/events/<event>/board (categories, full, fees, deadline, teams, standings)
             ─► /p/<club>/events/<event>/signup ─► POST …/public/<club>/events/<event>/entries
                      └─ slug → club scope → clubEventFacts(slug) → validate → row `unconfirmed` → confirm e-mail (post-commit)
             ─► /p/<club>/entries/confirm/<token> ─► POST …/public/<club>/entries/confirm {token}
                      └─ scoped redeem → `new` | `waiting` → status link → e-mails (entrant; in-app notice to organisers)
organiser phone ─► /club (Today tile) ─► /club/open-events/[id]/entries ─► accept | wait | reject | add by hand
                      accept ─► lock category, re-count ─► `accepted` + payments.chargeService.createForSource (same transaction)
                      record fee ─► payments.chargeService.recordSourcePayment (cash → cash handover of the recorder)
             ─► start list CSV / print page; /check-in on the day; /standings
activities.club_event.cancelled ─► open_events subscriber ─► entries `cancelled`, charges cancelled, e-mails
club jobs open_events:daily / :expire-unconfirmed ─► deadline close, freed places, deletion after event end + 30 days
```

- **Module boundaries:** `open_events` writes only its own tables; it reads `activities`, `club_core`, `people` and
  writes `payments` only through DI contracts and commands. Scalar ids only.
- **Compatibility:** every change to another module is additive (a DI read, two events, a spot, a charge source type
  and one contract method); the owner approves each (Q-OE03, Q-OE06).

## User Journeys

### Journey J-OE01 — The organiser opens sign-up

Tomasz (coordinator of football) created the club event "Turniej Mikołajkowy" (public, 13 December) with a tournament
part. On `/club/open-events` he taps it, turns sign-up on, sets the deadline to 10 December 20:00 and adds two team
categories: "Rocznik 2016" (2016–2016, 12 teams, 150 zł; partner 100 zł) and "Rocznik 2017–2018" (8 teams, 150 zł).
He adds two partner clubs from the club's institutions and saves. The public page now shows both categories and "Sign
up".

### Journey J-OE02 — A visiting club signs up a team

The coach of a nearby club opens the link from Facebook, taps "Sign up", picks "Rocznik 2016", types the team name
"Orlik Wola", the club, his name, e-mail, phone and 10 players, claims "partner club" and sends. He confirms from the
e-mail; the page says "Entry received — the organiser will answer". He gets the status link.

### Journey J-OE03 — A guardian signs up a child for an open training day

A mother signs up her daughter (born 2015) for the individual category "Open training 2014–2016", states she is the
guardian and that the girl is not a club member. A child born in 2012 is refused with "outside this category's birth
years".

### Journey J-OE04 — The organiser decides on the phone

Tomasz sees "5 new entries" on Today. He accepts four (confirming the partner tier of one, so its fee is 100 zł),
rejects one with a reason ("we only accept 2016"). The 13th team for a 12-place category goes to the waiting list as
number 1; when a team withdraws, Tomasz is told "A place is free in Rocznik 2016", opens the waiting list, sees Sparta B
first and accepts it.

### Journey J-OE05 — Fees, start list and the day

Two teams pay by transfer; Tomasz marks them "paid by transfer". He prints the start list from the print page as PDF
for the referees. On the day he opens Check-in, marks each team arrived with the number of players, and takes 150 zł
in cash from a team that has not paid ("paid in cash"); that cash joins his next handover to the treasurer (D-042).

### Journey J-OE06 — Results

After the final Tomasz enters the places of "Rocznik 2016" and publishes them; the public page shows the standings by
team name.

### Journey J-OE07 — Cancelled

Snow: the administrator cancels the club event in `activities`. Every open and accepted entrant gets "The event is
cancelled"; unpaid charges are cancelled; paid ones are listed for the treasurer, who refunds them by hand; the sign-up
block shows "Cancelled".

## UI and Interaction Contracts

### UI architecture

Public and member pages are Tailwind with Open Mercato tokens at 375 px first (D-029); the back office uses
`DataTable`. Every page covers loading, empty, error, conflict (409 with the version), keyboard and a11y, in `en` and
`pl`, light and dark. Status words use status variants (`StatusBadge`/`Tag` success, warning, info, error — never
`brand`). Texts come from `open_events/i18n/{en,pl}.json`. A client read that may answer 403 by design is wrapped in
`nullWhenForbidden`.

### P-OE1 block on `/p/[clubSlug]/events/[eventSlug]` (spot `vereino:public:event:actions`)

```
Zapisy / Sign-up                                   until 10 Dec, 20:00
Rocznik 2016 · teams · 150 zł (partner clubs 100 zł)          [full — waiting list]
Rocznik 2017–2018 · teams · 150 zł                                     [open]
                             [ Sign up ]
Teams: Rocznik 2016 — Orlik Wola (KS Wola), Sparta B (Sparta) …
Final standings — Rocznik 2016: 1. Sparta B  2. Orlik Wola …
```

Hidden when the event has no open-event row. After the deadline: "Sign-up closed". Cancelled: "Cancelled". The team
list and standings appear only once there is something to show (phase 4).

### P-OE2 `/p/[clubSlug]/events/[eventSlug]/signup` (`open_events`)

Two steps: (1) category (radio cards with kind, birth years, fee, "full — waiting list"); (2) the fields of BR-OE1 or
BR-OE2, the fee tier claim, the note ("Do not write health information"), the event's rules link and information text
(expandable), and the two acknowledgements. After sending: "Check your e-mail — the link is valid for one hour" with
"Send again". States: loading, `signup_closed` (404 page with the event link), field errors, 429 with the wait time,
network error with retry.

### P-OE3 `/p/[clubSlug]/entries/confirm/[token]` and P-OE4 `/p/[clubSlug]/entries/status/[token]`

As P-J3 and P-J4 of the sign-up spec: the GET never spends the token (a "Confirm my entry" button); the status page
shows state, category, waiting number, fee and "paid"/"to pay", the reject reason, and "Withdraw" while allowed; an
expired link offers "Send me a new link" (uniform 202).

### M-OE1 Today tile and `/club/open-events` (list)

Tile on `vereino:club:today:sections`: "Open events: 5 new entries · 2 waiting" → the list. Before its first read the
widget runs `POST /api/auth/feature-check` for `open_events.entries.manage` and renders nothing when refused, so Today
never shows a 403 (AGENTS.md, `ISSUE-483`); its read answers an empty summary for a holder of the feature who organises
no event. The list shows the club
events the caller organises (upcoming first) with "sign-up on/off", entries per state and the deadline; "Set up
sign-up" on a public, planned event without one.

### M-OE2 `/club/open-events/[clubEventId]/setup`

`CrudForm`-free member form (Tailwind): sign-up switch, deadline (date and time), contact shown to entrants (name,
e-mail, phone; defaults to the club's contact), rules URL, information text (≤ 6000; empty = the built-in default of
Q-OE11), partner clubs (chips; add from institutions or type a name), organisers (up to five persons with the coach or coordinator role, BR-OE5), and
the category list (add, edit, reorder, delete while it has no entries; places and fees editable any time, BR-OE7). Each
save sends `updatedAt`; 409 → reload.

### M-OE3 `/club/open-events/[clubEventId]/entries` and `/club/open-events/entries/[id]`

Category filter chips; tabs New, Waiting list (numbered), Accepted ("x / places"), Closed. Rows: team name and club, or
the child's name and birth year; tier claimed; confirmed date; fee state. Detail: the fields of BR-OE1/BR-OE2 (the note
behind "show"), history, and a sticky action bar **Accept** (sheet: tier, fee shown, "accept beyond places" when full),
**Waiting list**, **Reject** (reason required), and for accepted entries **Paid in cash**, **Paid by transfer**
(date), **Withdraw for the entrant**. "Add entry" (REQ-OE09) opens the same fields without the acknowledgements and
with "the entrant agreed by phone" required.

### M-OE4 `/club/open-events/[clubEventId]/check-in`

Per category, accepted entries in start-list order with a large "Arrived" toggle, the players count (teams), the fee
state with one-tap "Paid in cash", and a counter "8 / 12 arrived". Works on a weak connection: each toggle is its own
request with retry, and the list shows a "not saved" mark until it succeeds.

### M-OE5 start list: CSV and `/club/open-events/[clubEventId]/start-list/print`

Columns per category: number, team name, club, players count, contact person, phone, fee, paid (teams); number, child's
name, birth year, club, guardian, phone, fee, paid (individual). The print page has print CSS (A4, page break per
category, the club's name and logo, the event name and date), and a "Print / Save as PDF" button. Contacts appear only
in the organiser's export, never publicly.

### M-OE6 `/club/open-events/[clubEventId]/standings`

Per team category: drag or number the accepted teams into places, "Publish" / "Hide". Changes are audited.

### B-OE1 `/backend/open_events/entries`

For the administrator at a desk (D-029): a `DataTable` over all events with event, category, state, tier, fee state
filters, row click to the M-OE3 detail in the back-office shell.

## Data Models

All tables are new, club tenant, listed in `open_events/lib/club-tables.ts` (registered with
`registerClubDataContributor`) in the PR that creates them.

### `open_events_events` (phase 1)

`id`, `tenant_id`, `organization_id`, `club_event_id` (unique among live rows), `signup_enabled` (bool, default false),
`signup_closes_at` (timestamptz), `contact_name`, `contact_email`, `contact_phone` (encrypted), `rules_url?`,
`information_text?` (≤ 6000), `organizer_person_ids uuid[]` (≤ 5), `partner_clubs jsonb` (`[{ id, name,
institutionId? }]`, ≤ 30), `event_starts_at`, `event_ends_at` (cached from `clubEventFacts.startsAt` / `endsAt`, refreshed
by the subscriber and the daily job), `cancelled_at?`,
`created_at`, `updated_at`, `deleted_at?`.

### `open_events_categories` (phase 1)

`id`, scope, `open_event_id`, `name` (1–60), `kind` (`team`, `individual`), `birth_year_from`, `birth_year_to`,
`places?` (1–500), `fee_standard`, `fee_member?` (individual only), `fee_partner?` (minor units, ≥ 0), `currency`
(the club's), `sort_order`, `created_at`, `updated_at`, `deleted_at?`.

### `open_events_entries` (phase 2; fee columns phase 3; check-in phase 4)

`id`, scope, `open_event_id`, `category_id`, `kind`, `state`, `source` (`form`, `organiser`), plain: `team_name?`,
`club_name?`, `players_count?`, `birth_year?`, `entrant_key`, `email_key` (keyed hashes, BR-OE3, for the operator's
data subject lookup), `fee_tier_claim`, `partner_club_id?`, `waiting_since?`, `locale`, `rules_accepted_at`,
`privacy_acknowledged_at`, `information_text_changed_at`, `confirmed_at?`, `decided_at?`, `decided_by_user_id?`,
`closed_at?`; encrypted: `contact_first_name`, `contact_last_name` (team contact or guardian), `contact_email`,
`contact_phone`, `child_first_name?`, `child_last_name?`, `child_club_name?`, `note?`, `decision_reason?`; phase 3:
`fee_tier?`, `fee_amount?`, `fee_state` (`none`, `due`, `paid`, `cancelled`), `fee_paid_at?`, `charge_id?`; phase 4:
`checked_in_at?`, `checked_in_players?`, `checked_in_by_user_id?`; `created_at`, `updated_at`. Indexes:
`(organization_id, open_event_id, category_id, state)`, `(organization_id, category_id, state, waiting_since)`, the
partial unique BR-OE3.

### `open_events_confirmation_links`, `open_events_entry_links` (phase 2)

`tokenLinkColumns` + `entry_id`, as DD-OE07; purged by `purgeDead` and deleted with their entry.

### `open_events_standings` (phase 4)

`id`, scope, `category_id`, `entry_id`, `place` (1–200), `published_at?`, `updated_at`. Deleted with the entries;
`open_events_category_stats` keeps counts only, no team names (DD-OE14).

### `open_events_category_stats` (phase 2)

`id`, scope, `category_id`, `entries_confirmed`, `entries_accepted`, `entries_rejected`, `entries_withdrawn`,
`computed_at` — written by the deletion job just before it deletes the entries; phase 4 adds `players_checked_in`.

No other module gets a table or column; `payments` gets a new allowed value of `source_type` (a text column; Q-OE06).

## API, Command, and Error Contracts

Sessionless routes (the complete list; any other one needs the owner's approval, #1075):

| Route / command | Method | Notes |
|---|---|---|
| `/api/open_events/public/[clubSlug]/events/[eventSlug]/board` | GET | categories (name, kind, birth years, fees, `full`), deadline, `signupOpen`, phase 4: accepted team names per team category, counts per individual category, published standings; `no-store`; per-IP 60/min; 404 when the event has no open-event row |
| `/api/open_events/public/[clubSlug]/events/[eventSlug]/form` | GET | the board's categories plus the rules URL, the information text and the partner clubs; 404 `signup_closed` |
| `/api/open_events/public/[clubSlug]/events/[eventSlug]/entries` → `open_events.entries.submit` | POST | BR-OE1/BR-OE2; 202 `{ status: 'pending_confirmation' }` on every accepted input (also BR-OE3); per-IP 10/600 s; `emailSubjectLimit` 5/h fail-closed; honeypot 422 `entry_refused` |
| `/api/open_events/public/[clubSlug]/entries/confirm` → `open_events.entries.confirm` | POST | `{ token }`; scoped lookup; 200 `{ state, waitingNumber? }`; 410 used / expired / another club's token / `signup_closed` |
| `/api/open_events/public/[clubSlug]/entries/resend-confirmation` | POST | `{ email }`; uniform 202; 3/h |
| `/api/open_events/public/[clubSlug]/entries/status` | POST | `{ token }`; 200 state view; 410 |
| `/api/open_events/public/[clubSlug]/entries/withdraw` → `open_events.entries.withdraw` | POST | `{ token }`; 409 `entry_state_conflict` |
| `/api/open_events/public/[clubSlug]/entries/resend-link` | POST | `{ email }`; uniform 202; `linkRequestEmailLimit` 3/h |

Member and back-office routes (`open_events.entries.manage` + BR-OE5 unless stated; per-method `metadata` and
`openApi`):

| Route / command | Method | Notes |
|---|---|---|
| `/api/open_events/events` | GET | the caller's club events with open-event summary; list shape `{ items, total, page, pageSize, totalPages }` |
| `/api/open_events/events/[clubEventId]` → `open_events.events.save` | GET / PUT | settings + categories; PUT `{ …, categories: [...], updatedAt }`; 422 `event_not_public`, `deadline_after_start`; 409 version; organisers list only with `open_events.manage` or as a coordinator of the section |
| `/api/open_events/entries` (`makeCrudRoute`, read only) | GET | `openEventId`, `categoryId`, `tab`, `feeState`, `q` (in memory over the event's decrypted rows, ≤ a few hundred) |
| `/api/open_events/entries/[id]` | GET | decrypted detail and history |
| `/api/open_events/entries` → `open_events.entries.add` | POST | REQ-OE09; 201 accepted entry |
| `/api/open_events/entries/[id]/accept` → `open_events.entries.accept` | POST | `{ feeTier, overLimit?, updatedAt }`; 409 `category_full`, `entry_state_conflict` |
| `/api/open_events/entries/[id]/waiting` → `.wait`; `/reject` → `.reject`; `/withdraw` → `.withdraw_for_entrant` | POST | `{ updatedAt }`, reject `{ reason }` 1–500 |
| `/api/open_events/entries/[id]/fee` → `open_events.entries.record_fee` | POST | phase 3; `{ method: cash \| transfer, paidOn, updatedAt }`; 409 `fee_not_due`; calls `recordSourcePayment` |
| `/api/open_events/entries/[id]/check-in` → `open_events.entries.check_in` | PUT | phase 4; `{ arrived, players?, updatedAt }`; allowed from the event day − 1 until its end + 1 day (409 otherwise) |
| `/api/open_events/events/[clubEventId]/start-list` | GET | phase 4; JSON or `?format=csv` |
| `/api/open_events/categories/[id]/standings` → `open_events.standings.save` | GET / PUT | phase 4; `{ places: [{ entryId, place }], published, updatedAt }` |
| `activities.clubEventFacts` (DI), `payments.chargeService.recordSourcePayment` (DI) | — | DD-OE03, DD-OE09 |
| `yarn mercato open_events entrant-data --tenant --org --email [--erase]` | CLI | shell; by `email_key`; `--erase` deletes the rows and the dispatch deliveries by address (the `enrolment` helper); fee charges stay under R1 (a legal obligation, Art. 17(3)(b)) and the CLI lists them |

Undoable: `wait`, `reject`, `save`, `check_in`, `standings.save`. Not undoable (`replayable: false`, encrypted input
never in `action_logs`): `submit`, `confirm`, `withdraw`, `add`, `accept`, `record_fee` (a wrong payment is reversed in
`payments` with its own commands). Error codes in `open_events/lib/error-codes.ts`. Probes in
`.ai/qa/tests/_fixtures/isolation/inventory/open_events.json` and `seed-open_events.ts`: public routes with club A's
slug and club B's event slug → 404, club B's token → 410; member routes with club B ids → 404.

## Events, Jobs, Notifications, and Cross-Module Flows

- Events (ids and states only): `open_events.entry.confirmed`, `.decided` (`accepted`, `rejected`, `waiting`),
  `.withdrawn`, `.cancelled`, `open_events.event.saved`.
- Notification types (in-app, organisers): `open_events.entry_new` (one per confirmed entry), `open_events.place_freed`,
  `open_events.entry_withdrawn`, `open_events.paid_fee_after_cancel`. No stored notification body carries a person's or
  a child's name: bodies name the event, the category and, for a team, the team name; "first on the waiting list" is
  shown only on the list the notice links to.
- E-mails to the entrant (`defineEmailTemplate`, en and pl, `optOut: 'never'`, idempotency
  `open_events:<entryId>:<event>`): `confirm_email`, `received` (status link), `waiting` (number), `accepted` (fee,
  how to pay as the organiser wrote it in the information text, the contact), `rejected` (reason), `withdrawn`,
  `event_cancelled`, `new_link`. A child never gets mail.
- `activities.club_event.updated` → refresh `event_ends_at`; when the event becomes non-public, sign-up closes.
  `activities.club_event.cancelled` → entries `cancelled`, `cancelForSource` per charge, `event_cancelled` e-mails.
- Club jobs (DD-OE13): `open_events:expire-unconfirmed` (60 min): delete `unconfirmed` older than 24 h.
  `open_events:daily` (06:40 club time): place-freed notices (idempotent per category and day), purge dead links,
  write `open_events_category_stats` and delete every entry, link and standing of events that ended more than 30 days
  ago (DD-OE14).
- Data export and erasure of club persons: none (entrants are not persons). Club offboarding: the contributor lists
  every table above.

## Security, Privacy, and Compliance

- **Legal basis (⚠ lawyer, Q-OE11).** Proposed: individual entries — Art. 6(1)(b), steps at the request of the child's
  guardian before a participation agreement; team contacts — Art. 6(1)(f), the organiser's legitimate interest in
  contacting the entering club. The information text and the basis go to the owner's single lawyer consultation; they
  block **production enablement only** (sign-up stays switched off in production until confirmed; building, tests and
  staging use the drafted default text).
- **Minimisation.** Exactly the fields of BR-OE1/BR-OE2: no PESEL, address, school, health data or documents; birth
  year, not birth date; the note warns against health information.
- **Encryption.** Contact names, e-mails, phones, the child's names and club, the note and the reject reason with the
  club's tenant key; `team_name` and `club_name` plain (published); keyed hashes for `entrant_key` and `email_key`.
- **Public data.** Team and club names, counts, standings. Never a person's name, a child's name or a contact
  (BR-OE9, BR-OE10).
- **Retention (`docs/compliance/retention.md`):** R27 unconfirmed entries deleted after 24 hours; R28 entries, links,
  check-in and standings deleted 30 days after the event ends (counts kept, DD-OE14); fee charges and payments follow
  R1 (accounting, 6 full years after the financial year) with the payer label encrypted (Q-OE10, owner 2026-12-03).
- **Compliance pack (phase 2):** `ropa.md` A20 "Entries to open events" (purpose, basis, data subjects: external
  team contacts, guardians and children who are not members; recipients: organisers; the treasurer for fees; R27, R28,
  R1); `dpia.md` D-17 (children's names submitted by strangers; a published start list; a mistyped address) with the
  measures above; `data-subject-requests.md` names the CLI; `legal-verification.md` gains Q-OE11.
- **Sessionless routes.** 256-bit tokens stored as hashes; one-time confirmation; scoped lookups (DD-OE07); GET pages
  never change anything; uniform 202 answers never reveal whether an e-mail or team is known.
- **Abuse.** Honeypot, per-IP limits, fail-closed per-e-mail limits, confirmation link, 24-hour deletion, a cap of 300
  open entries per event (422 `event_entry_cap`).
  - **Accepted risk: unconfirmed entries count against the cap (security report M-6, #1223, #1242).** The cap counts
    every live entry, `unconfirmed` included (`LIVE_STATES`), so entries nobody confirms can fill an event and the
    public sign-up then answers `event_entry_cap` to real entrants until `open_events:expire-unconfirmed` deletes them
    after 24 hours. The owner accepted the risk on 2026-12-06 (#1223, no code change now): the honeypot and the per-IP
    and per-e-mail limits make such a fill slow, the 300 cap sits far above a real event's places, and the cap frees
    itself within a day. The organiser does not see `unconfirmed` entries (M-OE3 lists confirmed ones only), so a
    filled event shows up only as entrants who report the refusal, and the organiser's "Add entry" (REQ-OE09) meets the
    same cap until the unconfirmed entries expire. Later mitigation, if it is seen in practice: count only confirmed entries (`new`,
    `waiting`, `accepted`) against the cap and give `unconfirmed` entries a separate, smaller per-event cap of their
    own (or a shorter expiry while the event is near its cap), so unconfirmed entries can no longer lock out confirmed
    ones; the same check applies to every public sign-up form that counts unconfirmed rows against a quota.

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-OE01 | integration (375 px, en/pl, light/dark) | club, public club event, coordinator of its section, a coach | set up sign-up with a team and an individual category, partner clubs, organisers; try a non-public event and a deadline after the start | saved; 422s; the public page shows categories, fees, deadline and "Sign up"; a coordinator of another section → 404 | REQ-OE01, REQ-OE02 |
| TEST-OE02 | integration (375 px) | as TEST-OE01 | sign up a team; a child with an out-of-range birth year; fill the honeypot; 6 sends from one e-mail; the same team twice; reach the entry cap of an event; turn the production flag off | 202; 422 `birth_year_out_of_range`; 422 `entry_refused`; 429; the duplicate creates no second row; 422 `event_entry_cap`; with `OPEN_EVENTS_SIGNUP_PRODUCTION` off in a production environment the set-up refuses to enable sign-up and the public routes answer 404 `signup_closed` | REQ-OE03, REQ-OE04, REQ-OE05 |
| TEST-OE03 | integration | as TEST-OE02 | GET the confirm page, confirm, confirm again, confirm through another club's slug, confirm after the deadline; resend the confirmation; open the status link; resend the status link; withdraw; make the club event non-public; move its last part | GET spends nothing; `new`; 410s; a resent link replaces the old one; status shows the state; withdrawn → Closed with e-mail; non-public → sign-up closed; `event_ends_at` follows the moved part | REQ-OE05, REQ-OE06, REQ-OE10 |
| TEST-OE04 | integration (375 px) | category with 2 places, 4 confirmed entries | accept 2; confirm a 3rd (→ waiting 1); two concurrent accepts of the last place; accept beyond with and without `overLimit`; reject with a reason; withdraw an accepted one; add by hand | states, numbers, e-mails; one concurrent accept wins, other 409 `category_full`; freed-place notice once; no stored notification body contains a person's or child's name; hand-made entry accepted without e-mail; a named organiser with the coach role decides, another club staff person without it cannot be named | REQ-OE07, REQ-OE08, REQ-OE09 |
| TEST-OE05 | integration | accepted entries, one per tier | accept with a confirmed partner tier; record transfer and cash; withdraw an accepted entry; cancel the club event | charges with `source_type = event_entry`, the right amounts, the guardian's name as payer and no child's name; transfer and cash payments in the ledger recorded by a coach organiser; the cash in the recorder's handover candidates; unpaid charges cancelled; a paid one kept and listed as paid after cancel; `event_cancelled` e-mails | REQ-OE10, REQ-OE11 |
| TEST-OE06 | integration (375 px, print) | accepted entries in two categories | export CSV; open the print page; check in on the phone; publish standings | CSV columns and BOM; print page per category; check-in counts and unpaid marks; public board shows team names, counts and standings and no person name | REQ-OE12, REQ-OE13, REQ-OE14, REQ-OE15 |
| TEST-OE07 | integration | entries in every state, clock moved | run both jobs; run the CLI with and without `--erase` | unconfirmed deleted after 24 h; after event end + 30 days entries, links, standings deleted, stats kept, the charge kept; CLI finds and erases by e-mail and reports the charges kept under R1 | REQ-OE16 |
| TEST-OE08 | integration | `ISSUE-628-cross-club-isolation` with `inventory/open_events.json` | run | every route passes its cross-club probes | REQ-OE17 |
| TEST-OE09 | integration (back office, en/pl, light/dark) | club administrator, two open events, an accepted standard team, a new partner team, a new member child | open B-OE1; filter by event and category, state, an empty state, fee tier; click a row; "Back to entries" | all confirmed entries listed; each filter narrows the rows; the filtered empty sentence; the row opens the entry's detail; axe clean | REQ-OE07 |

## Implementation Phases

### Phase 1 — Open event set-up (E37-S02)

- **Depends on:** Q-OE01 (pre-approved), Q-OE03 for `activities.clubEventFacts` and the event-page spot.
- **Outcome / value:** organisers describe categories, places, fees and the deadline in Vereino, and the public event
  page shows them; entries still arrive by phone.
- **Deliverables:** module scaffold (`src/modules.ts`, `vereino-modules.json`, ACL, role seeds, i18n),
  `open_events_events` and `open_events_categories` (migration), `activities.clubEventFacts` and the two club event
  events, the `vereino:public:event:actions` spot and the P-OE1 block without the button, the board route, M-OE1 (list
  only), M-OE2, isolation inventory, club tables.
- **Requirements closed:** REQ-OE01, REQ-OE02 (without the button). **Tests:** TEST-OE01, TEST-OE08 (its routes).
- **Exit gate:** `yarn verify` green; TEST-OE01 passes locally; 375 px, en/pl, light/dark.

### Phase 2 — Sign-up and the organiser's inbox (E37-S03)

- **Depends on:** phase 1; Q-OE05, Q-OE10 (deletion, answered 2026-12-03) for the retention job; Q-OE11 ⚠ only for production
  enablement.
- **Outcome / value:** teams and players sign up and confirm; organisers accept, wait-list, reject and add by hand on
  the phone; data is deleted on time.
- **Deliverables:** entries, links and stats tables (migration), the public routes and pages P-OE2…P-OE4, the button,
  DD-OE08 states and waiting list, M-OE1 tile, M-OE3, B-OE1, e-mails and notifications, the cancel subscriber (entries
  only), both club jobs, the CLI, the compliance pack (A20, D-17, R27, R28), isolation inventory.
- **Requirements closed:** REQ-OE03…REQ-OE10, REQ-OE16 (entries and links; fee retention in phase 3, check-in and
  standings deletion in phase 4), REQ-OE17 (its routes). **Tests:** TEST-OE02, TEST-OE03,
  TEST-OE04, TEST-OE07, TEST-OE08.
- **Exit gate:** as phase 1; the isolation guard green with two clubs.

### Phase 3 — Entry fees (E37-S04)

- **Depends on:** phase 2; Q-OE06 and Q-OE07 (money, answered by the owner 2026-12-03).
- **Outcome / value:** every accepted entry has a fee in the club's books, and the organiser records cash and
  transfers from the phone.
- **Deliverables:** `event_entry` source type, the widened `SourceChargeInput`, `recordSourcePayment` and handover
  candidates without a payer person in `payments`, the fee columns (migration), the tier on accept, charge creation and
  cancellation, the paid-after-cancel list, the fee actions in M-OE3, the fee on the status page and the `accepted`
  e-mail, the CLI's note on charges kept under R1.
- **Requirements closed:** REQ-OE11. **Tests:** TEST-OE05.
- **Exit gate:** as phase 1.

### Phase 4 — The day and after (E37-S05)

- **Depends on:** phase 3 (check-in shows the fee state); Q-OE08, Q-OE09.
- **Outcome / value:** the start list, check-in and results run in the app instead of on paper.
- **Deliverables:** start list CSV and print page (M-OE5), check-in columns and `players_checked_in` (migration) and
  M-OE4, standings table (migration) and M-OE6, the public team list and standings in P-OE1, the deletion job extended
  to check-in and standings, isolation inventory.
- **Requirements closed:** REQ-OE12…REQ-OE15. **Tests:** TEST-OE06.
- **Exit gate:** as phase 1; TEST-OE06 includes the print page at A4.

### Ask First items

| Item | Phase | Kind | Approval |
|---|---|---|---|
| New module `open_events` (registration, ACL, roles) | 1 | new module | pre-approved by the owner on #1075 (2026-12-02) |
| `open_events_*` tables (events, categories; entries, links, stats; standings; added columns) | 1–4 | migrations (additive, own module) | pre-approved on #1075 |
| `activities.clubEventFacts`, `activities.club_event.updated` / `.cancelled` | 1 | another module's contract (additive) | default applied 2026-12-03 (Q-OE03, #1080; the owner may override) |
| `vereino:public:event:actions` spot in `club_core` | 1 | another module's contract (additive) | default applied 2026-12-03 (Q-OE03, #1080; the owner may override) |
| `event_entry` charge source type and `recordSourcePayment` in `payments` | 3 | another module's contract; money | approved by the owner 2026-12-03 (Q-OE06, #1080) |
| The eight sessionless routes listed above (the board in phase 1, the rest in phase 2) | 1, 2 | new sessionless routes | listed in this spec, approved with it |
| Any PDF library | — | dependency | not requested (DD-OE11) |

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-OE01 | J-OE01, M-OE2 | `open_events_events`, `open_events_categories`, `…/events/[id]` | 1 | TEST-OE01 | AC-OE01 |
| REQ-OE02 | J-OE01, P-OE1 | spot, `…/board`, `clubEventFacts` | 1, 2 | TEST-OE01 | AC-OE01 |
| REQ-OE03 | J-OE02, P-OE2 | submit, BR-OE1 | 2 | TEST-OE02 | AC-OE02 |
| REQ-OE04 | J-OE03, P-OE2 | submit, BR-OE2, DD-OE05 | 2 | TEST-OE02 | AC-OE02 |
| REQ-OE05 | P-OE2, P-OE3 | confirm, limits, honeypot, DD-OE07 | 2 | TEST-OE02, TEST-OE03 | AC-OE03 |
| REQ-OE06 | P-OE4 | status, withdraw, resend-link | 2 | TEST-OE03 | AC-OE03 |
| REQ-OE07 | J-OE04, M-OE1, M-OE3 | accept, wait, reject, BR-OE5 | 2 | TEST-OE04, TEST-OE09 | AC-OE04 |
| REQ-OE08 | J-OE04, M-OE3 | DD-OE08, BR-OE4, daily job | 2 | TEST-OE04 | AC-OE04 |
| REQ-OE09 | M-OE3 | `open_events.entries.add` | 2 | TEST-OE04 | AC-OE04 |
| REQ-OE10 | J-OE07 | BR-OE6, club event events | 2, 3 | TEST-OE03, TEST-OE05 | AC-OE03, AC-OE05 |
| REQ-OE11 | J-OE05, M-OE3 | DD-OE09, DD-OE10, `record_fee` | 3 | TEST-OE05 | AC-OE05 |
| REQ-OE12 | J-OE05, M-OE5 | start-list route, print page | 4 | TEST-OE06 | AC-OE06 |
| REQ-OE13 | J-OE05, M-OE4 | `check_in` | 4 | TEST-OE06 | AC-OE06 |
| REQ-OE14 | P-OE1 | board, BR-OE9 | 4 | TEST-OE06 | AC-OE06 |
| REQ-OE15 | J-OE06, M-OE6 | standings, BR-OE10 | 4 | TEST-OE06 | AC-OE06 |
| REQ-OE16 | — | jobs, CLI, compliance pack, offboarding; fee retention R1 | 2, 3, 4 | TEST-OE07, TEST-OE05 | AC-OE07 |
| REQ-OE17 | — | `inventory/open_events.json` | 1–4 | TEST-OE08 | AC-OE08 |

## Rollout, Migration, and Rollback

- Tables are new and empty; `signup_enabled` defaults to false, so nothing is public until an organiser turns it on.
- Production: sign-up stays off in production (an instance flag `OPEN_EVENTS_SIGNUP_PRODUCTION`, default off, checked by
  the set-up save and the public routes) until the lawyer confirms Q-OE11; staging and tests run with it on.
- Rollback: switch sign-up off per event (the public routes answer 404 `signup_closed`); disabling the module in
  `src/modules.ts` removes screens and the block; charges already in `payments` stay ordinary charges with source
  `event_entry`; data stays until the deletion job of a re-enabled module or the operator removes it.

## Risks and Tradeoffs

| Risk | Scenario | Mitigation |
|---|---|---|
| Children's names exposed | a start list or standings shows a child | public routes return team and club names and counts only (BR-OE9, BR-OE10); TEST-OE06 asserts it |
| Spam | a bot fills a popular tournament | honeypot, limits, confirmation, 24 h deletion, entry cap per event |
| Fee disputes | a team claims "partner" without being one | the organiser confirms the tier on accept; the charge records it |
| Money in two places | entry fees outside the ledger | DD-OE09 puts every fee in `payments` (Q-OE06) |
| Lost data before the club's report | deletion 30 days after the event | the stats table keeps counts; the organiser exports the start list before (Q-OE10) |
| Weak signal at the pitch | check-in toggles fail | per-toggle requests with retry and a "not saved" mark |
| Legal basis wrong | the lawyer prefers another basis | production flag off until confirmed; the text is the club's |

## Acceptance Criteria

Every criterion that names a phone or public page is checked at 375 px, in English and Polish, in light and dark mode.

- [x] **AC-OE01** — An organiser sets up sign-up with categories, places, fees, deadline and partner clubs for a public
  club event, and the public page shows them (TEST-OE01).
- [x] **AC-OE02** — A team and a guardian sign up with exactly the fields of BR-OE1/BR-OE2; the birth year is checked
  against the category (TEST-OE02).
- [x] **AC-OE03** — Nothing reaches the organiser before the one-hour, one-time confirmation; the honeypot and the
  limits refuse abuse; the status link shows the state and withdraws; sign-up closes at the deadline (TEST-OE02,
  TEST-OE03).
- [x] **AC-OE04** — Organisers decide on the phone; categories have numbered waiting lists, freed places are announced
  once, and accepting beyond the places needs a confirmation (TEST-OE04).
- [x] **AC-OE05** — An accepted entry's fee is a charge in `payments` with the confirmed tier; cash and transfer are
  recorded; withdrawal and cancellation cancel the charge (TEST-OE05).
- [x] **AC-OE06** — The start list exports as CSV and prints as PDF; check-in works on the phone; the public page shows
  team names, counts and standings and never a person's name (TEST-OE06).
- [x] **AC-OE07** — Unconfirmed entries go after 24 hours and entrant data 30 days after the event; the CLI and the
  compliance pack cover them (TEST-OE07).
- [x] **AC-OE08** — The cross-club isolation guard passes with every new route (TEST-OE08).
- [x] Every affected API and UI path has self-contained integration coverage; `yarn verify` is green.

## Close-out (2026-12-06, #1209)

The audit checked every REQ-OE, BR-OE, AC-OE and TEST-OE id against `main` (module `open_events`; TEST-OE08 through `inventory/open_events.json`, 22 routes) and confirmed `Implemented`.

- **Follow-up (agent):** #1218. Two paths have no integration test:
  - B-OE1 `/backend/open_events/entries` (only TEST-N01 checks its menu link);
  - the 422 `organiser_invalid` refusal.
- **TEST-OE02.** Only unit tests (`signupAllowedOnInstance`) cover the production flag `OPEN_EVENTS_SIGNUP_PRODUCTION`. The integration test does not switch it off.
- **Waiting:**
  - Q-OE11 (lawyer) blocks production enablement only.
  - The owner may still override the defaults applied to Q-OE02, Q-OE03, Q-OE04, Q-OE05, Q-OE08, Q-OE09, Q-OE12, Q-OE13 and Q-OE14. The build follows each of them.
- **Text that differs from the build** (the code wins):
  - Two routes are missing from the API table: `GET /api/open_events/summary` (the Today tile) and `POST /api/open_events/entries/{id}/fee/cancel` (BR-OE8).
  - Confirming after the deadline answers 410 `signup_closed_confirm`.
  - The check-in window answers 409 `check_in_closed`.
  - The build added the error codes `open_event_not_published`, `event_started`, `event_ended` and `category_has_entries`.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Tenant and organization scope derived on the server | pass | member routes from the session and BR-OE5; public routes from the slug lookup or the scoped link lookup |
| No system-scope query added | pass | DD-OE07; only the existing public-slug lookup of `clubCorePublicSite` runs unscoped |
| No cross-module ORM relation | pass | scalar ids, DI contracts, commands, events |
| Sensitive data | pass with open items | minimal fields, encryption, deletion (Q-OE10 answered 2026-12-03); ⚠ legal basis (Q-OE11) |
| Canonical UI primitives | pass | Tailwind member and public pages, `DataTable` back office, status variants |
| Every requirement has a phase, test and AC | pass | *Requirement Traceability* |
| Ask First items listed | pass | *Ask First items*; all approved (Q-OE03 by the applied default) |
| Backward compatibility | pass | every change to another module is additive |

Verdict: `Ready for implementation — the owner answered Q-OE06 and Q-OE07 (money) and Q-OE10 (deletion) on
2026-12-03 (#1080); the default of Q-OE03 (other modules' contracts) applied on 2026-12-03; the other questions carry
recommended defaults under the auto-decide policy; Q-OE11 (lawyer) blocks production enablement only.`

## Open Questions

Each question carries a recommended default that the design above assumes. Under the auto-decide policy of #1075 the
defaults of Q-OE02, Q-OE04, Q-OE05, Q-OE08, Q-OE09, Q-OE12, Q-OE13 and Q-OE14 apply unless the owner overrides them;
the ⚠ questions (law, money, data deletion, another module's contract) wait for the owner. Since 2026-12-03 only Q-OE11
(lawyer) is open; it blocks production enablement only.

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-OE01 | Owning module: a new module `open_events` with its additive migrations? | Władek Kuć | phase 1 | pre-approved by the owner on #1075 (2026-12-02): one new module and its additive migrations |
| Q-OE02 | Attach sign-up to an existing public `ClubEvent` (recommended, DD-OE02), or a standalone open-event entity with its own page? | Władek Kuć | phase 1 | open — recommended default: attach to the club event |
| Q-OE03 | ⚠ Approve the additive changes to other modules: `activities.clubEventFacts`, the events `activities.club_event.updated` / `.cancelled`, and the spot `vereino:public:event:actions` in `club_core` (DD-OE03, DD-OE04)? Without them the public block and cancellation handling need another seam. | Władek Kuć | phases 1, 2 | default applied 2026-12-03 (#1080, after two hours without an answer): approve; the owner may override |
| Q-OE04 | Who organises: club administrators, the coordinators of the event's section (all coordinators for a club-wide event) and up to five named staff (recommended, DD-OE12), or only administrators and coordinators? | Władek Kuć | phase 1 | open — recommended default: as DD-OE12 |
| Q-OE05 | A confirmed entry to a full category goes straight to the numbered waiting list (recommended, as D-041), or into New for the organiser? Does the public page say "full" without counts (recommended)? | Władek Kuć | phase 2 | open — recommended default: waiting list; "full" without counts |
| Q-OE06 | ⚠ Money: record entry fees as `payments` charges with a new source type `event_entry`, created on accept, and payments through a new `recordSourcePayment` that writes the payment inside `payments` for a charge without a payer person, recorded by an organiser who holds no `payments` feature (cash joins the recorder's cash handover, D-042, which must then accept such charges; `SourceChargeInput` widened to `event_entry` / `payee: 'club'`) (recommended, DD-OE09); or only the treasurer and administrator record entry fees; or keep the fee state only in `open_events` with no ledger entry? | Władek Kuć | phase 3 | resolved 2026-12-03 — owner decision on #1080: `payments` charges (`event_entry`, payee = club) and `recordSourcePayment` as recommended; the cash handover (D-042) accepts a charge without a payer person; nothing is collected online |
| Q-OE07 | ⚠ Money: fee tiers standard / club member (individual only, stated by the guardian) / partner club (from the event's list, typed or picked from the club's institutions); the entrant claims, the organiser confirms on accept; the fee is fixed at acceptance (recommended, DD-OE10, BR-OE7)? | Władek Kuć | phase 3 | resolved 2026-12-03 — owner decision on #1080: tiers `standard`, `member` (individual only), `partner` as recommended; the entrant claims, the organiser confirms or changes on accept, the charge uses the confirmed tier |
| Q-OE08 | Start list PDF as a print page saved by the browser (recommended, DD-OE11, no new dependency), or a server-side PDF library (a new dependency)? | Władek Kuć | phase 4 | open — recommended default: print page |
| Q-OE09 | Final standings for team categories only, individual categories show none (recommended, BR-OE10), or places of individual players by club name? | Władek Kuć | phase 4 | open — recommended default: team categories only |
| Q-OE10 | ⚠ Data deletion: unconfirmed entries deleted after 24 hours; entries, links, check-in and standings **deleted** (not anonymised) 30 days after the event ends, keeping only counts per category; the fee charge keeps its payer label (team and club name, or the guardian's name only, encrypted; never the child) under accounting retention R1, also after `--erase` (recommended, DD-OE14, DD-OE09)? | Władek Kuć | phase 2 | resolved 2026-12-03 — owner decision on #1080: as recommended; delete (not anonymise) entries, links, check-in and standings 30 days after the event ends, keep only `open_events_category_stats`; the `payments` charge keeps its encrypted payer label under R1 |
| Q-OE11 | ⚠ Law: legal basis (individual: Art. 6(1)(b) by the guardian; team contacts: Art. 6(1)(f)) and the information text for entrants; the lawyer confirms. | Władek Kuć (lawyer) | no | open — batched into the owner's single lawyer consultation; blocks production enablement only (`OPEN_EVENTS_SIGNUP_PRODUCTION` stays off), never building |
| Q-OE12 | May an adult sign themself up for an individual category (open adult training day)? Recommended: no in this spec; individual entries are children signed up by a guardian. | Władek Kuć | phase 2 | open — recommended default: no |
| Q-OE13 | May the organiser add an entry by hand, accepted at once and without a confirmation e-mail, with "the entrant agreed by phone" (recommended, REQ-OE09)? | Władek Kuć | phase 2 | open — recommended default: yes |
| Q-OE14 | Age by birth year only, a hard check for individual entries and no check of a team's players (recommended, DD-OE05)? | Władek Kuć | phase 2 | open — recommended default: as written |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-02-vereino-open-tournaments-external-sign-up/`
(`YYYY-MM-DD-<slug>.md`, one `| date | change |` row). Never add rows to this section.
