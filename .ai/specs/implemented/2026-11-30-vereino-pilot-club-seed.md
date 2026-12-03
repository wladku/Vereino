# Pilot club seed command: a living fictional club for coaches who test Vereino

**Date**: 2026-11-30
**Status**: Implemented (Open Questions answered by the owner on #968, 2026-11-30; every phase landed: #991, #1000 and the phase 3 PR of #968)

> Related: #968 (this story). Reused: `club_core create-club` (`club_core/cli.ts`, `club_core/services/create-club.ts`), the operator commands of a leaving club and their shell-only slug lookup `lookupClubForOffboarding` (`club_core/data/queries.ts`, many-clubs spec phase 4, #632), the club data contributor tokens (`foundation/lib/club-data.ts`, `foundation/services/club-data.ts`), the account helper `createAccount` (`foundation/services/accounts.ts`), the invitation link and QR code (`.ai/specs/implemented/2026-11-26-vereino-invitation-link-and-qr.md`, #888), the deployed-host variables of the VPS spec (`.ai/specs/2026-11-29-vereino-own-vps.md` DD-H08, `packages/app/scripts/vereino-boot-env.mjs`), the training outlines spec (`.ai/specs/2026-11-23-vereino-training-outlines-and-medical-expiry.md`). Code read: `club_core/services/offboarding-cli.ts` (`liveClub`, `execute`), `foundation/services/authorize-scoped.ts` (`jobCommandContext`), `people/commands/accounts.ts`, `people/commands/persons.ts`, `people/commands/guardianships.ts`, `people/lib/people-rules.ts` (`CONSENT_KINDS`), `groups/commands/{groups,memberships,external-teams,seasons}.ts`, `activities/lib/activities-rules.ts` (`generationWindow`), `activities/lib/policy.ts`, `activities/lib/substitutions.ts` (`UNSETTLED_AFTER_HOURS`), `activities/commands/{jobs,check-off,attendance,occurrences,events,score}.ts`, `training/commands/{outlines,shared}.ts`, `payments/commands/{fees,generate,ledger}.ts`, `communication/commands/threads.ts`, the integration fixtures `club.ts`, `attendance.ts`, `declaration-links.ts`, `payments.ts`, `docs/ops/clubs.md`. Identifiers: requirements `PL-REQ-01…`, decisions `PL-D01…`, questions `Q-PL01…`, tests `TEST-PL01…`, acceptance `PL-AC-01…`.

## TLDR

One operator command, `yarn mercato club_core seed-pilot --slug <slug> --profile <path> [--dry-run]`, turns a club that `club_core create-club` just made into a **pilot club with a living history**: a section and its groups, fictional children and guardians, a test coach and a test parent account in the invited state (no e-mail sent), four weeks of past training with attendance, a past match, upcoming matches and absences, outlines, last month's paid and unpaid fees and group threads, all dated relative to the first run. It replaces the maintainers' throw-away scripts (copied administrator cookie, hand-written SQL, one write into the wrong club), refuses production, writes only into the club the slug names, and a second run changes nothing. Each module writes its own records through a registered **pilot seed contributor**, and a small ledger table in `club_core` records every seeded record by a natural key.

## Problem Statement

- Coaches of prospective clubs test Vereino on staging. An empty club shows them empty tiles: no sessions, no attendance reminder, no fees, no threads. They do not type a season of data before they judge the product.
- Today the maintainers seed a pilot with two throw-away scripts that call the HTTP API with a copied administrator session cookie, plus hand-written SQL for what the API refuses (past sessions, past declarations). The last pilot took three sessions, the cookie was copied three times, and one run wrote into the wrong club before a guard was added (#968).
- The API refuses history on purpose: series create sessions only from today (`generationWindow`), declarations close at the start (`declaration_closed`), check-off and scores are for the session's own time, outlines lock 72 hours after a session (`outline_locked`), and thread creation always e-mails recipients. A seed must not loosen any of these rules for real users.
- Several create commands need a signed-in club administrator (`scope_denied` for a job context), so a CLI cannot drive them as they stand.

## Overview and Success Measures

- **Primary outcome:** a maintainer prepares a pilot club on staging with two commands (`create-club`, `seed-pilot`) and no copied cookie, no SQL, in under five minutes.
- **Leading indicators:** pilot clubs seeded per month; runs refused by a guard (wrong slug, production, not a fresh club) — each a write that did not happen.
- **Baseline:** three working sessions and one write into the wrong club for the last pilot (#968).
- **Market / product reference:** Spond, TeamSnap and Heja give demo teams with sample events; Rails/Laravel seeders and Stripe test fixtures show the idempotent, keyed seed pattern. Adopted: deterministic, keyed, re-runnable seed with a dry run; a fictional dataset in a real tenant. Rejected: a shared "demo tenant" every pilot signs into (coaches must see their own club name and crest) and data generated in the browser.

## Goals

- **PL-REQ-01** — `club_core seed-pilot --slug <slug> --profile <path>` seeds the club whose public slug is `<slug>` and no other tenant; an unknown, deleted or mismatched slug writes nothing and exits non-zero.
- **PL-REQ-02** — The command runs only on staging and on a developer or test machine (an allow-list); anywhere else, production included, it refuses before reading the profile.
- **PL-REQ-03** — `--dry-run` prints the plan with counts per record kind and writes nothing; a second run (on any day) creates and changes nothing.
- **PL-REQ-04** — The profile JSON sets the club display data, the main place, one section with its groups, the opponent's name, the two test e-mails and optional real contact data; a fictional example lives in `docs/ops/`.
- **PL-REQ-05** — Fictional people: N children per group (default 9) born in the group's years, one guardian each without e-mail or phone; "Rodzic Testowy" (test parent e-mail) as guardian and main payer of one child in each of the first two groups; "<First name> Trener (test)" (test coach e-mail) coaching every group; one more coach without an account; consents regulations and trips yes, image no; no medical dates.
- **PL-REQ-06** — The test coach and test parent accounts exist in the invited state and no invitation e-mail is sent; the club's coach activates them with the invitation link and QR code (#888).
- **PL-REQ-07** — Training history: weekly series per group; the previous four weeks of sessions exist as past sessions with attendance checked off (present / late / absent) and part of the absences declared by the guardian before the start; the last past session of the first group stays unsettled (older than 24 h); one past match of the first group with a score and attendance.
- **PL-REQ-08** — Upcoming: two guardian-declared absences on the next session of each group; one session in the second week cancelled with a reason; one match per group about 12 days ahead with the confirmation deadline two days before; the test coach has a session today or tomorrow (a one-off session tomorrow when no group trains on either day).
- **PL-REQ-09** — Training outlines: a series outline on the first group's series, copied into its upcoming sessions, and a session outline on the next session of the second group.
- **PL-REQ-10** — Fees: a monthly fee per group; the previous month's charges all paid (transfer or cash, paid in the first ten days of that month) except three; the current month's charges open.
- **PL-REQ-11** — Messages: two group threads per group with one or two follow-ups each, authored by the test coach, and one club-wide announcement; the seed itself notifies nobody (later scheduled jobs follow their normal rules, see *Risks*).
- **PL-REQ-12** — stdout carries one JSON summary: ids, counts, the test children and their groups, the past match, the unsettled session, the upcoming matches, the cancelled session, the outline topics, the thread subjects and the three unpaid children.

## Non-goals

- Real people of any kind, real children, real contact data (unless the operator passes the club's own public contact data).
- Creating the pilot club's own administrator (a real person: real birth date, invitation to a third party); the operator adds that person by hand.
- Online payments, medical certificate dates (they need the guardian's own medical consent, which a club or a seed must never give), image consents.
- Logo upload (by hand or through the existing logo API).
- Removing a seed (`--remove`) or re-anchoring the history to a later day; a new pilot is a new club.
- Loosening any API rule (past sessions, closed declarations, outline lock, future payments) for requests.

## Proposed Solution

1. **The command** — `club_core/cli.ts` gets `seed-pilot` next to `create-club`, same output style: one JSON line with `status` (`seeded`, `unchanged`, `dry-run`, `refused`, `invalid`), exit code 1 for every status but the first three. Arguments: `--slug` (required), `--profile` (required, path to a JSON file), `--dry-run`. There is no date argument: every module the seed touches (the session generator, the account age check, the unsettled check, payment dates) reads the real clock, so the seed does too and the tests assert relative to the real date.
2. **Guards, in this order, before any write** (PL-D02, PL-D03, PL-D07):
   1. environment, an **allow-list** (Q-PL01): the command runs only when `VEREINO_ENVIRONMENT` is `staging`, or `RAILWAY_ENVIRONMENT_NAME` is `staging`, or neither deployed-host variable is set and `OM_INTEGRATION_TEST` is on (a developer machine or the integration runner; #1050 replaced "neither set" by this explicit marker, since a shell without the variables may still point at a production database; the boot check refuses `OM_INTEGRATION_TEST` on a deployed host). Anything else — `production`, an unknown Railway environment name, a shell with no marker — is refused `environment_refused` with the value it saw. Pure function `pilotSeedEnvironment(env)` in `club_core/lib/pilot-seed/environment.ts`;
   2. profile: parse and validate against `pilotProfileSchema` (zod, `club_core/lib/pilot-seed/profile.ts`, fields below); every problem listed in one `invalid` answer;
   3. club: `lookupClubForOffboarding(em, slug)` and `liveClub` (shell only, the one read of a public slug across tenants that the operator commands already use; Q-PL03); unknown or deleted → `refused` with `club_not_found` / `club_deleted`; every further read and write narrows to the found `tenantId` and `organizationId`;
   4. lease: the ledger row `lease` (value = expiry, 30 minutes) is taken in its own short transaction; a live lease of another run → `refused` `seed_running`; the lease is released at the end and expires on its own after a crash;
   5. fresh club: on a first run (no ledger anchor for the club) every contributor's `preflight(em, scope)` must answer empty — `club_core` checks sections, `groups` checks groups (each module reads only its own tables) — else `refused` `club_not_fresh`; a later run needs the anchor and ignores records the ledger does not list (Q-PL07).

   **Profile fields** (`pilotProfileSchema`): `club` { `shortName`, `description`, `accentColor` (`#rrggbb`), `mainPlace` { `name`, `address` }, `contact` { `email`?, `phone`? } — omitted contact data become `kontakt@<slug>.example` and `600 000 0xx` placeholders }; `section` { `name`, `publicDescription`, `publicConditions` }; `groups` (1–6) [{ `name`, `kind` (`team`), `ageCategory` (a label of the club's age-category dictionary, seeded with `groups seed-age-categories` when empty), `birthYears` (1–3 years), `weekdays` (1–4 of `mon`…`sun`), `start`, `end` (`HH:MM`, start before end), `monthlyFee` (PLN, 0–2000, two decimals) }]; `opponentName`; `accounts` { `coachFirstName`, `coachEmail`, `parentEmail` }; `childrenPerGroup` (1–20, default 9). Unknown keys are refused. The two e-mails must differ.
3. **A deterministic plan** — pure functions in `club_core/lib/pilot-seed/` build the whole plan from `(slug, profile, anchorDate, clubTimezone)`: names (fixed Polish first-name and surname lists combined by a seeded generator from a hash of the slug), birth dates in the group's years, session dates, attendance outcomes, which absences were declared, the three unpaid children, thread texts (Polish, from a fixed list in the plan module, not the i18n catalogs: this is data, not UI). Every planned record has a **natural key** (`group:<index>`, `child:<group>:<n>`, `guardian:<group>:<n>`, `occurrence:<group>:<date>`, `match:past:<group>`, `charge:<group>:<n>:<YYYY-MM>`, `thread:<group>:<n>` …). The plan is the dry run's output and the input of the writers; it carries no ids.
4. **The anchor** — the first run stores its date (club timezone) as the anchor in the ledger; every later run rebuilds the plan from that anchor, so a re-run on any day is a no-op (Q-PL06). "Previous four weeks", "next session", "12 days ahead", "today or tomorrow" are all relative to the anchor; the history ages naturally after the first run, and the today-or-tomorrow guarantee holds on the anchor day only (a re-run on a later day adds no session). History covers the 28 days **before** the anchor day; sessions on the anchor day and later belong to the series generator (`generationWindow` starts at today), so the two writers never meet on `activities_occurrences_slot_unique`.
5. **Pilot seed contributors** (PL-D04) — each module that owns seeded records registers a contributor under the optional DI token `club_core.pilotSeed.<module>` through a foundation helper `registerPilotSeedContributor` (same pattern as `registerClubDataContributor`): `{ module, steps: { name, order, apply(em, scope, plan, ledger) }[], preflight?(em, scope) }`. The plan and ledger types live in `foundation/lib/pilot-seed.ts` next to the registry and are exported from `@/modules/foundation`, so contributors import them like any foundation helper. The orchestrator (`club_core/services/pilot-seed.ts`) resolves the contributors with `hasRegistration` and runs their steps in a fixed order: `club_core.club` (settings, place, section) → `groups.structure` (season, groups, opponent) → `people.persons` (persons, guardianships, consents, coach role assignments) → `groups.memberships` → `people.accounts` (the two accounts, then the role sync of both test persons) → `activities.calendar` (series, history, attendance, the past match) → `activities.sessions` (the generator, next sessions with declared absences, cancellation, upcoming matches, one-off) → `training.outlines` (series and session outline) → `training.outline_copies` (`sync_sessions`) → `payments.fees` (fees, charges, payments) → `communication.messages` (threads, announcement). A contributor writes **its own module's entities only**, through its module's data layer and shared validation (`lib/` rules, the same unique constraints), and asks the ledger for each key first: a key already in the ledger is skipped and counted `existing`. A contributor that needs another module's ids reads them from the ledger, never from that module's tables.
6. **Crash-safe idempotency** — a record and its ledger row are written in the same transaction wherever the contributor writes directly. Where a step goes through a job command that runs its own transaction, the record has a natural unique key, and a key missing from the ledger is first looked up by that key and **adopted** (ledger row written, counted `existing`) instead of created again: persons by `externalId = pilot:<item key>` (`people_persons_org_external_id_hash_unique`, `assertExternalIdAvailable`), test accounts by the user with that e-mail in the club's tenant (adopted, never refused as `email_taken`; the platform keeps e-mails unique per tenant, so a user of another club with the same address is no conflict), occurrences by (series, date), outlines by session or series, charges by (fee, person, period). So a run that crashed between a record and its ledger row continues cleanly (TEST-PL07).
7. **Commands where a job context is accepted, direct writes where it is not** (PL-D05) — contributors call the existing command through `jobCommandContext` where it accepts the `system_job` grant (`people.persons.create`, `people.guardianships.create`, `activities.occurrences.generate`, `training.outlines.sync_sessions` with the upcoming session ids passed explicitly, because the generator ran before the outline existed and the event-driven copy found nothing). Where a command needs a signed-in club user (club settings, place, sections, groups, memberships, role assignments, events, check-off, declarations, cancellation, score, fees, charges, payments, threads), the contributor writes through the module's repository code and emits no domain events, so no e-mail, push or in-app message leaves at seed time. Two subscriber effects the seed needs are called directly instead: the platform roles of both test persons (`people.roleSync.syncPersonRoles`, which `people/subscribers/sync-auth-roles.ts` and `groups/subscribers/sync-member-roles.ts` normally run) after their memberships and accounts exist. Fees and charges are written through the payments module's own generation path (`writeGeneration` in `payments/services/generation.ts`, moved there from `payments/commands/generate.ts` in phase 3, so `ChargeGeneration` rows exist for both months and the daily `payments.charges.generate_due` job sees the current month as generated); seeded cash payments take receipt numbers under `lockReceiptNumbering` like any cash payment, so `payments:verify-invariants` stays clean. Check-off writes `actual`, `marked_by_person_id` (the test coach) and `marked_as_role` (`coach`) as the check-off command does; a guardian's declaration writes `declared = no` with declaration source `link` (the guardians have no accounts; a declaration link is how such a guardian answers) and a declaration time before the start. The API rules that refuse history stay as they are; the past-dated rows are written only by contributor code, which no route reaches. Contributors are registered from `di.ts`, so a helper they share with a command (`writeGeneration`, `assertExternalIdAvailable` in `people/commands/persons.ts`, the account creation body) first moves out of the command file into the module's `services/`, `data/` or `lib/` (`di-commands:check`, lesson `di-reaches-no-command-file`); the command keeps calling it.
8. **Accounts without e-mail** (Q-PL05) — the body of `people.persons.create_account` (person lock, `account_exists`, age policy, desired roles, `createAccount`, link back to the person) moves into a `people` service `createPersonAccount(em, scope, input, { sendInviteEmail })`; the command calls it with `true` (behavior unchanged) and the pilot contributor with `false`. `foundation/services/accounts.ts` `createAccount` gets the optional input `sendInviteEmail?: boolean` (default `true`). The platform command `auth.users.create` refuses a user with neither a password nor the invitation e-mail, so with `false` `createAccount` writes the user the way the platform's own tenant setup (`setupInitialTenant`) writes a first administrator: confirmed, no password (the invited state of `accountState`), the roles linked, no reset token and no e-mail (found in phase 1, #968). No route or command input exposes the switch. The test persons get the test e-mails and fictional adult birth dates (1985–1990) so the age policy holds; the accounts are invited (never signed in) and the club's coach gives the links with "Link z zaproszeniem" and the QR code.
9. **The ledger** (Q-PL02) — new table `club_core_pilot_seed_items` (`ScopedEntityBase`: `id`, `tenant_id`, `organization_id`, `created_at`, `updated_at`; `item_key` text, `module` text, `entity` text, `record_id` uuid null, `value` text null). Unique on (`organization_id`, `item_key`). The anchor is the row `anchor` (`value` = the anchor date), the lease the row `lease` (`value` = expiry; deleted when the run ends). The ledger is the "seeded" marker the story asks for: every seeded record is findable by its key and id, without a column on eight modules' tables. The table joins `CLUB_CORE_CLUB_TABLES`, so `export-club` and `delete-club` cover it (otherwise they refuse with `tables_not_covered`).
10. **Summary** — after the last contributor the orchestrator prints the JSON summary of PL-REQ-12 (ids from the ledger, display names from the plan). A dry run prints the same shape with `planned` counts and no ids.
11. **Docs** — `docs/ops/pilot-club.example.json` (a fictional club, `.example` e-mails, `600 000 0xx` phone placeholders) and a section "Pilot club on staging" in `docs/ops/clubs.md`: the two commands, the profile, the guards, what the coach sees (Today tiles, the Obecność reminder, the calendar, fees, threads) and how the coach activates the test accounts.

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| PL-D01 One operator CLI command in `club_core`, next to `create-club` | runs wherever the app runs (Railway staging, the VPS); no cookie, no HTTP; same output contract as the other operator commands | keep the HTTP scripts with a token | still needs a credential, and the API refuses history by design |
| PL-D02 Run only on an allow-list of environments (staging, or no deployed-host variable with `OM_INTEGRATION_TEST` on — #1050), no override flag (Q-PL01) | pilots live on staging; a deny-list of `production` fails open on a host without the variable or with another Railway environment name; a flag is one typo from fictional children in a real club's instance | refuse only `production`; `--allow-production` | fails open; the smallest blast radius wins, reversible later if a production pilot is ever wanted |
| PL-D03 Find the club by slug with the existing shell-only lookup (Q-PL03) | the operator knows the slug; `lookupClubForOffboarding` is already the approved shell-only read for operator commands and narrows at once | require `--tenant --org` and check the slug in that scope | no new system-scope caller, but the operator must copy two UUIDs, the mistake the story wants to remove |
| PL-D04 Per-module contributors behind optional DI tokens | each module writes only its own tables (ownership, no cross-module ORM); a module absent from `modules.ts` is skipped with a warning; same pattern as club export and deletion | one `club_core` service writing every table | breaks module ownership and the "never use cross-module ORM" rule |
| PL-D05 Direct writes, no events, where a command needs a user (Q-PL04) | no fake session, no new grant on 15 commands, no notifications to anybody; the API rules for real users stay untouched | a synthetic club-administrator context through the commands; or `system_job` on every command | a synthetic session is an impersonation path in production code and still hits the past-date rules; widening 15 commands' grants weakens authorization for every caller |
| PL-D06 A ledger table keyed by natural key (Q-PL02) | idempotency for records with no unique key (groups, opponents, threads, one-offs), the "seeded" marker, and a later removal path in one place | natural keys only (person `external_id` prefix, names, unique indexes), no migration | groups, external teams and threads have no unique key, so a re-run would match by name and duplicate after a rename; no marker for seeded sessions |
| PL-D07 History anchored at the first run (Q-PL06) | "a second run changes nothing" holds on any day; the history ages naturally like a real club | top up the newest week on each run | edits a coach's live pilot behind their back; not idempotent |
| PL-D08 One spec, no split | the command is useful only with the history; each phase still ships a working command | separate specs for people, calendar, money | none of the parts is a capability on its own |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Pilot club | a club created by `create-club` and seeded by `seed-pilot` (its ledger has an `anchor` row) | `club_core_pilot_seed_items` | — |
| Fresh club | no row in `club_core_sections` and none in `groups_groups` for the organization | club_core, groups | first run refused `club_not_fresh` |
| Allowed environment | `VEREINO_ENVIRONMENT` = `staging`, or `RAILWAY_ENVIRONMENT_NAME` = `staging` (trimmed, case-insensitive), or neither variable set | process environment | anything else `environment_refused`, nothing read or written |
| Anchor date | the club-timezone date of the first non-dry run | ledger row `anchor` | — |
| Natural key | a stable string per planned record, derived from the profile order and the anchor, never from names | plan (`lib/pilot-seed`) | duplicate key in a plan is a programming error (unit test) |
| Past session | an occurrence of a group's series on a series weekday in the 28 days before the anchor day (the anchor day itself excluded); status `done` with every member's attendance `actual` set, except the unsettled one | activities | — |
| Unsettled session | the most recent past session of group 1 two days or more before the anchor day, so its end is ≥ 24 h (`UNSETTLED_AFTER_HOURS`) before any run on the anchor day; stays `planned`, attendance unmarked | activities | — (28 days hold at least four sessions of a group with ≥ 1 weekday) |
| Attendance outcome | per (child, session) from the seeded generator: about 80 % present, 8 % late, 12 % absent; about half of the absences carry a guardian declaration `no` timed before the start | plan | — |
| Test accounts | the persons with the profile's test e-mails; accounts invited, never activated by the seed; platform roles synced after their memberships | people, platform `User` | a user with that e-mail in the club's tenant is adopted; users of other clubs (other tenants) are no conflict, as on the platform |
| Unpaid three | three children of the previous month's charges, chosen by the generator, never a child of "Rodzic Testowy" | plan | — |
| Fictional data | names from fixed lists; guardians with no e-mail and no phone; public contact data `.example` and `600 000 0xx` placeholders unless the profile sets them | plan | — |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Operator (maintainer with a shell on the app host) | run `seed-pilot` | the club found by the slug; shell only, never a request | none (shell access is the gate, like `create-club`) |
| Test coach (after activation) | sees the seeded club as a coach of every group | normal coach grants (`people.role_assignments` + group memberships) | the existing coach features |
| Test parent (after activation) | sees the two children as guardian and payer | normal guardian scope | the existing guardian features |

Scope: `tenantId` and `organizationId` come only from the slug lookup's row; every contributor receives that scope object and nothing else. The slug lookup is the one system-scope read, shell only, already used by `offboard-club`, `export-club`, `delete-club`, `restore-club`; this spec adds `seed-pilot` as its caller and records it in the `AGENTS.md` exception line in phase 1 (Q-PL03).

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Club lookup by slug | reuse | `club_core` (`lookupClubForOffboarding`, `liveClub`) | function call | already the approved shell-only read |
| Production detection | reuse variables | `VEREINO_ENVIRONMENT`, `RAILWAY_ENVIRONMENT_NAME` (boot check) | env | one meaning of "deployed host" |
| Contributor registry | extend (new helper beside `registerClubDataContributor`) | `foundation` | optional DI token `club_core.pilotSeed.<module>` | ownership per module |
| Persons, guardianships, consents, roles, accounts | reuse commands where job-allowed, data layer otherwise | `people` | contributor | owner of people data |
| Account without e-mail | extend `createAccount` (optional input) | `foundation` | function input | additive, internal |
| Season, groups, opponent, memberships | data layer | `groups` | contributor | commands need a user |
| Series, sessions, attendance, matches, cancellation, one-off | `activities.occurrences.generate` job + data layer | `activities` | contributor | API refuses past dates by design |
| Outlines | data layer + `training.outlines.sync_sessions` | `training` | contributor | copy rules stay in training |
| Fees, charges, payments | data layer | `payments` | contributor | commands need a user |
| Threads, announcement | data layer, no delivery | `communication` | contributor | commands always e-mail |
| Ledger | app-own | `club_core` | table | marker + idempotency |

## Architecture and Data Flow

```text
operator shell -> yarn mercato club_core seed-pilot
  -> guards (env, profile, slug lookup, fresh club)
  -> plan = buildPilotPlan(slug, profile, anchor, timezone)        (pure, lib/pilot-seed)
  -> dry run? print plan counts, stop
  -> for contributor in order:                                     (club_core.pilotSeed.<module>)
       contributor.apply(em, scope, plan, ledger)  -> module tables + ledger rows
  -> print summary (ledger ids + plan names)
```

- **Module boundaries:** `club_core` owns the command, the plan builder and the ledger; each module owns its writer and its preflight. The plan and ledger types and the registry live in `foundation/lib/pilot-seed.ts` (exported from `@/modules/foundation`), as for the club data contributors.
- **Transactions:** one transaction per contributor step (job commands inside a step run their own and see only what earlier steps committed, so a job that needs records of its module — the session generator after the series, the outline copy after the series outline — runs in the next step; see crash-safe idempotency); a failure stops the run with `status: incomplete`, the step name and the error code; what earlier steps wrote is in the ledger and a re-run continues from there (the same recovery as `create-club`'s `incomplete`).
- **Extension points:** optional DI tokens, as for club export and deletion; no installed code changes.
- **Compatibility:** no route, event payload or command input changes. `createAccount` gains an optional input with the current default.

## User Journeys

### Journey J-PL01 — Operator prepares a pilot

1. Operator runs `club_core create-club --slug orly-testowo …` on staging.
2. Operator copies `docs/ops/pilot-club.example.json`, edits names, groups, times and the two test e-mails.
3. `seed-pilot --slug orly-testowo --profile pilot.json --dry-run` prints the plan: 1 section, 2 groups, 18 children, 18 guardians, 2 coaches, 2 accounts, 8 series sessions past, … and no ids.
4. The same command without `--dry-run` prints `status: seeded` and the summary; a second run prints `status: unchanged` with every count under `existing`.
5. Failure: wrong slug → `refused club_not_found`, nothing written; on production or any environment outside the allow-list → `environment_refused`; a club with a section → `club_not_fresh`.

### Journey J-PL02 — Pilot coach and test accounts

1. The operator adds the pilot club's real administrator by hand (`docs/ops/clubs.md` step 4).
2. That administrator opens the test coach and the test parent in the panel, takes "Link z zaproszeniem" or shows the QR code (#888) and activates both accounts on a phone.
3. Signed in as the test coach: Today shows a session today or tomorrow, the Obecność tile reminds of the unsettled session, the calendar shows four weeks of history, the next sessions with two declared absences, a cancelled session, the upcoming match, the outline on the next sessions.
4. Signed in as the test parent: two children in two groups, last month paid, this month open, the group threads.

## UI and Interaction Contracts

N/A — no new or changed page. The seed fills existing pages (Today tiles, calendar, attendance, fees, threads); their contracts are unchanged.

## Data Models

### `PilotSeedItem` (`club_core_pilot_seed_items`, new)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `id` | UUID, required | primary key | no | immutable |
| `tenant_id` / `organization_id` | UUID, required | (`organization_id`, `item_key`) unique | no | from the slug lookup only |
| `item_key` | text, required | in the unique index | no | `^[a-z_]+(:[a-z0-9_-]+)*$`, ≤ 200 chars |
| `module` | text, required | — | no | the contributor's module id |
| `entity` | text, required | — | no | the entity class name |
| `record_id` | UUID, null | — | no | the seeded record's id; null for `anchor` |
| `value` | text, null | — | no | the anchor date; no personal data |
| `created_at` / `updated_at` | timestamp, required | — | no | insert only; never updated |

No personal data in the ledger (keys hold indexes and dates, never names). Insert-only; deleted with the club (`club_core` club data contributor table list). Migration generated with `yarn db:generate` in `club_core` (Ask First — Q-PL02).

No other table changes. Seeded rows in other modules are ordinary rows with the values the module itself writes: check-off sets `actual`, `marked_by_person_id`, `marked_as_role`; a guardian's declaration sets `declared` and declaration source `link`.

## API, Command, and Error Contracts

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| CLI | `yarn mercato club_core seed-pilot` | shell access | `--slug`, `--profile`, `--dry-run` | one JSON line, `status: seeded / unchanged / dry-run`, summary | `invalid` (arguments, profile), `refused` (`environment_refused`, `club_not_found`, `club_deleted`, `seed_running`, `club_not_fresh`, `email_taken`), `incomplete` (step + code); exit 1 | PL-REQ-01…12 |
| function | `createAccount(input, ctx)` | unchanged | + `sendInviteEmail?: boolean` (default `true`) | unchanged | unchanged | PL-REQ-06 |
| service | `people` `createPersonAccount(em, scope, input, { sendInviteEmail })` | internal | the `people.persons.create_account` input | the command's result | the command's errors | PL-REQ-06 |
| DI token | `club_core.pilotSeed.<module>` | internal | `{ module, steps, preflight? }` | counts per kind `{ created, existing }` | throws a module error code → `incomplete` | PL-REQ-05…11 |

The refusal reasons are CLI statuses, not HTTP error codes, so they are not added to `club_core/lib/error-codes.ts` (as for `create-club`). Concurrency: the ledger `lease` row makes a second run on the same club a clean refusal (`seed_running`); a session advisory lock is not used because the run spans several pooled transactions. Should two runs still meet, the unique index on the ledger stops the second one `incomplete`.

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| seed run | `club_core` CLI | contributors | rows in module tables + ledger | idempotent by ledger key; re-run continues after `incomplete` |
| series created | `activities` contributor | `activities.occurrences.generate` (job command, club scope) | future sessions in the normal window | the job is idempotent (unique activity + date) |
| series outline | `training` contributor | `training.outlines.sync_sessions` | outline copied into planned future sessions | the job's own idempotency |

No domain events and no notifications for direct writes (PL-D05): no e-mail, push or in-app message reaches a fictional guardian, the test coach or the test parent. The platform audit log records the job-context commands with the system actor; the run itself is recorded by the ledger and the summary on stdout.

## Security, Privacy, and Compliance

- **Authorization:** shell only; no route. The command never accepts a tenant or organization id: scope comes from the slug lookup.
- **Tenant isolation:** every contributor receives one scope object; the ledger's unique index includes the organization; TEST-PL03 proves a second club is untouched.
- **Production:** refused before the profile is read (PL-D02).
- **Sensitive data:** all people are fictional; guardians have no e-mail and no phone, so nobody can be contacted; no medical dates, no image consent; the test e-mails are the maintainers' choice; personal fields that modules encrypt are written through the same entity mappings, so encryption at rest applies as for any row.
- **Abuse and failure modes:** no date or scope argument; a profile path is read as JSON only (size cap 64 KB); no shell, no template evaluation; a placeholder phone `600 000 0xx` could belong to a real subscriber — it is shown only as the club's public contact and the docs tell the operator to replace or remove it (risk below).

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-PL01 | integration (CLI) | fresh club via `createClub`, profile with 2 groups; assertions relative to the real date | `seed-pilot`, then again | first run `seeded` with counts; persons, guardianships (no e-mail), coach memberships, two invited accounts whose platform roles include the coach / guardian roles, no captured e-mail; second run `unchanged`, row counts equal | PL-REQ-01, 03, 04, 05, 06 |
| TEST-PL02 | security | two clubs | `seed-pilot --slug <unknown>`; `--slug` of a deleted club; `VEREINO_ENVIRONMENT=production`; `RAILWAY_ENVIRONMENT_NAME=preview`; a club with a section; a live lease | each refused with its code, exit 1, no row in any seeded table for either club | PL-REQ-01, 02 |
| TEST-PL03 | isolation | clubs A and B | seed A | B's counts in every seeded table unchanged | PL-REQ-01 |
| TEST-PL04 | integration | seeded club (phase 2) | as the test coach (activated in the test): `GET /api/activities/occurrences?unsettled=1`, Today tile data, the group calendar | four weeks of done sessions with attendance, one unsettled session of group 1, the past match with score, two declared absences on each next session, one cancelled session with reason, an upcoming match per group with confirm-by two days before, a session today or tomorrow, outlines on group 1's upcoming sessions and group 2's next session | PL-REQ-07, 08, 09 |
| TEST-PL05 | integration | seeded club (phase 3) | as the test parent and as the administrator: charges and threads; then run the daily charge job and `payments.invariants.verify` | previous month paid except three, current month open, two threads per group with follow-ups by the test coach, one announcement, no captured e-mail; the daily job adds no `ChargeGeneration` and no charge; the invariants report no drift | PL-REQ-10, 11 |
| TEST-PL06 | integration | any seeded run | `--dry-run` on a fresh club | plan counts printed, no row written, no ledger anchor | PL-REQ-03 |
| TEST-PL07 | integration | fresh club | a run stopped after the persons step with the ledger rows of two persons and of one test account deleted (simulated crash between record and ledger row), then a full run | the full run adopts the existing persons and the account (no duplicate person, no `email_taken`), ends `seeded` | PL-REQ-03 |

Unit tests (100 % lines, branches, functions — `yarn test`): `club_core/lib/pilot-seed/*` (profile schema, environment check, name generator determinism, calendar arithmetic across DST and month ends, attendance distribution, unpaid choice, natural keys unique, summary shape).

## Implementation Phases

### Phase 1 — Command, guards, club, people and accounts

- **Depends on:** answers to Q-PL01, Q-PL02, Q-PL03, Q-PL04, Q-PL05, Q-PL07
- **Outcome:** `seed-pilot` seeds the club display data, the main place, the section and groups (with season and opponent), children, guardians, consents, the two coaches and the two invited accounts; dry run, guards, ledger, summary for these kinds.
- **Why this order / value delivered:** the guards and the ledger carry every later phase; a club with people is already a usable pilot for the people and account screens.
- **Deliverables:** `club_core/lib/pilot-seed/{profile,environment,names,plan,summary}.ts` + tests; `club_core/services/pilot-seed.ts`; CLI entry; `PilotSeedItem` entity + migration, table in `CLUB_CORE_CLUB_TABLES`; `foundation/lib/pilot-seed.ts` (types, `registerPilotSeedContributor`) + tests; contributors in `club_core`, `groups`, `people`; `people` `createPersonAccount` service (the command calls it) and the `createAccount` option; helpers moved out of command files; `club_core` error codes; the `AGENTS.md` exception line, the `lookupClubForOffboarding` docstring and a note in the D-024/D-026 decision records; `docs/ops/pilot-club.example.json`; `docs/ops/clubs.md` section (first part); `BACKWARD_COMPATIBILITY.md` rows for the CLI command, the `club_core.pilotSeed.<module>` token family and the `createAccount` input.
- **Independent slices / estimated commits:** lib + tests; ledger + orchestrator + CLI; three contributors; docs.
- **Requirements closed:** PL-REQ-01…06, PL-REQ-12 (for these kinds)
- **Tests:** TEST-PL01, TEST-PL02, TEST-PL03, TEST-PL06, TEST-PL07
- **Validation:** `yarn db:generate` (reviewed, not applied), `yarn generate`, `yarn verify`, `yarn test:integration:vereino --filter TEST-PL01` (one id per run, each test id in turn)
- **Exit gate:** TEST-PL01/02/03/06/07 green; the dry run on a fresh club prints the plan; a second run is `unchanged`.

### Phase 2 — Training calendar and history

- **Depends on:** Phase 1 merged; Q-PL06
- **Outcome:** series, the four weeks of past sessions with attendance and declarations, the unsettled session, the past match, upcoming declarations, the cancelled session, upcoming matches, the today-or-tomorrow guarantee, outlines.
- **Why this order / value delivered:** the history is what the coach sees first (Today, Obecność); it needs groups and people.
- **Deliverables:** plan extension (calendar, attendance, matches); contributors in `activities` and `training`; summary fields; docs update.
- **Requirements closed:** PL-REQ-07, 08, 09, PL-REQ-12 (calendar fields)
- **Tests:** TEST-PL04, TEST-PL01 extended (second run unchanged with the calendar)
- **Validation:** `yarn verify`, `yarn test:integration:vereino --filter TEST-PL04`
- **Exit gate:** TEST-PL04 green; on staging, the test coach sees the Obecność reminder.

### Phase 3 — Fees and messages

- **Depends on:** Phase 2 merged; Q-PL08, Q-PL09
- **Outcome:** fees, previous month's charges and payments (three unpaid), current month's open charges, group threads with follow-ups, the announcement; the docs section complete.
- **Deliverables:** plan extension; contributors in `payments` and `communication`; summary fields; `docs/ops/clubs.md` "what the coach sees" complete.
- **Requirements closed:** PL-REQ-10, 11, PL-REQ-12 (complete)
- **Tests:** TEST-PL05, TEST-PL01 extended
- **Validation:** `yarn verify`, `yarn test:integration:vereino --filter TEST-PL05`
- **Exit gate:** TEST-PL05 green; the summary carries every field of PL-REQ-12.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| PL-REQ-01 | J-PL01 | CLI, slug lookup | 1 | TEST-PL01, 02, 03 | PL-AC-01 |
| PL-REQ-02 | J-PL01 | environment check | 1 | TEST-PL02 | PL-AC-02 |
| PL-REQ-03 | J-PL01 | ledger, dry run, anchor, adoption | 1 | TEST-PL01, 06, 07 | PL-AC-03 |
| PL-REQ-04 | J-PL01 | `pilotProfileSchema`, example file | 1 | TEST-PL01, unit | PL-AC-04 |
| PL-REQ-05 | J-PL02 | people/groups contributors | 1 | TEST-PL01 | PL-AC-05 |
| PL-REQ-06 | J-PL02 | `createAccount` option | 1 | TEST-PL01 | PL-AC-06 |
| PL-REQ-07 | J-PL02 | activities contributor | 2 | TEST-PL04 | PL-AC-07 |
| PL-REQ-08 | J-PL02 | activities contributor | 2 | TEST-PL04 | PL-AC-07 |
| PL-REQ-09 | J-PL02 | training contributor, `sync_sessions` | 2 | TEST-PL04 | PL-AC-07 |
| PL-REQ-10 | J-PL02 | payments contributor | 3 | TEST-PL05 | PL-AC-08 |
| PL-REQ-11 | J-PL02 | communication contributor | 3 | TEST-PL05 | PL-AC-08 |
| PL-REQ-12 | J-PL01 | summary | 1–3 | TEST-PL01, 04, 05 | PL-AC-09 |

## Rollout, Migration, and Rollback

- Phase 1 adds one table (`club_core_pilot_seed_items`); the migration is generated and reviewed in the phase PR and applied by the normal deploy. Rollback: the command is unused by any request; drop the CLI entry and the table in a follow-up migration.
- No feature flag: the command does nothing until an operator runs it, and production refuses it.
- A seeded pilot club that must go: `club_core offboard-club` / `delete-club` as for any club (the ledger is in its table list).

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| Direct writes drift from command invariants as modules change | a seeded club holds a row the app would refuse, a screen breaks | contributors reuse the module's `lib/` rules and entity validation; TEST-PL04/05 read the seeded data through the real routes as the test users | a new invariant added only inside a command is missed until the test fails |
| Seeding the wrong club | fictional children in a real club | slug lookup only, fresh-club guard, production refusal, dry run first in the docs | a staging club with a typo'd slug that also exists — the dry run shows the club name |
| Placeholder phone numbers belong to real subscribers | a stranger is called | only the club's public contact field; docs say to replace; guardians have no phone | low |
| A test e-mail is a real person's | that person gets nothing (no e-mail sent) until the coach shares a link | no invitation e-mail; the coach hands the link over | none from the seed |
| Scheduled jobs notify the test accounts later (unsettled-session and unassigned reminders, overdue fees, match confirmations) | e-mails reach the test addresses once the accounts are active | the seed itself sends nothing; the docs tell the operator to use addresses the pilot's coach controls (or a catch-all of the maintainers, if they want the mails), never a third party's | expected: it is what a real club sees |
| Subscriber effects skipped by direct writes | a role, index or derived row a subscriber would have written is missing | the two effects the seed needs are called explicitly (role sync, charge generations); TEST-PL01/04/05 read through the real routes as the test users | an effect added later to a subscriber is missed until a test fails |
| Search or query index misses seeded rows (no events) | a list relying on an index shows fewer rows | Vereino modules read their tables directly; TEST-PL04/05 read through the routes | platform indexes are not used for these entities today |
| Partial run | half a pilot | `incomplete` with the step; re-run continues by ledger keys | none |

## Acceptance Criteria

- [x] **PL-AC-01** — `seed-pilot` writes only into the club its slug names; an unknown or deleted slug writes nothing and exits 1. Evidence: TEST-PL01, TEST-PL02, TEST-PL03.
- [x] **PL-AC-02** — Outside the allow-list (`VEREINO_ENVIRONMENT=staging`, `RAILWAY_ENVIRONMENT_NAME=staging`, or neither set) the command refuses and writes nothing. Evidence: TEST-PL02.
- [x] **PL-AC-03** — `--dry-run` writes nothing; a second run on any later day reports `unchanged` and every seeded table's row count is equal; a run interrupted between a record and its ledger row continues without duplicates. Evidence: TEST-PL01, TEST-PL04, TEST-PL05 (second run `unchanged`, equal row counts), TEST-PL06, TEST-PL07.
- [x] **PL-AC-04** — An invalid profile is refused with every problem listed; the example profile in `docs/ops/` seeds a club. Evidence: TEST-PL02 (`invalid`), unit tests of `profile.ts`, TEST-PL01 (the example profile).
- [x] **PL-AC-05** — The club holds N children per group born in the group's years, one guardian each without e-mail or phone, "Rodzic Testowy" as guardian and main payer of one child in each of the first two groups, the test coach in every group and a second coach without an account; consents regulations and trips yes, image no; no medical dates. Evidence: TEST-PL01, unit tests of `plan.ts`.
- [x] **PL-AC-06** — The two test accounts are invited, no e-mail was sent (none captured in test mode), and "Link z zaproszeniem" works for both. Evidence: TEST-PL01, TEST-PL04 and TEST-PL05 activate the accounts by the invitation link; no captured e-mail.
- [x] **PL-AC-07** — The test coach sees four weeks of past sessions with attendance, the unsettled session in the Obecność tile, the past match with its score, the declared absences, the cancelled session, the upcoming matches with their deadline, a session today or tomorrow and the two outlines. Evidence: TEST-PL04.
- [x] **PL-AC-08** — Last month's charges are paid except three, this month's are open, the daily charge job adds nothing and the payment invariants stay clean; each group has two threads with follow-ups by the test coach; one announcement; the seed notified nobody. Evidence: TEST-PL05.
- [x] **PL-AC-09** — The JSON summary carries every field PL-REQ-12 names. Evidence: TEST-PL01, TEST-PL04, TEST-PL05, unit tests of `summary.ts`.
- [x] Every affected path has self-contained integration coverage and `yarn verify` passes. Evidence: TEST-PL01…PL07, `yarn verify` in each phase PR.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md`, `BACKWARD_COMPATIBILITY.md` (CLI, `.env` variables), spec-delivery guide, engineering standards S6.7 |
| Data models, APIs, events, UI, and tests are internally consistent | pass | traceability table |
| Every workflow completes end to end without a catch-all integration phase | pass | phases 1–3 each ship a working command |
| Platform-native reuse and extension points were chosen before custom code | pass | slug lookup, job commands, contributor tokens, `createAccount` |
| UI contracts identify references, canonical components, and theme/state coverage | pass | N/A — no UI change |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | Implementation Phases |

Verdict: `Ready — Q-PL01…Q-PL09 answered by the owner on #968 (2026-11-30), the Ask First items Q-PL02, Q-PL03 and Q-PL04 included`.

## Open Questions

The design above assumes every recommended default. ⚠ marks a question that touches an Ask First item or security; it needs the owner's answer before the phase starts.

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-PL01 | Where may it run: only on an allow-list — `VEREINO_ENVIRONMENT=staging`, `RAILWAY_ENVIRONMENT_NAME=staging`, or no deployed-host variable (developer machine, tests) — and nowhere else, with no override flag (recommended), or also on production with an explicit flag such as `--allow-production`? | Władek Kuć | phase 1 | 2026-11-30 — owner confirmed the default (allow-list, no flag) on #968 |
| Q-PL02 | ⚠ Add the ledger table `club_core_pilot_seed_items` (a migration; idempotency for records without a unique key, the "seeded" marker) — recommended — or no migration, matching on existing unique keys and names only (person `external_id` prefix, group and opponent names, thread subjects)? | Władek Kuć | phase 1 | 2026-11-30 — owner confirmed the default (the ledger table) on #968 |
| Q-PL03 | ⚠ Approve `seed-pilot` as a further caller of the shell-only slug lookup `lookupClubForOffboarding` (recorded in the `AGENTS.md` exception line) — recommended — or require `--tenant` and `--org` and only check the slug inside that scope? | Władek Kuć | phase 1 | 2026-11-30 — owner confirmed the default (approve the slug lookup, shell only) on #968 |
| Q-PL04 | ⚠ Where a command needs a signed-in club user, may the module's contributor write through its data layer without events (no notifications, past dates allowed only there) — recommended — or should the seed run the commands as a synthetic club-administrator context (new impersonation path), or should those commands accept the `system_job` grant? | Władek Kuć | phases 1, 2, 3 | 2026-11-30 — owner confirmed the default (contributors write through the data layer, no events) on #968 |
| Q-PL05 | Accounts without the invitation e-mail: move the body of `people.persons.create_account` into an internal `people` service with a `sendInviteEmail` switch, used with `false` only by the seed (recommended), or add a public option to `people.persons.create_account` (and its route)? | Władek Kuć | phase 1 | 2026-11-30 — owner confirmed the default (internal service switch only) on #968 |
| Q-PL06 | A re-run on a later day: no-op, the history stays anchored at the first run (recommended), or top up the history to the new day? | Władek Kuć | phase 2 | 2026-11-30 — owner confirmed the default (anchored, no-op) on #968 |
| Q-PL07 | The first run requires a fresh club (no section, no group) — recommended — or may it seed beside existing sections and groups? | Władek Kuć | phase 1 | 2026-11-30 — owner confirmed the default (fresh club only) on #968 |
| Q-PL08 | Author of the club-wide announcement: the test coach (recommended; the only seeded staff account) or the club administrator `create-club` made? | Władek Kuć | phase 3 | 2026-11-30 — owner confirmed the default (the test coach) on #968 |
| Q-PL09 | Seeded threads and announcement notify nobody (no e-mail, no push, no in-app message) — recommended — or create in-app notifications for the test accounts so the bell is not empty? | Władek Kuć | phase 3 | 2026-11-30 — owner confirmed the default (notify nobody) on #968 |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-11-30-vereino-pilot-club-seed/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row), so parallel PRs never conflict here; `cat .ai/specs/changelog/2026-11-30-vereino-pilot-club-seed/*.md` lists them in date order. Never add rows to this section; the first entry is `2026-11-30-initial-draft.md` holding `| 2026-11-30 | Initial draft |`.
