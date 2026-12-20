# Operator CRM: clubs and pilots on the Open Mercato `customers` module

**Date**: 2026-12-10
**Status**: Ready for implementation — owner decision 2026-12-10 on PR #1419 (spec story #1418, epic #1417, decision D-062): the Ask First items Q-CR03, Q-CR14 and Q-CR15 approved; Q-CR05 and Q-CR12 built now with the recommended defaults, real contacts on production only after the lawyer confirms; every other recommended default accepted. Phases 1–3 may be built.

> **Moved to Enterprise (D-063, owner decision of 2026-12-18 on #1739).** The operator CRM is the Enterprise module `operator_crm`, and the upstream `customers` and `feature_toggles` modules are enabled only in the Enterprise build (the `enterprise-switch` block of `packages/app/src/modules.ts`, PR #1739). Its build, its phases and its detailed spec live in the private Enterprise repository, not here. On the public side, the operator tools are limited to #1750 (PR #1753). Every mention below of glue in the public `pilot_register` (the company link, the company panel, the pipeline, the overdue e-mail, the CSV import and the invoice-data list) describes the design as written on 2026-12-10, not where it is built. This spec stays here as history and is not extended in the public repository.

> Related: #1418 (this story, E46-S01), epic #1417, decision D-062 (`research/decisions/D-062-operator-crm.md`), D-048 and the pilot register spec (`implemented/2026-12-01-vereino-pilot-register.md`: DD-PR01 operator scope, DD-PR04 counted only on production, DD-PR10 the `operator` role, DD-PR11 no automatic deletion), D-060 and the usage statistics spec (`2026-12-09-vereino-operator-usage-statistics.md`: the usage list and club detail, built on PR #1399), D-034 (cross-club isolation, `ISSUE-628-cross-club-isolation`), the many-clubs spec (`2026-11-22-vereino-many-clubs-one-instance.md`: one tenant per club, DD-M11 role-ACL sync at deploy, phase 4 `export-club` / `delete-club`), foundation II DD-G07 (`registerModuleSchedule` and the scheduled-job scope guard), #1061 (a platform module whose `admin` defaults reach club administrators, guarded by a platform inventory file). Code read: the installed `@open-mercato/core` 0.10.1 module `customers` (`index.ts` `requires`, `acl.ts`, `setup.ts`, `data/entities.ts`, `encryption.ts`, `search.ts`, `analytics.ts`, `events.ts`, `notifications.ts`, `subscribers/*`, `widgets/**`, `ai-tools.ts`, `ai-agents.ts`, `inbox-actions.ts`, `cli.ts`, `backend/**`, `api/**`, `components/detail/NextStepCard.tsx`, `extension-points.ts`), `packages/app/src/modules.ts` (enabled platform modules), `pilot_register/services/operator-scope-init.ts` (`OPERATOR_ROLE`, `OPERATOR_FEATURES`), `pilot_register/backend/middleware.ts` and `api/interceptors.ts` (the lapse guards' page and API seams), `pilot_register/data/entities.ts`, `pilot_register/lib/club-tables.ts`, `club_core/services/club-onboarding.ts` (`CLUB_ADMIN_PLATFORM_ROLE = 'admin'`, `setupInitialTenant`), `club_core/lib/club-offboarding.ts` (`PLATFORM_CLUB_TABLES`, `uncoveredTables`), `foundation/lib/role-acl-defaults.ts` and `foundation/cli.ts` (`sync-role-acls-if-changed`), `people/lib/import-csv.ts`, `packages/app/scripts/check-route-isolation.mjs` (platform inventory files), `docs/compliance/ropa.md`, `retention.md`, `legal-verification.md` ("Items for the lawyer"). Identifiers: decisions `DD-CR01…`, requirements `REQ-CR01…`, journeys `J-CR01…`, tests `TEST-CR01…`, acceptance `CR-AC-01…`, questions `Q-CR01…`.

## TLDR

The operator talks to many clubs and schools: first contact, demo, pilot, contract, refusal or silence. The people, notes, e-mails and next steps live in files outside the app, apart from the pilot register (D-048) and the usage statistics (D-060). This spec **enables the upstream Open Mercato `customers` module** (companies, people, deals with pipelines, interactions, comments, tags, Polish translations) **for the operator only**: its features go to the dedicated `operator` role in the operator scope (DD-PR01, DD-PR10), and two independent barriers keep it away from every club: a **deny list** removes every `customers.*` feature from every role of every other tenant after each role-ACL sync, and a **request guard** answers 404 to any CRM page or API call from a session outside the operator tenant. Vereino adds only glue, inside `pilot_register`: a **link** from a CRM company to a club's register row, a **panel on the company page** with the register status and the usage summary (status, dates and counts only), a **"Vereino pilots" pipeline** with the operator's stages, a **daily e-mail of overdue next steps**, a **one-off CSV import** of the operator's existing notes, and a **monthly invoice-data list** (club, month, tier, active players) for an external invoicing tool. No invoice is issued, no KSeF, no `sales` module. Vereino is the **controller** of the CRM contacts' data: a record of processing, a retention rule (refused or silent contacts 24 months after the last contact) and an erasure command are part of the spec; the legal basis joins the lawyer list. Enabling the module, its migrations, the required `feature_toggles` module and the new column were **Ask First** items; the owner approved them on PR #1419 on 2026-12-10 (Q-CR03, Q-CR14, Q-CR15). Real contacts go into the production CRM only after the lawyer confirms Q-CR05 and Q-CR12.

## Problem Statement

- The operator keeps contacts, meeting notes, e-mail summaries and follow-ups of clubs and schools in loose files. Nothing links them to the register row that says when the club's pilot ends, or to the statistics that say whether the club uses Vereino.
- A next step ("call the coordinator after the board meeting on 14 January") is remembered or forgotten; no reminder exists.
- A refusal or a silence leaves no trace that the next conversation could start from.
- When the company exists, someone must issue monthly invoices. The register knows who pays from when and by which tier (DD-PR07, `agreed_tier_label`), but nothing turns it into a list per month.
- The contacts are personal data (names, e-mails, phone numbers of club board members, coaches and school staff). Today there is no record of why they are kept, for how long, and how one is erased on request.
- Open Mercato already ships a CRM that Vereino does not enable. Building one would duplicate it.

## Overview and Success Measures

- **Primary outcome:** every club or school the operator is in contact with has one company in the CRM with its people, its history and a next step; the overdue e-mail lists every next step past its date (target: 0 overdue next steps older than 7 days without an e-mail, measured from the dispatch log).
- **Leading indicators:** share of live register rows linked to a CRM company (target 100 % within a month of phase 2); share of open deals with a next-step date; the monthly invoice-data list produced without manual lookup.
- **Baseline:** 0 — no CRM in the app; the register has a free-text `note` only.
- **Market / product reference:** small-business CRMs (Pipedrive, HubSpot Free, Folk, Attio): companies and people, a deal pipeline with stages, activities with a due date, an overdue view and a daily digest, CSV import, a link to product usage on the account page ("product-qualified" health from the product). Adopted: one pipeline, a next-step date per deal, a daily overdue digest, CSV import, usage on the account page. Rejected: mailbox sync and e-mail tracking (full threads of third parties in the operator scope; summaries are enough, Q-CR08), lead scoring and sequences (a handful of clubs), invoicing inside the CRM (the external KSeF tool, D-062 §5).

## Goals

- **REQ-CR01** — The upstream `customers` module is enabled on every instance; in the operator tenant the `operator` role holds the CRM features of Q-CR04, and the operator lists, creates, edits and deletes companies, people, deals, interactions, comments and tags there.
- **REQ-CR02** — No role of any other tenant (every club, the training library tenant) holds any `customers.*` feature, after club creation, after `auth sync-role-acls` and after any deploy; a club administrator who adds one to a role by hand still reaches nothing.
- **REQ-CR03** — Every CRM page (`/backend/customers/**`, `/backend/customer-tasks`, `/backend/calendar`, `/backend/config/customers/**`) and every `/api/customers/**` route answers a session of any tenant other than the operator tenant as unknown (404 for the API, the not-found page for a page), whatever its features; no club role, club B session or platform superadmin sees a CRM menu, page, search result, dashboard widget, notification or AI tool.
- **REQ-CR04** — The operator links a CRM company to at most one register row (one register row to at most one company); the link is created, changed and removed only by the operator, with the action logged. When a register row is created for a new club, the operator is offered a company to link (an existing one with the same name, or a new one), never linked automatically (Q-CR06).
- **REQ-CR05** — The company page of a linked company shows a **Vereino club** panel: club name and slug, register status, start, end and first paid month, agreed tier, the latest active-player snapshot, and, once the D-060 usage routes exist, the last staff sign-in, accounts signed in during the last 7 days with the trend and the quiet flag, with links to the register row and the usage detail. Nothing else crosses from a club: no person, no free text, no amount.
- **REQ-CR06** — The operator tenant has one pipeline "Vereino pilots" with the stages of *Domain Vocabulary* (Q-CR01); a deal is a club's or a school's way through it; the deal's stage and the linked register status may differ, and the company page shows a mismatch hint without moving either (Q-CR07).
- **REQ-CR07** — Every open deal and every company can carry a next step with a date (the upstream next interaction); once a day the operator receives one e-mail listing every next step whose date has passed and that is not done, with company, step, date and days overdue; nothing when nothing is overdue.
- **REQ-CR08** — A shell command imports the operator's existing notes once, from CSV files in the documented format (companies, people, notes and deal history), dry run first, idempotent on a repeated run; it creates records only through the upstream commands, so every record is audited.
- **REQ-CR09** — The operator downloads, for a calendar month, the **invoice-data list**: one line per club that is billable in that month (register status `paid` and first paid month ≤ the month, not ended before it), with club name, the linked company's legal name, tax id and billing details, the month, the agreed tier and the active-player count of the month's snapshot. No price, amount or invoice number is produced.
- **REQ-CR10** — Personal data in the CRM has a documented controller (Vereino, the operator), legal basis, retention and erasure: a record in `docs/compliance/ropa.md` (a new controller section), rules in `retention.md`, the daily job lists contacts due for erasure, and `pilot_register crm-erase-person` / `crm-erase-company` delete a person's or a company's data, its interactions, comments and search entries, and blank their audit-log payloads.
- **REQ-CR11** — `club_core export-club` and `delete-club` keep working with the module enabled: every new platform table with a `tenant_id` column is covered, and a club's tenant holds no CRM personal data (only the upstream seed configuration, if any, Q-CR13).
- **REQ-CR12** — The CRM pages and the club panel work on a phone (375 px) as the platform pages do; the operator's own glue screens (link dialog, invoice-data page) are phone first.

## Non-goals

- Code, migrations or tables in this PR (design only).
- Any CRM feature for a club role; any CRM use by a club for its own members, sponsors or parents.
- Any operator access to a club's personal data, records or screens; copying club people (administrators, coaches) into the CRM from the app. A club contact enters the CRM only because the operator types it or imports it.
- Issuing invoices, prices or amounts in the app, KSeF, payment collection; the upstream `sales` module (quotes, orders, invoices) — Q-CR02.
- Mailbox integration: no connected mailbox, no e-mail sync, no sending from the CRM (`customers.email.*` not granted, Q-CR08); the operator records a summary and a date.
- The upstream AI assistant, its tools and agents (`ai_assistant` stays disabled).
- Superadmin features; a superadmin keeps no access to the CRM (DD-PR10).
- One CRM across instances: staging and production keep separate operator panels (D-060); the CRM lives on production only by default (Q-CR11).
- A new role or more operator accounts (later, by invitation).
- Ejecting or forking the `customers` module, or editing its installed source.

## Proposed Solution

1. **Enable, do not build** (D-062 §1, DD-CR01). Add `{ id: 'customers', from: '@open-mercato/core' }` to `src/modules.ts`, with the modules it declares as required that are not enabled yet: `feature_toggles` (`progress` and `dictionaries` are already on). Phase 1 starts with a **spike**: enable, `yarn generate`, build, start, open every CRM page as the operator. If the module needs any further module at run time (its code imports `currencies`, `workflows`, `staff`, `sales` and `@open-mercato/ai-assistant` in places), the spike records which and stops for the owner's yes on each (Ask First, Q-CR03). The upstream migrations (32 for `customers`, plus `feature_toggles`') are applied by the normal deploy, never by hand.
2. **Operator features** (DD-CR02). `OPERATOR_FEATURES` in `pilot_register/services/operator-scope-init.ts` gains the CRM features of Q-CR04 (default: every `customers.*` feature except `customers.email.*`, plus `dashboards.view` for the operator's CRM widgets); `init-operator-scope` ensures them on every run, as it does the register's features. The operator tenant gets the upstream seed (dictionaries, custom fields) through `yarn mercato customers seed-dictionaries` run by `init-operator-scope` for the operator tenant only.
3. **Barrier 1 — a deny list after every ACL sync** (DD-CR03, REQ-CR02). The upstream `setup.ts` gives the platform `admin` role `customers.*` and `employee` most CRM features; every club administrator holds `admin` (`CLUB_ADMIN_PLATFORM_ROLE`). Vereino cannot edit that file, so `foundation` gets a pure **feature deny list** (`lib/feature-deny.ts`: patterns `customers.*` and the `feature_toggles` features the spike finds, allowed only in the operator tenant) and one service `stripDeniedFeatures(tenantId)` that removes matching entries from every `role_acls` and `user_acls` row of a tenant other than the operator tenant. It runs (a) at the end of `foundation sync-role-acls-if-changed` for every tenant it synced, (b) after `createClub`'s `setupInitialTenant`, (c) in a new shell check `foundation acl-deny status` that lists offending rows (counts only), and (d) as a guard in the role-ACL hash, so a changed upstream default re-runs the sync and the strip.
4. **Barrier 2 — a request guard by tenant** (DD-CR04, REQ-CR03). Next to the lapse guards, `pilot_register` adds the API guard `pilot_register.crm-operator-only` (the API catch-all's `apiRequestGuard`, paths `/api/customers/**` and the dashboard widget routes under it) and the page middleware `pilot_register.crm-operator-only` (`/backend/customers/**`, `/backend/customer-tasks`, `/backend/calendar`, `/backend/config/customers/**`). Both answer "not found" unless the session's tenant equals the configured operator tenant (`pilotRegisterScope()`); an unset operator scope refuses everyone (fail closed). The guard does not trust features, so a feature granted by hand in a club still reaches nothing. Menus, dashboard widgets and search results of the module are feature-gated upstream and vanish with barrier 1; the guard is the hard boundary.
5. **Search, notifications, subscribers** (REQ-CR03). The module's search entries, deal won/lost notifications and the `communication_channels` subscriber act per tenant; club tenants hold no CRM records, so they index, notify and match nothing. The spec keeps the operator's mailbox unconnected (Q-CR08). TEST-CR01 proves a club search finds no CRM result and no club user is notified.
6. **The link** (DD-CR05, REQ-CR04). One new nullable column on the register row, `pilot_register_pilots.crm_company_id` (uuid, unique when not null; a scalar id of `customer_entities`, no ORM relation), set by `POST /api/pilot_register/pilots/{id}/crm-link` (`pilot_register.manage`) with `{ companyId | null, updatedAt }`. A company without a club (a school that refused, a club not on Vereino) simply has no row pointing at it. The register list and detail show the linked company with a link to its page; a new register row shows "Link a company" with suggestions by name (Q-CR06).
7. **The club panel on the company page** (REQ-CR05). An injection widget of `pilot_register` on the upstream company detail spot (`detail:customers.company:sidebar` of `backend/customers/companies-v2/[id]/page.tsx`, declared in the module's `extension-points.ts`), feature-gated by `pilot_register.view`, reads `GET /api/pilot_register/crm/companies/{companyId}/club` in the operator scope: the register summary and, when the E45 usage routes are installed (PR #1399 and its phase 2), the usage summary. It answers 404 for a company without a link. A club panel never reads a club table: everything comes from `pilot_register_*` rows of the operator scope.
8. **The pipeline** (REQ-CR06, DD-CR06). `init-operator-scope` ensures one pipeline "Vereino pilots" with the stages of *Domain Vocabulary* through the upstream pipeline commands (idempotent by name); the upstream "Default Pipeline" stays as seeded. The company page shows a hint when the deal's stage and the register status disagree (for example stage "Pilot" while the register says `paid`); nothing moves either automatically (Q-CR07).
9. **Next steps and the overdue e-mail** (REQ-CR07, DD-CR07). The next step is the upstream interaction with `scheduled_at` and status `planned` (the company's `next_interaction_at` mirrors the nearest one). The module itself sends no reminder. A scheduled job of the operator organization, `pilot_register:crm-overdue` (daily 07:30 Europe/Warsaw, `registerModuleSchedule` from `init-operator-scope`, trusted through the scheduled-job scope guard only when it equals `pilotRegisterScope()`), reads planned interactions of the operator scope whose `scheduled_at` is before today, and sends one e-mail to `VEREINO_OPERATOR_EMAIL` (`idempotencyKey` `crm-overdue:<operatorOrg>:<date>`): company, step title, date, days overdue, link. It reads through the upstream query helpers with decryption (`findWithDecryption`), never by SQL on the encrypted columns.
10. **The import** (REQ-CR08, DD-CR08, Q-CR09). Shell only: `yarn mercato pilot_register crm-import --dir <path> [--dry-run]` reads up to four UTF-8 CSV files (`companies.csv`, `people.csv`, `notes.csv`, `deals.csv`; *Import file format*), validates all of them first and reports every problem with file, line and column; without `--dry-run` it creates companies, people, links, interactions (status `done`, the note as summary) and deals through the upstream commands in the operator scope, with an `import_key` kept in a custom field so a second run skips what exists. It reuses the CSV parser of `people/lib/import-csv.ts`, moved to `@vereino/core` (its second consumer; no new dependency). The files stay outside the repository; the repository holds only the format description and fictional test files.
11. **The invoice-data list** (REQ-CR09, DD-CR09). `GET /api/pilot_register/invoice-data?month=YYYY-MM` (`pilot_register.view`) and a page `/backend/operator/invoice-data` with a month chooser and a CSV download. The lines come from register rows (status, `first_paid_month`, `agreed_tier_label`, `club_name`), the month's snapshot (`active_players`) and the linked company (legal name, tax id, billing details from `customer_company_billing`). A billable row without a linked company is listed with "no company linked" so it is not missed.
12. **Personal data** (REQ-CR10, DD-CR10). Vereino (the operator) is the controller of CRM contacts. `docs/compliance/ropa.md` gets a section "Vereino as controller" with activity O1 "Operator CRM" (and the pilot register, which had no entry); `retention.md` gets rule R-O1; the lawyer list gets item Q-CR12. The daily `pilot_register:crm-overdue` job also lists **contacts due for erasure** (companies whose deal is closed as lost or silent and whose last interaction is older than the retention period, Q-CR05) in a separate section of the same e-mail; erasure itself is an operator act (DD-PR11's rule: nothing deleted automatically), through `crm-erase-company --id` or `crm-erase-person --id`, dry run first.
13. **Club export and deletion** (REQ-CR11). Every platform table with a `tenant_id` column that the enabled modules add (`customer_*`, `feature_toggle*` as the spike finds them) joins `PLATFORM_CLUB_TABLES` in `club_core/lib/club-offboarding.ts`, kind `data`, in the same PR that enables the module; otherwise `export-club` and `delete-club` refuse at run time (`uncoveredTables`).
14. **Isolation inventory** (D-034). A platform inventory file `inventory/customers.json` (`"platform": "@open-mercato/core"`, the #1061 pattern) lists every route and method of the installed module, each `exempt` with the reason "operator tenant only; the request guard answers any other tenant 404 (TEST-CR01)"; `route-isolation:check` then fails when an upgrade adds a route. The `pilot_register` inventory gains the new glue routes.

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| DD-CR01 Enable the upstream `customers` module (D-062 §1) | companies, people, deals, pipelines, interactions, comments, tags, search, audit and pl translations exist and are maintained upstream | a Vereino CRM module | duplicates a maintained module; more to secure |
| | | eject `customers` into the repo | a fork to maintain on every platform upgrade; no change to its code is needed |
| DD-CR02 The operator's features come from `init-operator-scope`, not from `defaultRoleFeatures` | the `operator` role exists only in the operator tenant and is ensured there; a `defaultRoleFeatures` entry for `operator` would also be synced into every tenant that has such a role | a Vereino `setup.ts` with `defaultRoleFeatures: { operator: [...] }` | a club could create a role named `operator` and receive the features through the sync |
| DD-CR03 A deny list applied after every ACL sync (barrier 1) | the upstream defaults hand `admin` `customers.*`; the deny list is the only seam that removes them without editing installed code; it also hides menus, widgets and search, which are feature-gated | rely on the request guard alone | the club administrator would see a "Customers" menu and dashboard widgets that then answer not found |
| | | stop granting `admin` to club administrators | a large change to every club's roles and every `admin`-gated platform feature |
| DD-CR04 A request guard by tenant (barrier 2) | the boundary does not depend on any role row; a feature granted by hand, a future upstream default or a missed sync still reaches nothing; the seams exist (the lapse guards) | trust features only | one mistaken ACL row would open the operator's CRM to a club |
| DD-CR05 Link as a column on the register row | one club ↔ one company; the register is the operator's record of the club; no new table; the company page reads by `crm_company_id` (unique index) | a link table | many-to-many is not needed |
| | | a custom field on the company holding the register id | a value in an upstream encrypted custom-field store, not indexed for the reverse lookup, editable through the generic form without the register's rules |
| DD-CR06 One own pipeline next to the upstream default | the operator's stages differ from the generic ones; keeping the default avoids editing upstream seed rows | rename the default pipeline's stages | the upstream seed may re-create or expect them |
| DD-CR07 A daily overdue e-mail from an operator-organization job | the module sends no reminder; the weekly summary of D-060 proved the job pattern | in-app notifications only | the operator works on the phone and reads e-mail first; in-app only is easy to miss |
| | | a reminder per interaction (`reminder_minutes`) | not acted on by the module (no worker) and one e-mail per step is noise |
| DD-CR08 CSV import through upstream commands | audited records, the same validation as the forms; the CSV parser exists in the repo | Markdown with YAML front matter | needs a YAML parser dependency (Ask First) for a one-off import |
| | | direct SQL inserts | bypasses encryption, events, search and audit |
| DD-CR09 Invoice data from the register, billing details from the CRM | the register already holds who pays, from when and by which tier; the CRM holds the company's legal details | the upstream `sales` module | invoices, quotes and orders the company cannot issue yet; KSeF goes through an external tool (D-062 §5) |
| DD-CR10 Retention listed by the job, erasure by the operator | the same rule as the register's lapse (DD-PR11): no automatic deletion of a business record; the operator decides with the list in hand | automatic deletion after the period | an irreversible act without a human, before the lawyer has confirmed the period |
| DD-CR11 The glue lives in `pilot_register` | same operator scope, role, e-mail, menu group and guards; the link column is on its row | a new module `operator_crm` | a second copy of the operator scope helpers and guards; may be split later if the glue grows (Q-CR10) |

## Domain Vocabulary and Business Rules

### Pipeline "Vereino pilots" (Q-CR01, default)

| Order | Stage | Meaning | Closing? |
|---|---|---|---|
| 1 | Contact | first conversation or a reply to the operator's message | no |
| 2 | Demo | a demo planned or held | no |
| 3 | Pilot | the club agreed to a pilot; its register row exists | no |
| 4 | Deciding | the pilot is ending or has ended; the club decides | no |
| 5 | Paid | the club pays (won) | yes, won |
| 6 | Refused | the club said no (lost; loss reason from the upstream dictionary) | yes, lost |
| 7 | Silent | no answer after the last next step and one reminder (lost, reason "silent") | yes, lost |

### Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Operator tenant | the tenant of `pilotRegisterScope()` (`VEREINO_OPERATOR_TENANT_ID`, DD-PR01) | env | unset: the guard refuses every CRM request; the jobs log `configuration_missing` and do nothing |
| CRM feature | any feature id matching `customers.*` (and the `feature_toggles` features the spike lists) | `foundation/lib/feature-deny.ts` | a role ACL of another tenant holding one: stripped on the next sync; `acl-deny status` reports it; the guard refuses anyway |
| Company link | `pilot_register_pilots.crm_company_id` = a `customer_entities.id` of kind `company` in the operator scope | register row | unknown id, a person, another tenant's id: 404; a company already linked to another row: 409 `crm_company_already_linked`; stale `updatedAt`: 409 |
| Next step | a planned interaction of the company or its deal with `scheduled_at` | upstream `customer_interactions` | — |
| Overdue | a next step whose `scheduled_at` local date (Europe/Warsaw) is before today and whose status is still planned | `lib/crm-overdue.ts` (pure) | — |
| Overdue e-mail | one e-mail a day listing every overdue step, oldest first, and the contacts due for erasure; none when both lists are empty | job `pilot_register:crm-overdue` | `idempotencyKey` `crm-overdue:<operatorOrg>:<date>`; unset `VEREINO_OPERATOR_EMAIL`: skipped and logged |
| Billable month | a register row is billable in month M when status is `paid`, `first_paid_month` ≤ first day of M, and the row was not ended (`club_deleted_at`, status `ended`) before the first day of M | `lib/invoice-data.ts` (pure) | a billable row without `agreed_tier_label` is listed with "no tier"; without a month snapshot, active players "—" |
| Retention of a closed contact | a company whose deals are all closed as Refused or Silent, and every person only linked to such companies, is **due for erasure** 24 months (Q-CR05) after its last interaction or comment | `lib/crm-retention.ts` (pure) | listed in the daily e-mail; deleted only by the operator |
| Retention of a client contact | a company linked to a register row that is not ended: kept while linked; after the row ends (club left or deleted), the same 24 months count from the end | same | — |
| Erasure | `crm-erase-person` / `crm-erase-company` hard-delete the person or the company with its people (unless linked to another company), addresses, interactions, comments, tag and label assignments, deal links and search index entries, clear `crm_company_id` on the register row, and set `command_payload`, `snapshot_before` and `snapshot_after` to null on the CRM `action_logs` rows of those records (the `web_push audit-cleanup` precedent); the register row and its snapshots stay | commands in `pilot_register`, the upstream delete commands first | dry run lists what would go (counts); `--confirm <id>` required |
| Instance | the CRM is used on production; on staging it is enabled (same code) but the operator keeps no real contacts there (Q-CR11) | ops rule | — |

### Import file format (Q-CR09, default)

UTF-8 CSV, comma separated, header row required, dates `YYYY-MM-DD`; every file optional except `companies.csv`. `key` columns are the operator's own short ids used to join the files and to skip records on a second run.

| File | Columns (required in bold) |
|---|---|
| `companies.csv` | **key**, **name**, legal_name, tax_id, website, city, kind (`club`, `school`, `other`), club_slug (links the register row with that slug), notes |
| `people.csv` | **key**, **company_key**, **first_name**, **last_name**, role (job title, e.g. "board member", "coordinator"), email, phone, notes |
| `notes.csv` | **company_key**, **date**, **type** (`meeting`, `call`, `email`, `note`), **summary**, person_key, next_step, next_step_date |
| `deals.csv` | **company_key**, **stage** (a stage of the pipeline above), title, opened, closed, loss_reason |

A note becomes a done interaction with the summary as body; `next_step` + `next_step_date` become a planned interaction. An e-mail is recorded as its summary and date only, never as the full text (Q-CR08). Test files under `packages/app/.ai/qa/tests/pilot_register/fixtures/crm-import/` hold fictional clubs and people only.

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Operator | everything in the CRM (Q-CR04 set); link and unlink a company; read the club panel; read and download the invoice data; receive the overdue e-mail | a user of the operator tenant with the `operator` role; the operator scope comes from env, never from the request; a session of any other tenant is refused by the guard whatever its features | `customers.*` except `customers.email.*` (Q-CR04); `pilot_register.view` (club panel, invoice data), `pilot_register.manage` (link) |
| Club administrator, coach, guardian, participant (any club) | nothing in the CRM | the guard by tenant; no CRM feature after the strip | — |
| Training library tenant, any other non-club tenant | nothing | the same | — |
| Platform superadmin | nothing (`includeSuperadminRole: false` in the operator tenant; the superadmin's own tenant is not the operator tenant) | the guard by tenant | — |
| Operator in the shell | `crm-import`, `crm-erase-person`, `crm-erase-company`, `foundation acl-deny status` | shell access is the gate (many-clubs spec) | none |

**System-scope / cross-scope operations:** none new. Every CRM read and write runs in the operator scope from env. The deny list's strip runs per tenant inside the existing shell-only role-ACL sync (DD-M11), which already visits every tenant, and inside `createClub` for the club being created; it reads and writes only `role_acls` and `user_acls` of that tenant. The `AGENTS.md` exception list gains one clause on the pilot register entry (Ask First, Q-CR14): "the CRM guards read only the session's tenant id and compare it with the operator tenant; the `pilot_register:crm-overdue` job of the operator organization reads only rows of the operator scope".

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Companies, people, deals, pipelines, interactions, comments, tags, search, audit | reuse | `@open-mercato/core` `customers` (enabled) | `src/modules.ts` | DD-CR01 |
| Feature toggles required by `customers` | reuse | `@open-mercato/core` `feature_toggles` (enabled) | `src/modules.ts` | `customers` `requires` |
| Operator role and scope | reuse | `pilot_register` (`init-operator-scope`, `pilotRegisterScope()`) | `OPERATOR_FEATURES` | DD-CR02 |
| Feature deny list and strip | app-own | `foundation` (`lib/feature-deny.ts`, `services/acl-deny.ts`) | after `sync-role-acls-if-changed` and `createClub` | DD-CR03 |
| Request guard | app-own | `pilot_register` (`api/interceptors.ts` / `apiRequestGuard`, `backend/middleware.ts`) | existing seams of the lapse guards | DD-CR04 |
| Company ↔ register link | extend | `pilot_register` (column, route, dialog) | — | DD-CR05 |
| Club panel on the company page | extend | `pilot_register` injection widget | upstream company detail spot | REQ-CR05 |
| Usage summary | reuse | `pilot_register` usage rows (E45) | the E45 pure folding functions | REQ-CR05 |
| Overdue e-mail | reuse | `foundation` `registerModuleSchedule`, dispatch | worker `pilot_register:crm-overdue` | DD-CR07 |
| CSV parsing | extend (move) | `people/lib/import-csv.ts` → `@vereino/core` | pure function | DD-CR08 |
| Invoice data | app-own | `pilot_register` (`lib/invoice-data.ts`, route, page) | register rows + company billing | DD-CR09 |
| Club export / deletion coverage | extend | `club_core` `PLATFORM_CLUB_TABLES` | list entries | REQ-CR11 |
| Audit payload blanking on erasure | reuse | the `web_push audit-cleanup` pattern | `action_logs` by `resource_kind` + `resource_id` (unencrypted columns) | REQ-CR10 |

## Architecture and Data Flow

```text
operator (operator tenant) ── /backend/customers/** (upstream pages) ── /api/customers/** (upstream routes)
     guard pilot_register.crm-operator-only: session tenant == operator tenant ? pass : not found
     company page ── injection: Vereino club panel ── GET /api/pilot_register/crm/companies/{id}/club
                                                        └─ pilot_register_pilots (+ snapshots, usage rows) — operator scope only
     register detail ── [Link a company] ── POST /api/pilot_register/pilots/{id}/crm-link
     /backend/operator/invoice-data ── GET /api/pilot_register/invoice-data?month=YYYY-MM (+ CSV)

club user (any club tenant) ── /backend/customers/**, /api/customers/** ── guard → not found
                                no customers.* in any role ACL (strip after every sync and club creation)

deploy ── foundation sync-role-acls-if-changed ── auth sync-role-acls ── stripDeniedFeatures(each tenant ≠ operator)
club_core createClub ── setupInitialTenant ── stripDeniedFeatures(new club tenant)

scheduler ── pilot_register:crm-overdue {operator org} (daily 07:30 Europe/Warsaw)
              planned interactions before today + contacts due for erasure → one e-mail

shell ── pilot_register crm-import --dir <path> [--dry-run]   (upstream commands, operator scope)
      ── pilot_register crm-erase-person|crm-erase-company --id <id> [--confirm <id>]
      ── foundation acl-deny status
```

- **Module boundaries:** `customers` owns its records and pages unchanged; `pilot_register` owns the link, the panel, the guard, the jobs and the invoice data; `foundation` owns the deny list; `club_core` only lists the new platform tables.
- **Extension points:** upstream company detail injection spot; the API catch-all guard and page middleware seams; upstream commands for every write; upstream query helpers with decryption for every read.
- **Compatibility:** additive for Vereino contracts; a new column on `pilot_register_pilots`; the register list and detail responses gain `crmCompanyId` (additive). Platform tables arrive only through upstream migrations.

## User Journeys

### Journey J-CR01 — A new club, from the first call to the pilot

1. The operator gets a call from UKS Orlik Zielonka (fictional). On the phone they open Customers › Companies › New, type the club's name, add the coordinator as a person with an e-mail and a phone number, and create a deal in "Vereino pilots" at stage Contact with the next step "Send demo link" tomorrow.
2. After the demo they log a meeting summary and move the deal to Demo, next step "Board decision" on 2027-01-14.
3. On 2027-01-15 the overdue e-mail lists "UKS Orlik Zielonka · Board decision · 2027-01-14 · 1 day overdue".
4. The club agrees; the operator creates it (`club_core create-club`); its register row appears; the register detail offers "Link a company: UKS Orlik Zielonka". The operator confirms; the deal moves to Pilot.
5. The company page now shows the Vereino club panel: Pilot, start 2027-01-20, ends 2027-04-19, 23 active this week ↑, staff last signed in yesterday.

### Journey J-CR02 — A club refuses

1. A school says no after the demo. The operator moves the deal to Refused with the reason "no budget" and a summary.
2. Twenty-four months after the last note, the daily e-mail lists the school under "Contacts due for erasure".
3. The operator runs `crm-erase-company --id … --dry-run`, reads the counts, then `--confirm`; the company, its people and notes are gone, the audit payloads blanked.

### Journey J-CR03 — A club administrator never meets the CRM

1. A club administrator of KS Delfin signs in. The panel has no "Customers" group, no calendar of interactions, no CRM widget on the dashboard.
2. A copied link `/backend/customers/companies` shows the not-found page; `GET /api/customers/companies` answers 404.
3. The administrator adds `customers.companies.view` to a club role through the role editor (if the role editor allows it); the next request is still refused, and the next deploy's sync strips the feature.

### Journey J-CR04 — Importing the operator's notes

1. The operator exports the existing notes into `companies.csv`, `people.csv`, `notes.csv` and `deals.csv` on the server, outside the repository.
2. `yarn mercato pilot_register crm-import --dir ~/crm-import --dry-run` reports "companies 14, people 31, notes 87, deals 14; 2 problems: notes.csv line 40 date '2026-13-01' invalid; people.csv line 12 company_key 'ks-x' unknown".
3. After the fixes the real run creates the records; a second run creates nothing.

### Journey J-CR05 — Invoice data for a month

1. On the first working day of May the operator opens Operator › Invoice data, month April.
2. The list shows the paying clubs with their legal names, tax ids, the agreed tier and April's active players; one row says "no company linked".
3. The operator downloads the CSV and enters the invoices in the external invoicing tool.

## UI and Interaction Contracts

References: `.ai/guides/backend-ui.md`; the upstream CRM pages are used as installed (no change). Closest Vereino references: `pilot_register/components/PilotsTable.tsx`, `PilotDetailView.tsx` (its `end` dialog). Mockups are text only.

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| Upstream CRM pages | companies, people, deals and pipeline board, interactions and tasks, settings | upstream routes | upstream | upstream | upstream; plus the guard's not-found for other tenants | REQ-CR01, REQ-CR03 |
| Register detail `/backend/operator/pilots/[id]` | "Link a company" / "Change" / "Unlink" with suggestions by club name; linked company shown with a link | `POST /api/pilot_register/pilots/{id}/crm-link` | the `end` dialog | `Dialog`, company `LookupSelect` (`/api/customers/companies?search=`), `ErrorSummary` | 409 already linked (names the other row), 409 stale, 404 | REQ-CR04 |
| Company page injection "Vereino club" | register summary, usage summary, mismatch hint, links | `GET /api/pilot_register/crm/companies/{id}/club` | `PilotDetailView.tsx` summary | `Card`, `StatusBadge` (status variants, never `brand`), trend with text | loading, not linked ("Not linked to a club" + link to the register list), usage not available ("—"), error | REQ-CR05, REQ-CR06 |
| `/backend/operator/invoice-data` | month chooser, list, CSV download | `GET /api/pilot_register/invoice-data` | `PilotsTable.tsx` | `Page`, `DataTable`, month `Select`, download button | loading, empty ("No club is billable in this month"), error, permission denied | REQ-CR09 |

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Operator | "Operator" → "Pilots", "Usage", "Invoice data", "Size tiers"; "Customers" (upstream group) → "People", "Companies", "Deals", tasks | upstream CRM widgets on the operator's dashboard (Q-CR04) | sign in → Customers › Deals › pipeline (2 taps) |
| Any club role | unchanged; no "Customers" group | no CRM widget | — |

### Company page panel (text mockup)

```text
┌ Vereino club ───────────────────────────────────────┐
│ UKS Orlik Zielonka (orlik-zielonka)  [Register →]    │
│ Pilot · 2027-01-20 → 2027-04-19 · first paid 05-2027 │
│ Tier M (agreed) · active players (Mar): 47           │
│ Staff last signed in: yesterday · active 7 d: 23 ↑   │
│ ⚠ Deal stage "Deciding", register "Pilot"            │
└──────────────────────────────────────────────────────┘
```

### Overdue e-mail (text mockup)

```text
Subject: Vereino CRM — 3 overdue next steps (2027-01-15)

Overdue
  UKS Orlik Zielonka · Board decision · 2027-01-14 · 1 day
  KS Delfin · Send contract draft · 2027-01-08 · 7 days
Contacts due for erasure (24 months after the last contact)
  SP 12 Przykładowo · refused · last contact 2025-01-10
[Open CRM →]
```

- **Localization:** `pilot_register/i18n/en.json`, `pl.json` for the glue; the upstream catalogs for the CRM (pl exists); the pipeline's stage names are seeded in the operator's language (pl on production, Q-CR01).
- **Design-system and theming:** semantic tokens and shared primitives; light and dark, desktop and 375 px, en and pl.

## Data Models

No Vereino table is added. Upstream tables arrive with the enabled modules (32 `customers` migrations and the `feature_toggles` migrations): `customer_entities`, `customer_people`, `customer_companies`, `customer_deals`, `customer_interactions`, `customer_comments`, `customer_addresses`, `customer_tags`, `customer_labels`, `customer_pipelines`, `customer_pipeline_stages`, `customer_company_billing` and the rest listed in the module's `data/entities.ts`. Their personal columns are encrypted by the module's `encryption.ts` (names, e-mails, phones, addresses, descriptions, interaction and comment bodies, deal titles) with the operator tenant's key.

### `pilot_register_pilots` (one new column)

| Field | Type | Scope / index | Lifecycle |
|---|---|---|---|
| `crm_company_id` | uuid, null | unique partial index (`organization_id`, `crm_company_id`) where not null | set, changed and cleared only by the link action and by `crm-erase-company`; a scalar id, no relation |

### Platform tables in `PLATFORM_CLUB_TABLES`

Every table of the enabled modules with a `tenant_id` column (the build lists them from the installed catalogue, as #498 did): module `customers` and `feature_toggles`, kind `data`, key `tenant`. A club's rows in them are only the upstream seed configuration, if any (Q-CR13).

## API, Command, and Error Contracts

Every new route resolves the operator scope from env, fails closed with 503 `configuration_missing`, is refused by the tenant rule with 404 for another tenant, and has per-method `metadata` + `openApi`.

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| guard | `pilot_register.crm-operator-only` (API and page) | session tenant = operator tenant | — | pass | 404 / not-found page for any other tenant; unset scope: everyone refused | REQ-CR03 |
| `POST` | `/api/pilot_register/pilots/{id}/crm-link` | `pilot_register.manage` | `{ companyId: uuid | null, updatedAt }` | register row view with `crmCompanyId`; command `pilot_register.pilots.link_crm_company` logged | 404 (row or company), 409 `crm_company_already_linked`, 409 stale | REQ-CR04 |
| `GET` | `/api/pilot_register/crm/companies/{companyId}/club` | `pilot_register.view` | — | `{ pilotId, clubName, clubSlug, status, startDate, endDate, firstPaidMonth, agreedTierLabel, latestSnapshot: { month, activePlayers, tierLabel }, usage: { latestDay, lastStaffSignInDay, active7d, active7dTrend, quietSince } | null, dealStageMismatch: { dealStage, registerStatus } | null }` | 404 (not linked or unknown) | REQ-CR05, REQ-CR06 |
| `GET` | `/api/pilot_register/invoice-data` | `pilot_register.view` | `month` (YYYY-MM), `format` (`json` default, `csv`) | `{ items: [{ pilotId, clubName, companyId, legalName, taxId, billing: { bankName, paymentTerms }, month, agreedTierLabel, activePlayers }], total, page, pageSize, totalPages }` or a CSV | 400 bad month | REQ-CR09 |
| `GET` (existing) | `/api/pilot_register/pilots`, `/pilots/{id}` | unchanged | unchanged | gain `crmCompanyId`, `crmCompanyName` (additive) | unchanged | REQ-CR04 |
| worker | `pilot_register:crm-overdue` | scheduled-job scope guard + operator scope equality | — | one e-mail | idempotent per day | REQ-CR07, REQ-CR10 |
| CLI | `pilot_register crm-import --dir <path> [--dry-run]` | shell | CSV files | one JSON line: counts created / skipped, problems | exit 1 on any problem (nothing written) | REQ-CR08 |
| CLI | `pilot_register crm-erase-person --id <id> [--dry-run | --confirm <id>]`, `crm-erase-company …` | shell | ids | counts deleted and blanked | refuses without `--confirm`; 404 outside the operator scope | REQ-CR10 |
| CLI | `foundation acl-deny status` | shell | — | one JSON line per tenant with offending role/user ACL counts (no names) | exit 1 when any | REQ-CR02 |

Error codes added to `pilot_register/lib/error-codes.ts`: `crm_company_already_linked`, `crm_company_not_found`, `invoice_month_invalid`.

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| `auth sync-role-acls` (deploy) | `foundation sync-role-acls-if-changed` | `stripDeniedFeatures` per tenant | CRM features removed outside the operator tenant | idempotent; counts logged |
| `createClub` | `club_core` | `stripDeniedFeatures` for the new tenant | — | part of creation; a failure is a creation problem that the resume path repeats |
| daily 07:30 Europe/Warsaw | scheduler (operator organization) | `pilot_register:crm-overdue` | one e-mail `pilot_register.crm_overdue` (en/pl) | `idempotencyKey` `crm-overdue:<operatorOrg>:<date>`; a missed day is not caught up (the next day lists the same steps) |
| `customers.company.deleted` | `customers` | `pilot_register` subscriber | clears `crm_company_id` on the row that pointed at it | idempotent |
| `customers.deal.won` / `.lost` | `customers` | upstream notification to the deal owner (operator tenant only) | — | upstream |
| `pilot_register.pilots.link_crm_company` | `pilot_register` | action log | — | undoable by the opposite action |

## Security, Privacy, and Compliance

- **Authorization and isolation (D-034):** two independent barriers (DD-CR03, DD-CR04). TEST-CR01 runs on two clubs and the operator tenant. `inventory/customers.json` lists every upstream route so an upgrade that adds one fails `route-isolation:check` until it is reviewed; the guard covers it anyway by path prefix.
- **Upgrade watch:** the deny list is by pattern (`customers.*`), so a new upstream feature is covered; a new upstream page outside the guarded prefixes (as `/backend/calendar` and `/backend/customer-tasks` are today) is caught by a unit test that reads the installed module's `backend/` routes and fails when one is not under a guarded prefix.
- **Data minimisation:** the club panel reads only register and usage rows (status, dates, tier label, counts); no club table, no person. No club person is copied into the CRM by the app. E-mails are recorded as summaries (Q-CR08). The overdue e-mail names companies and steps, not people.
- **Controller and legal basis:** Vereino (the operator) is the controller of CRM contacts; the expected basis is art. 6(1)(f) GDPR (legitimate interest in B2B contact with clubs and schools) — **item for the lawyer** (Q-CR12), with the information duty of art. 14 for contacts the operator did not collect from the person (for example a coordinator named by a board member).
- **Record of processing:** `docs/compliance/ropa.md` section "Vereino as controller": O1 operator CRM (contacts of clubs and schools: name, role, e-mail, phone, notes; retention R-O1), O2 pilot register (club identifiers, dates, counts; until now not recorded).
- **Retention:** R-O1 — contacts of refused or silent companies: 24 months after the last contact (Q-CR05); of client companies: while linked to a register row that is not ended, then 24 months; listed daily, erased by the operator.
- **Erasure and access requests:** on a person's request the operator runs `crm-erase-person`; an access request is answered from the person's page (the upstream page shows every field and interaction); recorded in `docs/compliance/data-subject-requests.md` (a new "operator CRM" section).
- **Audit:** upstream commands write `action_logs` in the operator scope (encrypted payloads); erasure blanks the payloads of the erased records by `resource_kind` and `resource_id` only (never a search of encrypted columns).
- **Keys:** the CRM columns are encrypted with the operator tenant's key (pilot register phase 1); the key inventory (`docs/compliance/key-inventory.md`) gains the `customers` encryption maps of the operator tenant.
- **Abuse and failure modes:** unset operator scope: guard refuses everyone, jobs do nothing; a staging copy of production would carry CRM contacts — the CRM is kept on production only (Q-CR11), and the staging refresh procedure deletes CRM rows of the operator tenant (ops note in phase 1).

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-CR01 | security (API + UI) | operator tenant; clubs A and B (administrator, coach, guardian each); a superadmin; the module enabled | create a club; run `auth sync-role-acls` and the strip; as each club role, open every guarded page and call every `/api/customers/**` route (from the platform inventory); add `customers.companies.view` to club A's admin role by direct write; search club A for a CRM company name; open club dashboards | no club tenant role or user ACL holds a CRM feature after creation and after the sync (until the manual write); every club role, club B and the superadmin get 404 / not-found even with the manual feature; no "Customers" menu group and no CRM widget; club search finds nothing; operator 200 on the same calls; `acl-deny status` reports the manual row and the next strip removes it | REQ-CR02, REQ-CR03 |
| TEST-CR02 | integration (UI) | operator tenant after `init-operator-scope` | as the operator create a company, a person, a deal in "Vereino pilots", a planned interaction; move the deal through the stages | records saved and audited; the pipeline has the seven stages in order; pl and en, 375 px | REQ-CR01, REQ-CR06 |
| TEST-CR03 | integration (API + UI) | a register row with snapshots and usage rows; two companies | link company 1; try to link company 2 to the same row and company 1 to another row; open company 1's page; unlink; delete company 1 | panel shows exactly the listed fields and nothing else (response keys asserted); 409 already linked; stale 409; mismatch hint when stage ≠ status; after delete the row's `crm_company_id` is null | REQ-CR04, REQ-CR05, REQ-CR06 |
| TEST-CR04 | integration (worker + e-mail) | planned interactions yesterday, 7 days ago and tomorrow; a done one in the past; a refused company with a last contact 25 months ago | run the worker; again the same day; with `VEREINO_OPERATOR_EMAIL` unset; send a forged payload with another organization | one e-mail with the two overdue steps oldest first and the refused company under erasure; nothing on the second run; skip logged; forged payload refused | REQ-CR07, REQ-CR10 |
| TEST-CR05 | integration (CLI) | fictional CSV fixtures with one invalid line, then fixed | `crm-import --dry-run`; real run; second run | problems reported with file and line, nothing written; records created with audit entries; a `club_slug` links the register row; second run creates nothing | REQ-CR08 |
| TEST-CR06 | integration (API + UI) | rows paid from March, paid from May, ended in April, deciding; snapshots; one billable row without a company | open April's invoice data; download CSV | exactly the billable rows with tier and April's count; "no company linked" shown; no amount column | REQ-CR09 |
| TEST-CR07 | integration (CLI) | a company with two people, notes, comments, a deal and a link; one person also linked to a second company | `crm-erase-company --dry-run`, then `--confirm`; `crm-erase-person` for the other | counts first, nothing deleted; then records, search entries and audit payloads gone, the shared person kept, the register row kept with `crm_company_id` null | REQ-CR10 |
| TEST-CR08 | integration (CLI) | module enabled; a club with seeded data | `club_core export-club`, `delete-club --dry-run`, `--confirm` | both run (no uncovered table); the club tenant has no `customer_*` personal rows; the operator tenant's CRM untouched | REQ-CR11 |
| unit | `foundation/lib/feature-deny.ts`; `pilot_register/lib/crm-overdue.ts`, `crm-retention.ts`, `invoice-data.ts`, `crm-import-format.ts`; the CSV parser in `@vereino/core`; the guarded-prefix test over the installed `customers/backend` routes | 100 % lines/branches/functions | — | — | REQ-CR02, REQ-CR03, REQ-CR07…REQ-CR10 |

Integration test ids for the runner: `ISSUE-<story>-crm-*` per build story, one id per run. The `ISSUE-628-cross-club-isolation` suite runs the platform inventory.

## Implementation Phases

Nothing is built before this spec is Ready and the Ask First items Q-CR03 (enabling `customers` and `feature_toggles` with their migrations), Q-CR14 (`AGENTS.md` wording) and Q-CR15 (the new register column and its migration) have the owner's yes. Both conditions were met on 2026-12-10 (owner decision on PR #1419). Any further module the phase 1 spike needs still needs a separate yes, and real contacts go into the production CRM only after the lawyer confirms Q-CR05 and Q-CR12.

### Phase 1 — Enable the module for the operator only (story E46-S02)

- **Depends on:** this spec Ready; Q-CR03 approved
- **Outcome:** the operator uses the upstream CRM; no club can reach it.
- **Deliverables:** spike report (modules needed at run time); `src/modules.ts` entries; `OPERATOR_FEATURES` and the operator tenant's seed and pipeline in `init-operator-scope`; `foundation/lib/feature-deny.ts`, `services/acl-deny.ts`, the strip in `sync-role-acls-if-changed` and `createClub`, `acl-deny status`; the two guards; `PLATFORM_CLUB_TABLES` entries; `inventory/customers.json`; the guarded-prefix unit test; `AGENTS.md` wording; ops note (run `init-operator-scope` and the sync after deploy; staging refresh deletes CRM rows).
- **Requirements closed:** REQ-CR01, REQ-CR02, REQ-CR03, REQ-CR06, REQ-CR11, REQ-CR12 (upstream pages)
- **Tests:** TEST-CR01, TEST-CR02, TEST-CR08, unit
- **Validation:** `yarn generate`, `yarn verify`, `yarn test:integration:vereino --filter <id>` per test; migrations come from the platform and are reviewed, never applied to a real database by hand
- **Exit gate:** on a multi-club instance the operator works in the CRM and every club role meets not-found on every CRM path; `export-club` / `delete-club` run.

### Phase 2 — Link, club panel and invoice data (story E46-S03)

- **Depends on:** phase 1; Q-CR15 approved; the club panel's usage part after E45 phase 1 (PR #1399) has landed (without it the panel shows the register part and "—")
- **Deliverables:** `crm_company_id` + migration; link route, dialog and register list/detail fields; the company page injection and its route; mismatch hint; `customers.company.deleted` subscriber; `lib/invoice-data.ts`, route, page, CSV; menu item; i18n; inventory entries.
- **Requirements closed:** REQ-CR04, REQ-CR05, REQ-CR09, REQ-CR12 (glue screens)
- **Tests:** TEST-CR03, TEST-CR06, unit

### Phase 3 — Overdue e-mail, import, retention and erasure (story E46-S04)

- **Depends on:** phase 1 (import's `club_slug` link needs phase 2)
- **Deliverables:** `pilot_register:crm-overdue` worker and schedule, templates en/pl; `lib/crm-overdue.ts`, `crm-retention.ts`; `crm-import` with the format doc in `docs/ops/operator-crm.md` and fictional fixtures; the CSV parser moved to `@vereino/core` (people import unchanged in behaviour); `crm-erase-person`, `crm-erase-company`; `ropa.md`, `retention.md`, `data-subject-requests.md`, `key-inventory.md`, lawyer item in `legal-verification.md`.
- **Requirements closed:** REQ-CR07, REQ-CR08, REQ-CR10
- **Tests:** TEST-CR04, TEST-CR05, TEST-CR07, unit
- **Exit gate:** the operator's real notes are imported on production (outside the repository) and the first overdue e-mail arrives.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-CR01 | J-CR01 | `src/modules.ts`, `OPERATOR_FEATURES` | 1 | TEST-CR02 | CR-AC-01 |
| REQ-CR02 | J-CR03 | deny list, strip, `acl-deny status` | 1 | TEST-CR01, unit | CR-AC-02 |
| REQ-CR03 | J-CR03 | guards, `inventory/customers.json` | 1 | TEST-CR01, unit | CR-AC-02 |
| REQ-CR04 | J-CR01 step 4 | `crm_company_id`, `crm-link` | 2 | TEST-CR03 | CR-AC-03 |
| REQ-CR05 | J-CR01 step 5 | `crm/companies/{id}/club` | 2 | TEST-CR03 | CR-AC-03 |
| REQ-CR06 | J-CR01 | pipeline seed, mismatch hint | 1, 2 | TEST-CR02, TEST-CR03 | CR-AC-04 |
| REQ-CR07 | J-CR01 step 3 | `pilot_register:crm-overdue` | 3 | TEST-CR04 | CR-AC-05 |
| REQ-CR08 | J-CR04 | `crm-import`, format | 3 | TEST-CR05 | CR-AC-06 |
| REQ-CR09 | J-CR05 | `invoice-data` | 2 | TEST-CR06 | CR-AC-07 |
| REQ-CR10 | J-CR02 | retention, erasure CLIs, compliance docs | 3 | TEST-CR04, TEST-CR07 | CR-AC-08 |
| REQ-CR11 | — | `PLATFORM_CLUB_TABLES` | 1 | TEST-CR08 | CR-AC-09 |
| REQ-CR12 | all surfaces at 375 px | — | 1, 2 | TEST-CR02, TEST-CR03, TEST-CR06 | CR-AC-10 |

## Rollout, Migration, and Rollback

- Migrations: the upstream `customers` and `feature_toggles` migrations (phase 1, Ask First Q-CR03) and one additive column on `pilot_register_pilots` (phase 2, Q-CR15), generated with `yarn db:generate` and reviewed; applied by the deploy.
- After the phase 1 deploy on each instance: `yarn mercato pilot_register init-operator-scope` (features, seed, pipeline, overdue schedule in phase 3) and the role-ACL sync with the strip (the deploy runs it, DD-M11); `foundation acl-deny status` must report 0.
- Rollback: remove the modules from `src/modules.ts` (the tables stay unused; the deny list stays harmless); the glue routes and the column stay unused. No club data changes at any point.
- Observability: `foundation acl-deny status`; the overdue e-mail's dispatch log; the action log of the operator scope.

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| An upstream default or page reaches a club role | the operator's contacts or the CRM UI visible to a club | two barriers; pattern deny list; path guard; inventory and guarded-prefix tests fail on upgrade | low |
| `customers` needs more platform modules at run time | more surface, more migrations | spike first; each extra module is Ask First (Q-CR03) | medium until the spike |
| Upstream seed rows in every club tenant | clutter, export size | config rows only, no personal data, covered by `PLATFORM_CLUB_TABLES`; Q-CR13 | low |
| CRM contacts on a staging copy | personal data outside production | CRM kept on production; the staging refresh deletes the operator tenant's CRM rows | low |
| Free-text notes name third persons | erasure of a person leaves their name in another company's note | the operator edits notes on an erasure request; listed in the data-subject request procedure; lawyer item | accepted |
| Deal stage and register status drift apart | wrong picture of a club | mismatch hint on the company page | accepted |
| Invoice data used as an invoice | wrong amounts | no amounts in the list; the external tool computes them from the price list | low |

## Acceptance Criteria

- [ ] **CR-AC-01** — The operator creates and edits companies, people, deals in "Vereino pilots", interactions and comments in the operator tenant.
- [ ] **CR-AC-02** — No role or user ACL of any tenant other than the operator's holds a CRM feature after club creation or a sync; every CRM page and API call from any other tenant, the superadmin included, answers not found, even with a feature added by hand; no club sees a CRM menu, widget or search result.
- [ ] **CR-AC-03** — A company is linked to at most one register row and back; its page shows the register status, dates, tier, latest snapshot and usage summary and nothing else from the club.
- [ ] **CR-AC-04** — The pipeline has the agreed stages; a stage/status mismatch is shown, never corrected automatically.
- [ ] **CR-AC-05** — The operator receives one e-mail a day listing every overdue next step (and contacts due for erasure), none when there is nothing to list.
- [ ] **CR-AC-06** — The CSV import validates first, writes through audited commands, and a second run creates nothing; no real club or person is in the repository.
- [ ] **CR-AC-07** — The invoice-data list for a month lists exactly the billable clubs with legal details, tier and active players, and no amount.
- [ ] **CR-AC-08** — The record of processing, retention rule and erasure commands exist; erasure removes the records, search entries and audit payloads; the legal basis is on the lawyer list.
- [ ] **CR-AC-09** — `club_core export-club` and `delete-club` run with the module enabled.
- [ ] **CR-AC-10** — The glue screens work at 375 px and on desktop, in en and pl, light and dark, with loading, empty, error and permission states.
- [ ] Every affected API and UI path has self-contained integration coverage and `yarn verify` passes.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md`, `.ai/guides/spec-delivery.md`, `om-spec-writing`, `SPEC-000-template.md`, the pilot register and usage statistics specs, the installed `customers` module |
| Data models, APIs, events, UI, and tests are internally consistent | pass | traceability table |
| Every workflow completes end to end without a catch-all integration phase | pass | phases 1–3 are vertical slices |
| Platform-native reuse and extension points were chosen before custom code | pass | the CRM is upstream; glue through commands, guards, injection, schedules |
| UI contracts identify references, canonical components, and theme/state coverage | pass | UI contracts table |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | phases |
| Open Questions answered and Ask First items approved | pass | owner decision 2026-12-10 on PR #1419: Q-CR01…Q-CR16 resolved; Ask First Q-CR03, Q-CR14, Q-CR15 approved; Q-CR05/Q-CR12 stay on the lawyer list and gate only production use with real contacts |

Verdict: `Ready for implementation` — production use with real contacts waits for the lawyer's confirmation of Q-CR05 and Q-CR12 (staging uses fictional data).

## Open Questions

Each question has a recommended default that the auto-decide pass may apply. **Ask First** items need the owner's explicit yes on the PR; a default does not approve them. All questions were resolved by the owner on PR #1419 on 2026-12-10.

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-CR01 | Which stages does the "Vereino pilots" pipeline have, and in which language are they named? | Władek Kuć | phase 1 | **Resolved 2026-12-10** (owner, PR #1419, recommended default accepted): Contact, Demo, Pilot, Deciding, Paid (won), Refused (lost), Silent (lost); named in Polish on production (Kontakt, Demo, Pilotaż, Decyzja, Płaci, Odmowa, Cisza) |
| Q-CR02 | Is the upstream `sales` module (quotes, orders, invoices) ever enabled for the operator? | Władek Kuć | no | **Resolved 2026-12-10** (owner, PR #1419, recommended default accepted): no; invoice data goes to an external KSeF-capable tool; revisit when the company and the accountant choose the tool |
| Q-CR03 | ⚠ **Ask First:** enable the upstream `customers` module and the `feature_toggles` module it requires, with their migrations (32 for `customers`), on every instance? If the spike finds that it needs further modules at run time (for example `currencies` or `workflows`), each comes back for a separate yes. | Władek Kuć | phase 1 | **Resolved 2026-12-10** (owner, PR #1419): **Ask First approved** — enable the upstream `customers` module and the `feature_toggles` module it requires, with their migrations, on every instance; any further module the spike finds necessary at run time (for example `currencies` or `workflows`) comes back to the owner for a separate yes |
| Q-CR04 | Which CRM features does the `operator` role get? | Władek Kuć | phase 1 | **Resolved 2026-12-10** (owner, PR #1419, recommended default accepted): every `customers.*` feature except `customers.email.*` (no mailbox), plus `dashboards.view` for the four CRM widgets |
| Q-CR05 | How long are contacts of a club or school that refused or went silent kept? And those of a client after it leaves? | Władek Kuć + lawyer | phase 3 | **Resolved 2026-12-10** (owner, PR #1419, recommended default accepted; built now): 24 months after the last contact for refused or silent contacts and for former clients; listed by the daily job, erased by the operator. ⚖ The retention stays on the lawyer list with Q-CR12; real contacts on production only after the lawyer confirms |
| Q-CR06 | Is the link between a company and a club created automatically when a pilot starts? | Władek Kuć | phase 2 | **Resolved 2026-12-10** (owner, PR #1419, recommended default accepted): suggested (same name), confirmed by the operator; never automatic |
| Q-CR07 | Should the deal's stage follow the register status automatically (Pilot → Deciding → Paid)? | Władek Kuć | phase 2 | **Resolved 2026-12-10** (owner, PR #1419, recommended default accepted): no; a mismatch hint on the company page only |
| Q-CR08 | Are e-mail threads stored, or only summarised? | Władek Kuć | phase 1 | **Resolved 2026-12-10** (owner, PR #1419, recommended default accepted): summaries and dates only; no mailbox connected; `customers.email.*` not granted |
| Q-CR09 | The import format? | Władek Kuć | phase 3 | **Resolved 2026-12-10** (owner, PR #1419, recommended default accepted): four CSV files as in *Import file format*, parsed by the existing in-house CSV parser (no new dependency); Markdown with front matter would need a YAML parser (a new dependency, Ask First) |
| Q-CR10 | Does the glue live in `pilot_register` or in a new module? | Władek Kuć | phase 1 | **Resolved 2026-12-10** (owner, PR #1419, recommended default accepted): in `pilot_register` (DD-CR11) |
| Q-CR11 | Is the CRM used on staging as well as production? | Władek Kuć | phase 1 | **Resolved 2026-12-10** (owner, PR #1419, recommended default accepted): production only for real contacts; enabled on staging with fictional data; the staging refresh deletes the operator tenant's CRM rows |
| Q-CR12 | ⚖ **Item for the lawyer:** confirm Vereino as controller of CRM contacts, art. 6(1)(f) as the legal basis, the art. 14 information to contacts not collected from them, and the retention of Q-CR05 | Władek Kuć + lawyer | no | **Resolved 2026-12-10** (owner, PR #1419, recommended default accepted; built now): Vereino as controller, art. 6(1)(f) and the art. 14 information (with the retention of Q-CR05) go on "Items for the lawyer" in `docs/compliance/legal-verification.md`. ⚖ **Real contacts on production only after the lawyer confirms**; staging uses fictional data |
| Q-CR13 | The upstream `seedDefaults` puts CRM dictionaries, a default pipeline and custom field definitions into every new club tenant (configuration, no personal data). Accept, or suppress for club tenants? | Władek Kuć | phase 1 | **Resolved 2026-12-10** (owner, PR #1419, recommended default accepted): accept (covered by `PLATFORM_CLUB_TABLES`, invisible to clubs); suppressing would need an override of upstream setup |
| Q-CR14 | ⚠ **Ask First:** add the CRM guard and the `pilot_register:crm-overdue` job to the pilot register entry of the `AGENTS.md` exception list (wording in *Users, Permissions, and Scope*)? | Władek Kuć | phase 1 | **Resolved 2026-12-10** (owner, PR #1419): **Ask First approved** — add the CRM guard and the `pilot_register:crm-overdue` job to the pilot register entry of the `AGENTS.md` exception list, with the wording in *Users, Permissions, and Scope* |
| Q-CR15 | ⚠ **Ask First:** add the nullable column `pilot_register_pilots.crm_company_id` with a unique partial index and its migration? | Władek Kuć | phase 2 | **Resolved 2026-12-10** (owner, PR #1419): **Ask First approved** — add the nullable column `pilot_register_pilots.crm_company_id` with a unique partial index and its migration |
| Q-CR16 | Are the four upstream CRM dashboard widgets shown to the operator, and is the upstream interactions calendar (`/backend/calendar`) used? | Władek Kuć | no | **Resolved 2026-12-10** (owner, PR #1419, recommended default accepted): yes to both, for the operator only |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-10-vereino-operator-crm/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row). Never add rows to this section.
