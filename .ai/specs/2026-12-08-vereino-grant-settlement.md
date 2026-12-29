# Vereino — grant settlement: costs assigned to grants and the settlement statement (E41, D-056)

**Date**: 2026-12-08
**Status**: Draft — spec story #1345 (epic #1344, decision D-056). Waits for the owner's answers to the Open Questions and the Ask First approvals (Q-G01, Q-G12, Q-G13) on the spec PR.

> **Moved to Enterprise (D-063, owner decision of 2026-12-19 on epic #1344).** Grant settlement is built in the Vereino Enterprise package, outside this repository; epic E41 #1344 closed on 2026-12-19 and the owner-answers PR #1361 was closed unmerged (D-063). The public side is limited to the module id `grant_settlement` in the `enterprise-switch` block of `packages/app/src/modules.ts`. The open questions and Ask First items below are not answered here, and the status line above records the state of 2026-12-08, not pending work. This spec stays here as history and is not extended in the public repository.

> Use `om-spec-writing` for every new application, multi-module feature, or other non-trivial business slice. Keep every section below; write `N/A — {reason}` when a section does not apply. Change the status to `Ready for implementation` only after every blocking open question is resolved and the traceability table covers every requirement.

## TLDR

D-056 (owner, 2026-12-08) makes grant settlement a Vereino module. This spec designs it.

- **What is built:** a new module `grant_settlement` with four parts:
  - a **grant register**: source, programme, agreement, amount, own contribution, period, sections and groups, budget lines;
  - a **cost register**: the club's cost documents (invoice, bill, contract, payroll), with a photo or scan;
  - **assignments**: a cost, or a part of it, goes to one or more grants and budget lines, as grant money or as own contribution. The same amount can never be claimed twice;
  - a **statement** per grant for the settlement report: budget against spent per line, own contribution, the list of documents, and the participants and attendance of the grant's groups in its period. Export as CSV and as a print page (PDF through the browser); XLSX only if a new dependency is approved.
- **Who benefits:** the club administrator and the treasurer, who settle grants today in spreadsheets and by hand-written notes on invoices; the coordinator, who needs the attendance part.
- **What is reused:** sessions and attendance (`activities`), sections and groups (`club_core`, `groups`), people (`people`), file storage (`attachments`), audit and undo (commands), the many-clubs isolation (D-034) and the club data export and deletion (`foundation` club tables).
- **What Vereino does not have today:** any record of the club's costs. `payments` holds money coming in (charges, payments, incoming transfers; bank debits are skipped on import). So the cost register is new.
- **Smallest coherent outcome (phase 1):** a club registers a grant with its budget lines, enters its costs and assigns them, and cannot claim one amount twice.

## Problem Statement

- **Today.** The academy coordinator named grant settlement as his biggest time sink (D-016, D-018):
  - about 12 grants a year;
  - each invoice is split between grants, described on the original and tabulated;
  - rules differ per agreement, allocations can be rejected, and a substantive report is required;
  - a double claim (the same amount under two grants) can lose a whole grant.
- **Other clubs.** Clubs met since live on municipal grants and owe annual reports (A11). No account of a whole settlement is recorded (D-018 evidence item 1 is still open).
- **Why Vereino.** The statement needs data Vereino already holds: who trained, in which group, how often, in which period. The club types it again from paper lists or from another app today.
- **Why a hard block.** A spreadsheet cannot stop the same invoice line from being claimed in two files. Only one shared register with one rule can.

## Overview and Success Measures

- **Primary outcome:** a club settles one real grant with the statement (its report needs no other cost table), and no amount is claimed twice. Target: one pilot club settles one grant in 2027.
- **Leading indicators:**
  - costs entered and assigned per month per club;
  - share of a grant's awarded amount covered by assigned costs before the settlement due date;
  - double-claim attempts blocked (count of `grant_settlement_cost_overassigned` and `grant_settlement_cost_duplicate` refusals);
  - statement exports per grant.
- **Baseline:** unknown. The coordinator gave no hours. Measurement plan: before phase 2 ships, ask the first club how many hours its last settlement took and what had to be corrected (brief collection plan, D18 entry).
- **Market / product reference:** not benchmarked; the D-018 benchmark (item 3) is still open and is not a precondition of D-056.
  - Municipal grant portals (for example Witkac) take offers and reports but do not keep the club's cost documents or stop a double claim across funders (to verify in the benchmark).
  - NGO bookkeeping software keeps cost documents with a funding source per line, run by an accountant.
  - **Adopted:** a document register with a split across funding sources, and a statement built from the agreement's cost estimate (budget lines).
  - **Rejected:** bookkeeping (a chart of accounts, postings, KSeF). It is out of scope (D-056) and the club's accountant owns it.

## Goals

- **REQ-G01** — Staff keep a register of the club's grants from every source (municipal, ministry, PZPN, foundation, sponsor, other): funder, programme, agreement number, awarded amount, required own contribution, period of eligible costs, settlement due date, the sections and groups the grant funds, and a status.
- **REQ-G02** — Each grant has budget lines copied from its agreement's cost estimate. Each line has an amount from the grant and an amount from own contribution. A grant's lines can be copied from an earlier grant.
- **REQ-G03** — Staff keep a register of the club's cost documents: kind, number, issuer, dates, amounts, description and a photo or scan. The same document cannot be entered twice.
- **REQ-G04** — A cost, or parts of it, is assigned to one or more grants and budget lines, each part as grant money or as own contribution. The sum of a cost's parts never exceeds its eligible amount (the **double-claim rule**). The grant-money parts of a grant never exceed its awarded amount.
- **REQ-G05** — On a phone, the treasurer photographs a document, enters it and assigns it in one flow, and sees how much of each grant and line is still free (D-029).
- **REQ-G06** — A statement per grant shows each budget line's planned and assigned amounts (grant money and own contribution), the differences, and the list of documents with their assigned parts.
- **REQ-G07** — The statement exports as CSV and as a print page that saves as PDF.
- **REQ-G08** — For each cost, Vereino gives the text to write on the original document ("financed from …"), per grant, so the description matches the register.
- **REQ-G09** — The statement shows the participants and attendance of the grant's sections and groups within its period: sessions held, participants, attendances, per group; a named list only when the grant needs it (Q-G06).
- **REQ-G10** — The statement exports as XLSX (only if Q-G13 approves a dependency).
- **REQ-G11** — A grant marked as submitted locks its assignments and budget. Reopening needs the club administrator and a reason, and is audited.
- **REQ-G12** — Every grant table is scoped to one club, answers another club's ids as unknown (404), and is included in the club's data export and deletion.
- **REQ-G13** — Non-cash own contribution (volunteer work, in-kind) is recorded per grant with a value and a description, and counted in the statement (scope per Q-G05).

## Non-goals

- Filling a municipal portal (for example Witkac), a ministry or PZPN system, or any government form automatically. The statement gives the numbers to copy.
- Bookkeeping: a chart of accounts, postings, a general ledger, bank reconciliation of outgoing payments, KSeF download or sending.
- Legal interpretation of a grant's rules (eligibility, VAT, deadlines). Vereino applies the dates and amounts staff enter; questions go to the batched lawyer list.
- Writing the grant application (offer), its schedule or its substantive report text.
- Income of a grant task from participants' fees (`payments`) in the statement (Q-G15, later).
- Reminders before the settlement due date (Q-G14, later).
- Approval workflows for costs (who checked and who approved a document).
- A shop (N07 keeps it out).

## Proposed Solution

One new module `grant_settlement` owns grants, budget lines, costs, assignments and non-cash contributions. Everything that must stay consistent with the double-claim rule (a cost and all its assignments) lives in this module, so one transaction can enforce it.

1. **Grant register (phase 1).** A CrudForm page per grant with its budget lines below it. A grant names the sections and groups it funds (ids of `club_core` sections and `groups` groups, chosen in pickers).
2. **Cost register (phase 1).** A CrudForm page per cost with a photo or scan in the private `attachments` partition. A duplicate key stops the same document from being entered twice.
3. **Assignments (phase 1).** On the cost page, a list of parts: grant, budget line, funding (grant or own contribution), amount. Saving replaces the whole list in one command that locks the cost row, checks the rules and writes the parts. The page shows "free to assign" for the cost, and for each grant and line the amount still free.
4. **Statement (phase 2).** A read-only page per grant with three tabs (budget, documents, participants). CSV export from the same route with `format=csv`. A print page in the layout of the outline print page (`training`), which the browser saves as PDF. A status action "Mark as submitted" locks the grant.
5. **Participants and attendance (phase 3).** `activities` registers a read service in DI that returns, for given groups and a date range, the sessions held and the attendances per person. `grant_settlement` resolves it as an optional dependency (no ORM relation across modules).
6. **XLSX (phase 4, optional).** Only if the owner approves a spreadsheet dependency (Q-G13).

How this closes the problem: the double claim is blocked at the one place where a cost's parts are written; the statement is built from the same rows, so the report and the register cannot disagree; attendance comes from Vereino instead of being retyped.

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| **DD-G01** A new module `grant_settlement` (Ask First, Q-G12) | Grants, costs and assignments form one invariant (the double-claim rule) that needs one transaction; no existing module owns club costs; the id avoids the word "grant" alone, which already means a role grant (`club_admin`, `treasurer`) in Vereino code and docs | Tables inside `payments` | `payments` is money coming in, with its own Stripe, cash and bank flows; mixing costs into it widens a busy module and its ACL. Its treasurer features stay as they are |
| **DD-G02** The cost unit is a **document** (invoice, bill, contract or payroll list, receipt, other) with an issue date and an optional payment date (Q-G02) | Funders list documents in the settlement (number, date, issuer, amount, part from the grant); one document can be paid in parts | A payment (bank debit) as the unit | A debit carries no document number, and one transfer can pay several invoices; Vereino does not store debits (`payments_bank_transactions` keeps credits only) |
| **DD-G03** The **eligible amount** of a cost is its gross amount, or its net amount when the grant counts VAT as not eligible; the switch is per grant (`vat_eligible`, default true) (Q-G03) | A club that cannot deduct VAT claims gross; a VAT payer usually claims net. The rule belongs to the agreement, so the grant holds it | A club setting | Two grants of one club can treat VAT differently (lawyer list to confirm) |
| **DD-G04** **Double-claim rule:** for every cost, the sum of all its parts (grant money and own contribution, across all grants) is at most its gross amount, and its parts on grants that count net are at most its net amount; for every grant, its grant-money parts are at most its awarded amount. Both are checked in the assignment command inside one transaction that locks the cost row and the grant rows (`SELECT … FOR UPDATE`) | The same złoty must not fund two grants, and the same złoty must not count as own contribution in one grant and grant money in another. Locking makes two parallel saves safe | A database constraint | PostgreSQL has no check across rows; a trigger would hide business logic from the command and its tests |
| **DD-G05** Budget line overruns **warn**, they do not block; the grant may hold a tolerance in percent (`line_tolerance_percent`, nullable) | Agreements usually allow shifting money between lines within a limit, and the club decides how to use it | Block at the line amount | Would stop legitimate shifts and push clubs back to spreadsheets |
| **DD-G06** A cost whose issue date lies outside the grant's eligibility period cannot be assigned to it (`grant_settlement_cost_outside_period`); a payment date after the period end plus the grant's `payment_grace_days` warns (Q-G09) | Costs outside the period are the most common reason a funder rejects an item | Warn only | A warning in the treasurer's phone flow is easy to miss, and the error costs real money |
| **DD-G07** **Duplicate guard:** a cost with the same issuer key (hash of the normalised tax id, or of the normalised name when there is no tax id), document number and issue date already exists → 409 `grant_settlement_cost_duplicate` with the existing cost's id | Entering one invoice twice is the simplest way to claim it twice | Unique constraint only | Kept as well: a unique index on (`tenant_id`, `organization_id`, `issuer_key`, `document_number_normalized`, `issue_date`) backs the command check |
| **DD-G08** Assignments are saved as a **whole list per cost** with the cost's `updatedAt` (optimistic lock) | One request, one transaction, one audit entry; the UI edits a cost's split as a whole | One route per part | Many small writes make the sum check and undo harder |
| **DD-G09** A grant has the statuses `active`, `submitted`, `closed`, `cancelled`. `submitted` and `closed` lock its budget lines and every assignment to it; reopening (`submitted` → `active`) needs `grant_settlement.manage` and a reason | After a report is sent, a silent change to it is the second way to lose a grant | No lock | A treasurer may edit an old cost without seeing that it was settled |
| **DD-G10** Export as CSV and a print page; XLSX only with an approved dependency (Q-G13) | CSV opens in every spreadsheet; the print page follows `training`'s outline print page and needs no PDF library | A server-side PDF library | A new dependency for a layout the browser already prints |
| **DD-G11** The statement's attendance comes from an `activities` read service in DI (`activitiesAttendanceSummary`), resolved as optional; no entity of `activities` is imported | AGENTS.md forbids cross-module ORM relations; one read service keeps the attendance rules (what counts as held, present) in `activities` | A SQL view across modules | Couples two modules' tables and bypasses the scope and encryption helpers |
| **DD-G12** The participants tab shows **counts by default** (participants, sessions, attendances per group; age bands if birth dates exist); a named list (first name, last name, birth year, attendances) only when the grant has `participant_list_required = true` (Q-G06) | Data minimisation: most reports ask for the number of participants; some agreements ask for a list | Always a named list | More personal data leaves Vereino than the report needs (lawyer list) |
| **DD-G13** Grant settlement is **core**, not Enterprise (Q-G01, recommended) | Settling a public grant is a club's legal duty; DD-E09 rule (2) of the Enterprise spec keeps legal duties in the core; the clubs of A11 are small | Enterprise, as the Enterprise spec's boundary table lists it | If the owner chooses Enterprise, the module moves to `packages/enterprise` and this spec gains the licence-check steps of that spec |
| **DD-G14** Pages are in the panel (`/backend/grant-settlement/**`) and work at 375 px; the treasurer's phone flow is the cost page with a camera input (D-029) | The treasurer already works in the panel's Finance group on the phone (D-037); the statement and the register are desk work of the club administrator (D-029's exception) | A member-side page under `/club` | Would be a second UI for the same records and a new route family for the treasurer |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| **Grant** (dotacja) | Money a funder gives the club for a task under an agreement, to be settled with a report. Not a role grant (`club_admin`), which keeps its meaning in code | `grant_settlement_grants` | — |
| **Source** | Kind of funder: `municipal`, `ministry`, `pzpn`, `foundation`, `sponsor`, `other` | `grants.source_kind` | 422 on another value |
| **Funder** | The body that pays (a municipality, a ministry, PZPN, a foundation, a company), free text | `grants.funder_name` | required |
| **Programme** | The competition or programme the grant comes from (for example "KLUB 2027", "open competition: sport for children 2027"), free text | `grants.programme_name` | optional |
| **Agreement** | The signed grant agreement: its number and its file | `grants.agreement_number`, `grants.agreement_attachment_id` | optional |
| **Awarded amount** | The money the funder gives, in grosz | `grants.awarded_amount` | > 0 |
| **Own contribution** | Money or value the club itself puts into the task. *Required* own contribution is set by the agreement; *financial* own contribution comes from assigned costs; *non-cash* own contribution (volunteer work, in-kind) from contribution entries (Q-G05) | `grants.own_contribution_required`, assignments with `funding = own`, `grant_settlement_contributions` | statement shows the shortfall; no block |
| **Eligibility period** | The dates within which a cost may be incurred to count for the grant (`period_from`–`period_to`, inclusive, club time zone) | `grants` | outside → 422 `grant_settlement_cost_outside_period` |
| **Settlement due date** | The date the report is due at the funder | `grants.settlement_due_on` | informative |
| **Budget line** (pozycja kosztorysu) | A line of the agreement's cost estimate: position code, name, planned amount from the grant, planned amount from own contribution | `grant_settlement_budget_lines` | line amounts ≥ 0 |
| **Cost** (document) | A document of a club expense: kind, number, issuer, issue date, payment date, gross, net and VAT amounts, description, file | `grant_settlement_costs` | duplicate → 409 |
| **Eligible amount of a cost for a grant** | gross when the grant's `vat_eligible = true`, else net | computed in `lib/allocation.ts` | — |
| **Assignment** (part) | An amount of one cost given to one grant and budget line, as `grant` money or `own` contribution | `grant_settlement_assignments` | see rules |
| **Free amount of a cost** | gross minus the sum of its parts (for a grant that counts net: also at most net minus the parts on such grants) | computed | — |
| **Double-claim rule** | (1) Σ all parts of a cost ≤ its gross amount; (2) Σ its parts on grants that count net (`vat_eligible = false`) ≤ its net amount; (3) Σ grant-money parts of a grant, over all costs, ≤ its awarded amount | assignment command | 422 `grant_settlement_cost_overassigned` / `grant_settlement_award_exceeded`; nothing written |
| **Line overrun** | assigned to a line (per funding) above its planned amount, beyond `line_tolerance_percent` | statement, assignment response | warning only |
| **Statement** | The per-grant summary for the settlement report: budget, documents, participants | computed (no table) | — |
| **Document description** | The text written on the original document, for example "Sfinansowano ze środków Gminy X, umowa nr …, w kwocie … zł; wkład własny … zł; pozycja kosztorysu 2.1" | `lib/document-description.ts`, from i18n templates | — |
| **Lock** | A grant in `submitted` or `closed` accepts no change to its lines or to any part assigned to it | assignment and line commands | 409 `grant_settlement_grant_locked` |

Money is an integer in grosz, PLN only (the grant's `currency` is fixed to `PLN` in phase 1). Rounding happens only in display.

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Club administrator (`vereino_club_admin`) | everything: grants, lines, status (submit, reopen, close, cancel), costs, assignments, contributions, statement, export | own club (tenant + organization of the session) | `grant_settlement.*` |
| Treasurer (`vereino_treasurer`) | grants and lines, costs, assignments, contributions, statement, export; submit; **not** reopen (Q-G07) | own club | `grant_settlement.view`, `grant_settlement.costs.manage`, `grant_settlement.grants.manage` |
| Coordinator (`vereino_coordinator`) | view grants and the statement, including the participants tab; no amounts edited (Q-G07) | own club | `grant_settlement.view` |
| Coach, member, payer, facility operator, maintenance planner | nothing | — | none |

Features (`grant_settlement/acl.ts`):

- `grant_settlement.view` — view grants, costs, statements; export.
- `grant_settlement.grants.manage` — create and edit grants, budget lines and contributions; mark as submitted, closed or cancelled. Depends on `view`.
- `grant_settlement.costs.manage` — create, edit and delete costs; save assignments. Depends on `view`.
- `grant_settlement.manage` — reopen a submitted or closed grant. Depends on `grants.manage`.

Scope: `tenantId` and `organizationId` come only from the authenticated session (`makeCrudRoute` and command context). No route takes scope from the payload. No system-scope operation is added. The participants tab reads `activities` through its read service in the same scope.

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Grants, lines, costs, assignments, contributions | app-owned | `grant_settlement` (new) | — | one invariant (DD-G01) |
| Sections and groups funded by a grant | reuse | `club_core`, `groups` | ids + their existing option sources (pickers) | source of truth stays there |
| Sessions held and attendance | reuse | `activities` | new DI read service `activitiesAttendanceSummary` (optional) | DD-G11 |
| Participant names and birth year | reuse | `people` | read through the `activities` service result (person ids) and `people`'s existing display read | no copy of personal data |
| Document photos and the agreement file | reuse | `attachments` | private partition, feature-gated read | existing pattern of `payments` bank imports |
| Audit and undo | reuse | commands (`action_logs`) | `registerCommand` | S-standards |
| Club data export and deletion | reuse | `foundation` | `registerClubDataContributor` + `lib/club-tables.ts` | REQ-G12 |
| Cross-club isolation | reuse | `ISSUE-628` | inventory `grant_settlement.json` + seed | D-034 |
| Treasurer's role catalogue | extend | `@vereino/core` `roleCatalogue` | features added to roles | Q-G07 |
| Coach pay as costs (PZPN coach-hours grant, D-050) | not in v1 | `activities` coach units report | a cost of kind `payroll` entered by hand; later maybe prefilled | Q-G16 |
| Incoming payments (fees) | not reused in v1 | `payments` | — | Q-G15 |

## Architecture and Data Flow

```text
treasurer (phone) -> /backend/grant-settlement/costs/create -> POST /api/grant_settlement/costs (cmd grant_settlement.costs.create)
                  -> cost page, parts list               -> PUT /api/grant_settlement/costs/{id}/assignments (cmd grant_settlement.costs.assign)
                                                             tx: lock cost + grants -> lib/allocation check -> replace parts
                                                             -> event grant_settlement.cost.assigned
administrator     -> /backend/grant-settlement/grants/{id}/statement -> GET /api/grant_settlement/grants/{id}/statement[?format=csv]
                                                             -> services/statement.ts -> lib/statement.ts (pure)
                                                             -> (phase 3) DI activitiesAttendanceSummary(groups, from, to)
```

- **Module boundaries:** all rows that the double-claim rule touches live in `grant_settlement`. `activities` keeps attendance rules and exposes one read service. No other module writes grant tables.
- **Extension points:** a menu group entry in the Finance group; the `activities` DI service; `registerClubDataContributor`. No installed page is changed.
- **Alternatives considered:** a spreadsheet import of costs (rejected for v1: the phone path is the gap; Q-G17 keeps it open); tables inside `payments` (DD-G01).
- **Compatibility:** additive only. No existing route, event, table or page changes, except the additive `activities` DI service and the role catalogue gaining features.

## User Journeys

### Journey J-G01 — Register a grant from the agreement (club administrator, desk)

1. Finance → Grants → "New grant".
2. The administrator enters source, funder, programme, agreement number, awarded amount, required own contribution, eligibility period, settlement due date, VAT rule, sections and groups; attaches the signed agreement.
3. Adds budget lines from the cost estimate (code, name, grant amount, own amount) or "Copy lines from" an earlier grant.
4. Saves. The grant list shows it as `active` with 0 % assigned. A warning shows if the grant amounts of the lines do not add up to the awarded amount.
5. Failure: a missing required field or a period end before its start → inline errors; a stale edit → 409 with "reload" (conflict state).

### Journey J-G02 — Enter an invoice on the phone and split it (treasurer, 375 px)

1. Finance → Costs → "Add cost" (or the "+" on the Costs list).
2. Takes a photo of the invoice (camera input), enters kind, number, issuer (name and tax id), issue date, gross amount (net and VAT optional), payment date and a short description.
3. Saves. A duplicate shows "This document is already entered" with a link to it.
4. On the cost page, "Assign": picks a grant (only `active` grants whose period contains the issue date are offered), a line, grant or own funding and an amount; adds a second part for another grant. "Free to assign" and each line's free amount update as she types.
5. Saves. Success shows the parts and the document description to write on the original.
6. Failure: the sum exceeds the cost → the save is refused with "Only X zł of this document is free"; a grant was locked in the meantime → 409 naming the grant; another user changed the split → 409 conflict, reload.

### Journey J-G03 — A double claim is blocked

1. The treasurer assigned 3 000 zł of a 3 000 zł invoice to grant A.
2. The administrator, preparing grant B, tries to assign 1 000 zł of the same invoice to B.
3. Refused: `grant_settlement_cost_overassigned` with "0 zł free; assigned to: grant A (3 000 zł)". Nothing is written. The refusal is counted (leading indicator).

### Journey J-G04 — Prepare and submit the settlement (club administrator, desk)

1. Grants → the grant → Statement.
2. Budget tab: per line, planned (grant/own), assigned (grant/own), difference, overrun warnings; totals; own contribution required against reached (financial + non-cash).
3. Documents tab: every assigned part with document number, date, issuer, kind, gross, part from the grant, part from own contribution, line code.
4. Exports CSV; opens the print page and saves PDF.
5. Copies the numbers into the funder's form; marks the grant "submitted" (confirmation dialog). Assignments to it are locked.
6. The funder asks for a correction → the administrator reopens with a reason (audited), fixes, submits again.

### Journey J-G05 — Participants and attendance for the report (coordinator or administrator)

1. Statement → Participants tab.
2. Per group of the grant: sessions held in the period, distinct participants, attendances (present), average attendance; totals; age bands if birth dates exist.
3. When the grant requires a participant list: names, birth year and attendances per person, with an export. The read is audited.
4. Empty state: the grant has no groups → "Choose the groups this grant funds" with a link to edit the grant.

## UI and Interaction Contracts

Closest references: the treasurer's Finance pages of `payments` (lists and CrudForms), the facilities owner report (`facilities/api/reports/owner`, JSON + CSV), and the outline print page (`training/components/club/OutlinePrintPage.tsx`, `@media print`).

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| `/backend/grant-settlement/grants` | list of grants; filter by status, source, year; "New grant" | `GET /api/grant_settlement/grants` | `payments` fee schedules list | `Page`, `PageBody`, `DataTable` | loading, empty, error, permission denied | REQ-G01 |
| `/backend/grant-settlement/grants/create`, `/[id]` | create/edit grant; budget lines editor; status actions; copy lines | `grants` CRUD, `budget-lines` CRUD, `POST …/status`, `POST …/copy-lines` | `payments` fee form | `CrudForm`, `DataTable` (lines), `ConfirmDialog` | loading, error, conflict (409), locked, success | REQ-G01, G02, G11 |
| `/backend/grant-settlement/costs` | list of costs; filter: unassigned, partly, fully, by grant, by date; search by number | `GET /api/grant_settlement/costs` | `payments` bank transactions list | `DataTable` | loading, empty, error | REQ-G03 |
| `/backend/grant-settlement/costs/create`, `/[id]` | create/edit cost with photo; assignment parts editor with free amounts; document description with copy button | costs CRUD, `PUT …/assignments`, `GET /api/grant_settlement/grants/options` | `club_core` contract form with attachment | `CrudForm`, attachment field, parts list | loading, error, duplicate, over-assigned, locked, conflict, success | REQ-G03, G04, G05, G08 |
| `/backend/grant-settlement/grants/[id]/statement` | budget, documents, participants tabs; CSV export; print | `GET …/statement`, `GET …/participants` | facilities owner report | `Page`, `Tabs` (by role in tests), `DataTable` | loading, empty, error, permission denied | REQ-G06, G07, G09 |
| `/backend/grant-settlement/grants/[id]/statement/print` | printable statement | `GET …/statement` | `training` outline print page | print layout, `@media print` | loading, error | REQ-G07 |
| `/backend/grant-settlement/grants/[id]` → Contributions section | non-cash own contribution entries | contributions CRUD | budget lines editor | `DataTable` + `CrudForm` dialog | empty, error, locked | REQ-G13 |

Reference fields: sections (`club_core` section picker), groups (`groups` group picker), grants and lines (`GET /api/grant_settlement/grants/options`, active grants with their lines and free amounts). No raw id is shown or typed.

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Club administrator | Finance → … existing items, then **Grants**, **Costs** | none in v1 | `/backend` → Finance → Grants → grant → Statement (3 clicks) |
| Treasurer | Finance → … existing items, then **Grants**, **Costs** | none in v1 | `/backend` → Finance → Costs → Add cost (3 taps) |
| Coordinator | Finance → **Grants** (view only) | none | `/backend` → Grants → grant → Statement → Participants |

Menu labels and order are new items only; older menu items keep their order (lesson `changed-ui-contract-search-older-tests-for-testid`).

| Surface / widget | Empty state guidance and action | Responsive behavior | Keyboard / focus behavior |
|---|---|---|---|
| Grants list | "No grants yet. Add the first one from its agreement." + New grant | cards at 375 px (name, period, % assigned, status) | Enter opens a row |
| Costs list | "No costs yet. Photograph a document to add it." + Add cost | cards at 375 px; "+" button fixed at the bottom | `/` focuses search |
| Parts editor | "Not assigned yet. Assign it to a grant." | one part per card at 375 px; amounts with numeric keypad | add part focuses the grant picker; errors announced (`aria-live`) |
| Statement | "Nothing assigned to this grant yet." | tables scroll horizontally at 375 px; print page is A4 portrait | tabs by arrow keys |

### `/backend/grant-settlement/costs/[id]` — Cost and its split (phone first)

```text
┌──────────────────────────────────────────┐
│ FV 12/2027 · Sklep Sportowy Sp. z o.o.    │
│ 3 000,00 zł gross · 2027-03-04            │
│ [photo thumbnail]            [Edit]       │
├──────────────────────────────────────────┤
│ Free to assign: 1 000,00 zł               │
│ ┌ Grant: Gmina X – Sport dzieci 2027 ───┐ │
│ │ Line 2.1 Sprzęt sportowy  grant 1500 │ │
│ │ line free: 500,00 zł          [✕]    │ │
│ └──────────────────────────────────────┘ │
│ ┌ Grant: Fundacja Y 2027 ──────────────┐ │
│ │ Line 1 Wyposażenie        own 500    │ │
│ └──────────────────────────────────────┘ │
│ [+ Add part]                    [Save]    │
├──────────────────────────────────────────┤
│ Text for the document [Copy]              │
│ "Sfinansowano ze środków Gminy X …"       │
└──────────────────────────────────────────┘
```

- **Behavior:** saving sends the whole list with `updatedAt`; a 409 shows the conflict state with "Reload"; a 422 keeps the form and names the rule; a part on a locked grant shows a lock icon and cannot be edited.
- **Responsive and accessibility:** single column at 375 px; amounts use `inputmode="decimal"`; every part has a labelled group; errors in a live region.
- **Localization:** namespace `grant_settlement.*` in `i18n/en.json` and `i18n/pl.json`; amounts and dates by locale; the document description from per-locale templates (Polish by default, as originals are Polish).
- **Design-system and theming:** shared `@open-mercato/ui` primitives; status by `StatusBadge` status variants (never `brand`); light and dark checked.

### `/backend/grant-settlement/grants/[id]/statement` — Statement

```text
┌────────────────────────────────────────────────────────────┐
│ Gmina X – Sport dzieci 2027 · 2027-01-01–2027-12-15  [CSV] [Print] [Mark as submitted] │
│ Awarded 20 000 · assigned 18 500 (92 %) · own required 2 000 · reached 2 300 │
├─[Budget]─[Documents]─[Participants]────────────────────────┤
│ Code │ Line            │ Plan grant │ Assigned │ Diff │ Plan own │ Assigned own │ ⚠ │
│ 1.1  │ Coach pay       │ 12 000     │ 12 000   │ 0    │ 1 000    │ 1 300        │   │
│ 2.1  │ Sports equipment│  6 000     │  6 500   │ +500 │ 1 000    │ 1 000        │ ⚠ │
└────────────────────────────────────────────────────────────┘
```

## Data Models

All tables have `id` (uuid), `tenant_id`, `organization_id`, `created_at`, `updated_at` (optimistic-lock version), `deleted_at` where soft delete is stated, and join `grant_settlement/lib/club-tables.ts` (registered with `registerClubDataContributor`).

### `Grant` / `grant_settlement_grants`

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `name` | text, required | (tenant, org, name) | no | 1–200 chars |
| `source_kind` | text, required | index (tenant, org, source_kind) | no | enum of Domain Vocabulary |
| `funder_name` | text, required | — | no | 1–200 chars |
| `programme_name` | text, nullable | — | no | ≤ 200 |
| `agreement_number` | text, nullable | — | no | ≤ 100 |
| `agreement_attachment_id` | uuid, nullable | — | file private | `attachments` id |
| `currency` | text, required, `PLN` | — | no | fixed in v1 |
| `awarded_amount` | int (grosz), required | — | no | > 0 |
| `own_contribution_required` | int (grosz), required, default 0 | — | no | ≥ 0 |
| `period_from`, `period_to` | date, required | index (tenant, org, period_from) | no | from ≤ to |
| `payment_grace_days` | int, required, default 0 | — | no | 0–90 |
| `settlement_due_on` | date, nullable | — | no | ≥ period_to |
| `vat_eligible` | boolean, required, default true | — | no | DD-G03 |
| `line_tolerance_percent` | int, nullable | — | no | 0–100 |
| `participant_list_required` | boolean, required, default false | — | no | DD-G12 |
| `section_ids`, `group_ids` | uuid[] (json), required, default [] | — | no | ids in the same scope, checked on write |
| `status` | text, required, default `active` | index (tenant, org, status) | no | DD-G09 transitions only through the status command |
| `status_reason` | text, nullable | — | no | required on reopen and cancel |
| `notes` | text, nullable | — | no | ≤ 2 000 |
| `deleted_at` | timestamp, nullable | — | no | soft delete only when no parts exist |

### `BudgetLine` / `grant_settlement_budget_lines`

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `grant_id` | uuid, required | index (tenant, org, grant_id) | no | same scope |
| `code` | text, required | unique (tenant, org, grant_id, code) where not deleted | no | ≤ 20, for example "2.1" |
| `name` | text, required | — | no | ≤ 200 |
| `planned_grant_amount`, `planned_own_amount` | int (grosz), required, default 0 | — | no | ≥ 0 |
| `sort_order` | int, required | — | no | — |
| `deleted_at` | timestamp, nullable | — | no | only when no parts point at it |

### `Cost` / `grant_settlement_costs`

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `kind` | text, required | — | no | `invoice`, `bill`, `contract`, `payroll`, `receipt`, `other` |
| `document_number` | text, required | — | no | ≤ 100 |
| `document_number_normalized` | text, required | unique (tenant, org, issuer_key, document_number_normalized, issue_date) where not deleted | no | upper case, no spaces |
| `issuer_name` | text, required | — | **encrypted** (may be a natural person, for example a coach's contract) | ≤ 200 |
| `issuer_tax_id` | text, nullable | — | **encrypted** | NIP format when present |
| `issuer_key` | text, required | see unique | hash (HMAC with the club's key) | from tax id, else from normalised name |
| `issue_date` | date, required | index (tenant, org, issue_date) | no | — |
| `payment_date` | date, nullable | — | no | ≥ issue_date − 365 days |
| `gross_amount` | int (grosz), required | — | no | > 0 |
| `net_amount`, `vat_amount` | int (grosz), nullable | — | no | net + vat = gross when both set; `net_amount` required before a part goes to a grant that counts net (422 `grant_settlement_cost_net_missing`) |
| `description` | text, nullable | — | **encrypted** | ≤ 1 000 |
| `attachment_ids` | uuid[] (json), required, default [] | — | files private | up to 5 files |
| `assigned_amount` | int (grosz), required, default 0 | index for the "free" filters | no | denormalised Σ parts, written only by the assign command |
| `deleted_at` | timestamp, nullable | — | no | only when no parts exist |

Editing `gross_amount` or `net_amount` below the assigned amount → 422 `grant_settlement_cost_below_assigned`. Editing a cost with a part on a locked grant: amounts and dates → 409 `grant_settlement_grant_locked`; description and files stay editable.

### `Assignment` / `grant_settlement_assignments`

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `cost_id` | uuid, required | index (tenant, org, cost_id) | no | same scope |
| `grant_id` | uuid, required | index (tenant, org, grant_id) | no | same scope, status `active` on write |
| `budget_line_id` | uuid, required | index | no | line of that grant |
| `funding` | text, required | — | no | `grant` or `own` |
| `amount` | int (grosz), required | — | no | > 0 |
| `note` | text, nullable | — | no | ≤ 200 |

Rows are replaced as a set by the assign command (hard delete + insert inside the transaction; the command snapshot keeps the previous set for undo). Unique (tenant, org, cost_id, grant_id, budget_line_id, funding).

### `Contribution` / `grant_settlement_contributions` (non-cash own contribution, REQ-G13, Q-G05)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `grant_id`, `budget_line_id` | uuid, required / nullable | index (tenant, org, grant_id) | no | same scope |
| `kind` | text, required | — | no | `volunteer_work`, `in_kind` |
| `description` | text, required | — | **encrypted** (may name volunteers) | ≤ 500 |
| `hours`, `hourly_value` | numeric, nullable | — | no | volunteer work: value = hours × hourly value |
| `value` | int (grosz), required | — | no | > 0 |
| `attachment_ids` | uuid[] (json), default [] | — | files private | evidence (for example a volunteer agreement) |

Retention: rows stay until the club deletes them or leaves; Q-G10 asks how long they must be kept. Migrations: one additive migration in phase 1 (four tables), one in phase 2 (contributions) — both Ask First (Q-G12).

## API, Command, and Error Contracts

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| `GET` | `/api/grant_settlement/grants` | `grant_settlement.view` | page, pageSize, status, sourceKind, year, search | `{ items, total, page, pageSize, totalPages }` with assigned totals | 400/401/403 | REQ-G01 |
| `POST`/`PUT`/`DELETE` | `/api/grant_settlement/grants` (`makeCrudRoute`, cmds `grant_settlement.grants.create|update|delete`) | `grants.manage` | grant fields; `updatedAt` on PUT/DELETE | 201/200 + `grant_settlement.grant.created|updated|deleted` | 400, 403, 404, 409 stale, 409 `grant_settlement_grant_locked`, 409 `grant_settlement_grant_has_parts` (delete) | REQ-G01 |
| `GET` | `/api/grant_settlement/grants/options` | `costs.manage` | `issueDate`, `costId` | active grants whose period contains the date, with lines and free amounts | 400/403 | REQ-G04, G05 |
| `POST` | `/api/grant_settlement/grants/{id}/status` (cmd `grant_settlement.grants.set_status`) | submit/close/cancel: `grants.manage`; reopen: `grant_settlement.manage` | `{ status, reason?, updatedAt }` | 200 + `grant_settlement.grant.status_changed` | 404, 409 stale, 422 `grant_settlement_invalid_transition`, 422 reason missing | REQ-G11 |
| `GET`/`POST`/`PUT`/`DELETE` | `/api/grant_settlement/budget-lines` (`makeCrudRoute`) | view / `grants.manage` | `grantId` filter; line fields | list / 201 / 200 | 409 locked, 409 line has parts (delete), 409 duplicate code | REQ-G02 |
| `POST` | `/api/grant_settlement/grants/{id}/copy-lines` (cmd `grant_settlement.budget_lines.copy`) | `grants.manage` | `{ fromGrantId }` | 200 + lines | 404, 409 locked, 409 target has lines | REQ-G02 |
| `GET`/`POST`/`PUT`/`DELETE` | `/api/grant_settlement/costs` (`makeCrudRoute`, cmds `grant_settlement.costs.create|update|delete`) | view / `costs.manage` | cost fields, `filter` = unassigned/partly/fully, `grantId` | list / 201 / 200 + `grant_settlement.cost.created|updated|deleted` | 409 `grant_settlement_cost_duplicate` (with `existingId`), 422 `grant_settlement_cost_below_assigned`, 409 locked, 409 stale | REQ-G03 |
| `GET` | `/api/grant_settlement/costs/{id}/assignments` | view | — | `{ items, freeAmount, description }` | 404 | REQ-G04, G08 |
| `PUT` | `/api/grant_settlement/costs/{id}/assignments` (cmd `grant_settlement.costs.assign`) | `costs.manage` | `{ updatedAt, parts: [{ grantId, budgetLineId, funding, amount, note? }] }` | 200 + `{ items, freeAmount, warnings[] }` + `grant_settlement.cost.assigned` | 409 stale, 422 `grant_settlement_cost_overassigned`, 422 `grant_settlement_award_exceeded`, 422 `grant_settlement_cost_outside_period`, 422 `grant_settlement_cost_net_missing`, 409 `grant_settlement_grant_locked`, 404 unknown grant or line | REQ-G04 |
| `GET` | `/api/grant_settlement/grants/{id}/statement` | view | `format=json|csv` | JSON statement or CSV file | 404 | REQ-G06, G07 |
| `GET` | `/api/grant_settlement/grants/{id}/participants` | view | `format=json|csv`, `named=true` (only if `participant_list_required`) | aggregates, or the named list (audited read) | 404, 409 `grant_settlement_participant_list_off` | REQ-G09 |
| `GET` | `/api/grant_settlement/grants/{id}/statement.xlsx` | view | — | XLSX file | 404 | REQ-G10 (phase 4) |
| `GET`/`POST`/`PUT`/`DELETE` | `/api/grant_settlement/contributions` (`makeCrudRoute`) | view / `grants.manage` | `grantId`; entry fields | list / 201 / 200 | 409 locked, 409 stale | REQ-G13 |

Every route has per-method `metadata` and `openApi`. Error codes are declared in `grant_settlement/lib/error-codes.ts` and thrown from `api/errors.ts` (S6.7). Every route joins the isolation inventory; a club B id answers 404. CSV cells that start with `=`, `+`, `-` or `@` are prefixed with `'` (formula injection), as the existing CSV helpers do.

Assign command, step by step (DD-G04):

1. Load the cost by id in scope with `FOR UPDATE`; 404 if missing; 409 if `updatedAt` differs.
2. Load every grant named by the new parts or by the old parts, in scope, ordered by id, with `FOR UPDATE` (fixed order avoids deadlocks).
3. Refuse if any grant whose parts change is locked.
4. Pure check in `lib/allocation.ts`: periods, line belongs to grant, net amount present for grants that count net, and the double-claim rule (1)–(3), where (3) sums the grant-money parts of all costs with the new set replacing this cost's old one; collect line overrun warnings.
5. Replace the parts, set `cost.assigned_amount`, bump `updated_at`, emit the event after commit.

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| `grant_settlement.grant.created|updated|deleted|status_changed` | `grant_settlement` | none in v1 | — | command audit with undo (status: undo restores the previous status) |
| `grant_settlement.cost.created|updated|deleted` | `grant_settlement` | none in v1 | — | command audit with undo |
| `grant_settlement.cost.assigned` | `grant_settlement` | none in v1 | — | payload: cost id, grant ids, totals (no names, no amounts per person) |
| `club_core.clubDelete…` / export | `foundation` | `grant_settlement` club tables | export and deletion of all grant rows and files | existing contributor contract |

No jobs, notifications or schedules in v1 (so no change to `SWEEP_SCHEDULES` or `CLUB_JOBS`). Deadline reminders are Q-G14. `activities` gains the read service `activitiesAttendanceSummary({ groupIds, from, to, named })` in its `di.ts` (phase 3); it is a plain function with no command file import.

## Security, Privacy, and Compliance

- **Authorization:** feature gates only (`grant_settlement.*`), never role names. The treasurer reads no person records; the participants tab with names needs `grant_settlement.view` and the grant's switch, and logs the read (Q-G06).
- **Tenant isolation:** every read and write is scoped by the session's tenant and organization; ids from the payload (sections, groups, grants, lines, files) are checked in the same scope; club B ids → 404. `ISSUE-628` probes every new route.
- **Sensitive data:** issuer name, issuer tax id, cost description and contribution description are encrypted at rest (encryption map); the issuer key is a keyed hash so the duplicate guard works without decrypting. Files in the private `attachments` partition, readable only with `grant_settlement.view` (lesson `attachment-owner-assignment-and-release`: no extra assignment on upload). The named participant list leaves Vereino only through an export the user starts.
- **Children's data:** counts by default (DD-G12). A named list contains first name, last name, birth year and attendances only; no PESEL, no address, no health data. GDPR basis and the information to guardians go to the lawyer list (Q-G06).
- **Audit:** every write is a command (`action_logs`), with undo where the platform supports it. Locked grants refuse changes; reopening needs a reason.
- **Abuse and failure modes:** parallel saves of the same cost or the same grant are serialised by row locks (TEST-G03); CSV formula injection escaped; upload limits and types as in `club_core` files (images, PDF; 10 MB); no public route.
- **Retention:** grant documents usually must be kept for years after the settlement (agreement and accounting rules); a leaving club's `delete-club` deletes them after its export. Q-G10 asks the lawyer list whether a club must be warned or the deletion delayed.

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-G01 | integration (API + UI) | example club, administrator, two groups | create a grant with lines via the form; copy lines into a second grant | grant listed `active`; lines persisted; sum warning when lines ≠ awarded; both locales | REQ-G01, REQ-G02 |
| TEST-G02 | integration (API) | grant A and B active, a 3 000 zł cost | assign 1 500 grant to A line 1, 500 own to B line 2 | parts stored; `freeAmount` 1 000; `assigned_amount` 2 000; event emitted; line free amounts in `grants/options` | REQ-G04 |
| TEST-G03 | integration (API) | cost of 3 000 zł fully assigned to A; a second cost | assign 1 000 of cost 1 to B; two parallel PUTs on cost 2 that each fit alone but not together; a grant-money total above A's award | 422 `grant_settlement_cost_overassigned` with nothing written; exactly one parallel PUT wins, the other gets 409 stale or 422; 422 `grant_settlement_award_exceeded` | REQ-G04 |
| TEST-G04 | integration (API) | a cost | create the same issuer + number + date again (other spacing, lower case) | 409 `grant_settlement_cost_duplicate` with `existingId` | REQ-G03 |
| TEST-G05 | integration (API) | cost dated outside grant A's period; a cost paid after period + grace | assign | 422 `grant_settlement_cost_outside_period`; payment-date case saves with a warning | REQ-G04 |
| TEST-G06 | integration (API + UI) | grant A with parts | submit; try to change a part, a line, the cost amount; reopen as treasurer, then as administrator with reason | 409 locked on each write; treasurer reopen 403; administrator reopen 200 and audit entry with reason | REQ-G11 |
| TEST-G07 | security | coordinator, coach, payer users | read and write every route | coordinator reads 200, writes 403; coach and payer 403 on all; no amounts in 403 bodies | REQ-G01–G04 |
| TEST-G08 | security (isolation) | clubs A and B seeded (`seed-grant_settlement.ts`) | `ISSUE-628` probes with club B ids | 404 like an unknown id on every route; no 403 | REQ-G12 |
| TEST-G09 | UI (phone) | treasurer, grant active | at 375 px: add cost with photo (file input), assign two parts, copy the description | flow completes without horizontal scroll; free amounts update; duplicate and over-assigned states shown; no console errors; pl and en | REQ-G05, REQ-G08 |
| TEST-G10 | integration (API + UI) | grant with lines, parts, a contribution | open statement; export CSV; open print page | totals per line and grant match the parts; CSV rows equal the documents tab; print page renders in pl/en, light/dark | REQ-G06, REQ-G07, REQ-G13 |
| TEST-G11 | integration (API) | grant for group G, period March; sessions in February, March, April; attendances; a group not in the grant | read participants | only March sessions of G counted; distinct participants and attendances correct; cancelled sessions excluded | REQ-G09 |
| TEST-G12 | integration (API) | grant with `participant_list_required` false, then true | `named=true` | 409 when off; list with names and birth year when on; audit entry for the read | REQ-G09 |
| TEST-G13 | integration (CLI) | club with grant rows and files | `club_core export-club`, `delete-club` | export contains the grant tables; deletion leaves none; no refusal for unlisted tables | REQ-G12 |
| TEST-G14 | integration (API) | grant with parts | download XLSX | sheets for budget and documents with the same totals (phase 4 only) | REQ-G10 |

Unit tests (100 % lines, branches, functions): `lib/allocation.ts` (eligible amount, free amounts, both sums, warnings, period rules), `lib/statement.ts` (aggregation), `lib/csv.ts` (escaping), `lib/document-description.ts`, `lib/issuer-key.ts` (normalisation), `lib/grant-status.ts` (transitions).

## Implementation Phases

### Phase 1 — Grant register, cost register and the double-claim block

- **Depends on:** the owner's yes on Q-G01 (core), Q-G12 (new module and the phase 1 migration) and answers (or accepted defaults) to Q-G02, Q-G03, Q-G07, Q-G09.
- **Outcome:** a club registers grants with budget lines, enters costs on a phone, assigns them, and cannot claim an amount twice.
- **Why this order / value delivered:** the double-claim block is the risk that loses a whole grant; the register is needed by everything after it.
- **Deliverables:**
  - module `grant_settlement` (`index.ts`, `acl.ts`, `di.ts`, `setup.ts` with role features, `i18n/en.json`, `i18n/pl.json`), listed in `src/modules.ts` and `vereino-modules.json`;
  - entities and one migration: grants, budget lines, costs, assignments; encryption map; `lib/club-tables.ts`;
  - `lib/` allocation, issuer key, grant status, error codes (unit tests 100 %);
  - commands and routes: grants, budget lines, copy lines, status, costs, assignments, grant options;
  - pages: grants list and form (with lines), costs list and form (with parts editor and description text);
  - menu items in the Finance group; isolation inventory and seed.
- **Independent slices / estimated commits:** (a) module skeleton, entities, migration, lib + unit tests; (b) grant commands, routes, pages; (c) cost commands, assignment command, routes; (d) cost pages and the phone flow; (e) isolation inventory. About 5–7 commits.
- **Requirements closed:** REQ-G01–REQ-G05, REQ-G08, REQ-G11 (lock and reopen), REQ-G12.
- **Tests:** TEST-G01–TEST-G09, TEST-G13.
- **Validation:** `yarn generate`, `yarn db:generate` (review the SQL), `yarn verify`, `yarn test:integration:vereino --filter TEST-G01` … one id per run.
- **Exit gate:** J-G01, J-G02 and J-G03 pass on the example club in the browser at 375 px and on desktop, pl and en, light and dark; `ISSUE-628` green with the new inventory; `export-club` and `delete-club` cover the tables.

### Phase 2 — Statement, export and non-cash contribution

- **Depends on:** phase 1 exit gate; Q-G05 (non-cash) answered; Q-G12 approval of the contributions migration.
- **Outcome:** the administrator reads the statement, exports CSV, prints it as PDF and submits the grant.
- **Why this order / value delivered:** the report is what the funder sees; it needs phase 1's rows.
- **Deliverables:** `services/statement.ts` + `lib/statement.ts`, `lib/csv.ts`; statement route (JSON + CSV); statement page (budget and documents tabs); print page; contributions entity, migration, CRUD and section on the grant page; "Mark as submitted" on the statement.
- **Independent slices / estimated commits:** (a) lib + statement route; (b) statement and print pages; (c) contributions. About 3–4 commits.
- **Requirements closed:** REQ-G06, REQ-G07, REQ-G13.
- **Tests:** TEST-G10.
- **Validation:** `yarn verify`, `yarn test:integration:vereino --filter TEST-G10`.
- **Exit gate:** J-G04 passes; the statement of a sample grant is checked by the owner against one real past settlement report (Q-G08) before phase 2 is called done.

### Phase 3 — Participants and attendance in the statement

- **Depends on:** phase 2 exit gate; Q-G06 answered (and the lawyer list's answer on the named list, or the named list left off).
- **Outcome:** the statement shows sessions, participants and attendances of the grant's groups in its period; the named list where the grant requires it.
- **Why this order / value delivered:** the attendance part reuses Vereino's data and saves retyping; it carries the most privacy questions, so it comes after the money part works.
- **Deliverables:** `activities` read service `activitiesAttendanceSummary` (DI, unit-tested pure part in `activities/lib/`); participants route (JSON + CSV, audited named read); participants tab; isolation inventory entries.
- **Independent slices / estimated commits:** (a) `activities` service + unit tests; (b) route and tab. About 2–3 commits.
- **Requirements closed:** REQ-G09.
- **Tests:** TEST-G11, TEST-G12.
- **Validation:** `yarn verify`, `yarn test:integration:vereino --filter TEST-G11`, then `--filter TEST-G12`.
- **Exit gate:** J-G05 passes for a coordinator and an administrator; the named list stays off unless the grant switch is on.

### Phase 4 — XLSX export (only if Q-G13 is approved)

- **Depends on:** phase 2 exit gate; the owner's yes on Q-G13 (a dependency, licence checked by `licenses:check`).
- **Outcome:** the statement downloads as an XLSX file with budget, documents and (after phase 3) participants sheets.
- **Why this order / value delivered:** CSV already opens in every spreadsheet; XLSX is a convenience.
- **Deliverables:** the dependency in `@vereino/app`, `lib/xlsx.ts` (or `services/`), the `statement.xlsx` route, an "XLSX" button.
- **Independent slices / estimated commits:** 1–2 commits.
- **Requirements closed:** REQ-G10.
- **Tests:** TEST-G14.
- **Validation:** `yarn verify`, `yarn test:integration:vereino --filter TEST-G14`.
- **Exit gate:** the file opens in LibreOffice and Excel with the same totals as the CSV. If Q-G13 is refused, REQ-G10 is dropped and this phase is not built.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-G01 | J-G01, grants list and form | `grant_settlement_grants`, grants routes | 1 | TEST-G01, TEST-G07 | AC-G01 |
| REQ-G02 | J-G01, lines editor | `grant_settlement_budget_lines`, budget-lines, copy-lines | 1 | TEST-G01 | AC-G01 |
| REQ-G03 | J-G02, costs list and form | `grant_settlement_costs`, costs routes | 1 | TEST-G04, TEST-G07 | AC-G02 |
| REQ-G04 | J-G02, J-G03, parts editor | `grant_settlement_assignments`, `PUT …/assignments`, `grant_settlement.cost.assigned` | 1 | TEST-G02, TEST-G03, TEST-G05 | AC-G03 |
| REQ-G05 | J-G02 at 375 px | cost page, `grants/options` | 1 | TEST-G09 | AC-G04 |
| REQ-G06 | J-G04, statement | statement route | 2 | TEST-G10 | AC-G05 |
| REQ-G07 | J-G04, CSV and print | statement route `format=csv`, print page | 2 | TEST-G10 | AC-G05 |
| REQ-G08 | J-G02, description text | `GET …/assignments` `description` | 1 | TEST-G09 | AC-G04 |
| REQ-G09 | J-G05, participants tab | participants route, `activitiesAttendanceSummary` | 3 | TEST-G11, TEST-G12 | AC-G06 |
| REQ-G10 | J-G04, XLSX button | `statement.xlsx` | 4 | TEST-G14 | AC-G07 |
| REQ-G11 | J-G04 submit and reopen | status command | 1 | TEST-G06 | AC-G08 |
| REQ-G12 | all | club tables, isolation inventory | 1 | TEST-G08, TEST-G13 | AC-G09 |
| REQ-G13 | J-G04, contributions section | `grant_settlement_contributions` | 2 | TEST-G10 | AC-G05 |

## Rollout, Migration, and Rollback

- **Migrations:** phase 1 one additive migration (four new tables), phase 2 one additive migration (contributions). Generated with `yarn db:generate`, reviewed, and applied only after the owner's yes (Q-G12). No existing table changes.
- **Setup:** `setup.ts` adds the features to the administrator, treasurer and coordinator roles of every club (existing clubs through the role catalogue update path used by earlier modules).
- **Feature flag:** none; the menu items appear with the features. A club that does not settle grants sees empty lists.
- **Rollback:** remove the module from `src/modules.ts` (pages, routes and menus disappear; tables stay untouched). The migrations are reversible (drop tables) but dropping deletes club data, so rollback keeps the tables.
- **Observability:** the refusal counts of the double-claim rule in the logs (code only, no amounts or names).

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| The statement does not match what a funder asks for | the club still retypes | phase 2 exit gate checks against one real settlement (Q-G08); CSV lets the club rearrange | formats differ per funder |
| A double claim via two cost records for one document with a different number spelling | the block is bypassed | normalised number + issuer key + date (DD-G07); the costs list sorts by issuer and amount to spot near duplicates | a typo in the number still slips through |
| Two treasurers save splits at the same time | over-assignment | row locks in fixed order; TEST-G03 | none known |
| VAT or period rules differ from the agreement | an item is rejected by the funder | per-grant VAT and grace settings; warnings; lawyer list for the rules | the club must enter the agreement correctly |
| Named participant lists leak children's data | GDPR breach | counts by default, switch per grant, audited read, no PESEL | export files leave Vereino by design |
| A leaving club deletes documents it must keep | legal duty breached | the export before deletion contains everything; Q-G10 | depends on the lawyer's answer |
| The decision was made without the D-018 evidence (A10) | the module solves the wrong problem | phase 1 first (the double-claim block has standalone value); revisit after the first real settlement | accepted by the owner (D-056) |
| Core vs Enterprise flips later | moving a module between packages | Q-G01 answered before phase 1 | — |

## Acceptance Criteria

- [ ] **AC-G01** — An administrator registers a grant with source, programme, amounts, period, groups and budget lines (or copies lines) on desktop and on a phone; it shows in the list with its assigned share.
- [ ] **AC-G02** — A treasurer enters a cost with a photo; entering the same document again is refused with a link to the first.
- [ ] **AC-G03** — No sequence of saves, sequential or parallel, makes the parts of a cost exceed its eligible amount or the grant-money parts of a grant exceed its award; every refusal writes nothing.
- [ ] **AC-G04** — On a 375 px phone the treasurer photographs, enters, splits a cost across two grants and copies the document description, without horizontal scrolling, in pl and en.
- [ ] **AC-G05** — The statement shows per line planned, assigned and difference (grant and own), the documents list and non-cash contribution; the CSV and the print page show the same numbers.
- [ ] **AC-G06** — The participants tab counts only sessions of the grant's groups within its period; named data appears only when the grant requires a list, and each named read is audited.
- [ ] **AC-G07** — (phase 4, if approved) the XLSX file holds the same numbers as the CSV.
- [ ] **AC-G08** — A submitted grant refuses every change to its lines and parts; only the administrator reopens it, with a reason in the audit log.
- [ ] **AC-G09** — Club B ids answer 404 on every route; `export-club` and `delete-club` include every grant table.
- [ ] Every listed backend surface matches its recorded Open Mercato reference and uses the canonical shell/components, shared API helpers, semantic tokens, and complete loading, empty, error, conflict, keyboard, accessibility, responsive, light-mode, and dark-mode states.
- [ ] Every affected API and UI path has self-contained integration coverage and the configured validation gate passes.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md` (club tables, isolation inventory, encrypted `action_logs`, 403 toast rule, no cross-module ORM), `SPEC-000-template.md`, D-016, D-018, D-029, D-034, D-037, D-050, D-056, Enterprise spec DD-E09 |
| Data models, APIs, events, UI, and tests are internally consistent | pass | Requirement Traceability |
| Every workflow completes end to end without a catch-all integration phase | pass | phases 1–3 each end in a journey; phase 4 optional |
| Platform-native reuse and extension points were chosen before custom code | pass | Reuse and Ownership Map |
| UI contracts identify references, canonical components, and theme/state coverage | pass | UI and Interaction Contracts |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | Implementation Phases |
| Blocking open questions resolved and Ask First items approved | fail | Q-G01, Q-G02, Q-G03, Q-G05, Q-G06, Q-G07, Q-G09, Q-G12 open |

Verdict: `Blocked — Q-G01, Q-G02, Q-G03, Q-G05, Q-G06, Q-G07, Q-G09 and the Ask First items Q-G12 (new module, migrations) and Q-G13 (dependency, phase 4 only) wait for the owner`.

## Open Questions

Each question has a recommended default. The owner may accept the defaults on the PR in one answer. ⚠ marks items that go to the batched lawyer list as well.

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-G01 | Is grant settlement part of the free core or of Enterprise? The Enterprise spec's boundary table lists it as Enterprise; its own rule DD-E09 (2) keeps a club's legal duties in the core. | Władek Kuć | phases 1, 2, 3, 4 | pending. **Recommended:** core (DD-G13); the Enterprise spec's boundary row is corrected in the phase 1 PR |
| Q-G02 | What is one cost: a document (invoice, bill, contract, payroll list) or a payment from the bank? | Władek Kuć | phase 1 | pending. **Recommended:** a document with an optional payment date (DD-G02) |
| Q-G03 | VAT: may a grant pay the gross amount (VAT included), or only the net amount? ⚠ | Władek Kuć; lawyer list | phase 1 | pending. **Recommended:** a switch per grant, default gross (most small clubs do not deduct VAT) (DD-G03) |
| Q-G04 | Should Vereino ship ready budget line templates per source (municipal, "KLUB", PZPN), or does the club type in the lines from each agreement's cost estimate? | Władek Kuć | no | pending. **Recommended:** no templates in v1; typed lines plus "copy lines from an earlier grant". Templates once a few real cost estimates are seen |
| Q-G05 | Own contribution: only money from assigned costs, or also volunteer work and in-kind contribution with a value? | Władek Kuć | phase 2 | pending. **Recommended:** both: money from costs, plus simple non-cash entries (REQ-G13) |
| Q-G06 | Participants: does a report need only numbers (participants, sessions, attendances), or a list with names? What is the GDPR basis for sharing the list with the funder, and must guardians be told? ⚠ | Władek Kuć; lawyer list | phase 3 | pending. **Recommended:** numbers by default; a named list (first name, last name, birth year, attendances) only on a per-grant switch, audited (DD-G12); the information text to the lawyer list |
| Q-G07 | Who may do what: may the treasurer register grants and submit them; may the coordinator assign costs, or only view? Who may reopen a submitted grant? | Władek Kuć | phase 1 | pending. **Recommended:** administrator everything; treasurer registers grants, enters and assigns costs and submits; only the administrator reopens; the coordinator only views (Users, Permissions, and Scope) |
| Q-G08 | Can the owner or a club provide one real past grant settlement (agreement, cost estimate, report) to check the statement layout against? | Władek Kuć | no | pending. **Recommended:** yes, before the phase 2 exit gate (the D18 collection plan item, now as a check) |
| Q-G09 | Costs outside the grant's period: block, or only warn? | Władek Kuć | phase 1 | pending. **Recommended:** block when the issue date is outside the period; warn when the payment date is after the period end plus the grant's grace days (DD-G06) |
| Q-G10 | How long must grant documents and the statement be kept, and what happens when a club leaves Vereino (deletion after export, or a delay)? ⚠ | lawyer list | no | pending. **Recommended:** keep the current rule (the club exports, then deletion deletes everything); add a warning line in `delete-club` output once the lawyer answers |
| Q-G11 | Should the funder's portal (for example Witkac) be filled automatically? | Władek Kuć | no | **Decided by D-056:** no, not in the first version |
| Q-G12 | **Ask First:** approve the new module `grant_settlement` and its two additive migrations (phase 1: grants, budget lines, costs, assignments; phase 2: contributions), plus the additive `activities` DI read service (phase 3). All contracts are new and additive; nothing existing breaks. | Władek Kuć | phases 1, 2, 3 | pending (owner's yes on the spec PR) |
| Q-G13 | **Ask First:** approve one new dependency for XLSX export (for example `exceljs`, MIT; the exact package and version checked by `licenses:check` in the phase 4 PR), or drop XLSX and keep CSV + print? | Władek Kuć | phase 4 | pending. **Recommended:** drop XLSX for now; CSV opens in every spreadsheet. Phase 4 is built only on a yes |
| Q-G14 | Reminders before the settlement due date (e-mail or push to the administrator and treasurer)? | Władek Kuć | no | pending. **Recommended:** not in v1; the grants list sorts by due date. Adding it later is a club job (updates `SWEEP_SCHEDULES`) |
| Q-G15 | Should the statement show the task's income from participants' fees (`payments` charges of the grant's groups), which some funders ask for? ⚠ | Władek Kuć | no | pending. **Recommended:** not in v1; revisit after Q-G08's real settlement |
| Q-G16 | PZPN coach-hours grant (D-050): should coach pay costs be prefilled from the coach units report (`activities`)? | Władek Kuć | no | pending. **Recommended:** not in v1; the treasurer enters the coach's contract or payroll list as a cost of kind `payroll` |
| Q-G17 | Import costs from a spreadsheet or a KSeF export file? | Władek Kuć | no | pending. **Recommended:** not in v1 (D-056 keeps KSeF out); revisit when a club has more than about 100 documents a year |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-08-vereino-grant-settlement/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row), so parallel PRs never conflict here; `cat .ai/specs/changelog/2026-12-08-vereino-grant-settlement/*.md` lists them in date order. Never add rows to this section; the first entry is `2026-12-08-initial-draft.md` holding `| 2026-12-08 | Initial draft |`.
