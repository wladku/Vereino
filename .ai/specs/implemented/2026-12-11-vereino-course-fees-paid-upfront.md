# Vereino — course fees paid upfront (a course of N sessions) next to monthly membership fees

**Date**: 2026-12-11
**Status**: Implemented — every phase landed (#1489, #1490, #1491, #1492) and the public "or in {k} instalments" wording of REQ-CF05 with #1640 (2026-12-16). Spec story #1456 (owner's decision session of 2026-12-11). The owner accepted the defaults of Q-CF01…Q-CF10 and Q-CF12 and approved the Ask First item Q-CF11 on #1456 (2026-12-12). Phase stories: #1489, #1490, #1491, #1492.

> Use `om-spec-writing` for every new application, multi-module feature, or other non-trivial business slice. Keep every section below; write `N/A — {reason}` when a section does not apply. Change the status to `Ready for implementation` only after every blocking open question is resolved and the traceability table covers every requirement.

## TLDR

Many extracurricular providers, such as swimming schools and language or robotics classes, sell **a course of N sessions for a term, paid upfront**. They do not charge a monthly fee. Vereino's `payments` module knows three fee periods today: monthly, one-off and per session. None of them is a course.

- **What is built:** a fourth fee period, **`course`**, on the existing fee of a group (`payments_fees`). A course fee has:
  - a term (the fee's existing `valid_from` / `valid_to`);
  - the number of sessions N;
  - a price;
  - a due date for one payment, or, from phase 3, up to 12 instalments with their own due dates.
- **What the parent sees:** one charge per course (or one per instalment), labelled with the course and its term, on `/club/payments`. It is due before the first session or by the club's date. The public group page and the section sign-up form (E26) show "{price} for {N} sessions, {start}–{end}".
- **Rules the club sets:**
  - Missed sessions are not reduced.
  - A late joiner pays the course **pro rata by the sessions left**; per fee, the club may instead charge the full price.
  - A child leaving mid-course gets **no refund by default**. Per club, the treasurer may instead settle by the unused sessions; Vereino proposes the amount and the treasurer confirms it.
- **What is reused:**
  - the charge ledger (`payments_charges`), its idempotency index and the generation record with its undo;
  - cash, bank transfer matching (`GW-XXXX`), Stripe checkout, partial payments, reversals and Stripe refunds;
  - the sibling discount conditions (`feePeriods`), the public prices service, the E26 accept sheet;
  - group rosters (`groups_memberships`) and the session count of `activities`.
- **No change for clubs with monthly fees.** A club that creates no course fee sees nothing new except one more choice in the fee form's period field.
- **Smallest coherent outcome (phase 1):** the Dev Academy swimming section (Basen) creates a course fee for its group "Pływanie — początkujący": 15 sessions, 450.00 zł, 2027-02-15 to 2027-06-15, due 2027-02-14. Every participant on the roster gets one charge. Parents pay it by cash, transfer or Stripe as any other charge. The public group page shows "450.00 zł for 15 sessions, 15 Feb – 15 Jun 2027".

No new module and no new dependency. Phases 1, 3 and 4 need additive migrations in `payments`. Phase 1 also needs one new read in `activities`. Together with the widened `period` value they are the Ask First item Q-CF11. The examples use only the fictional example club "Dev Academy" (D-025).

## Problem Statement

- **Today.** A club that sells a term course has two choices in Vereino, and both are wrong:
  - **A monthly fee.** It spreads the price over months the course does not match, and it charges again after the course ends unless the treasurer remembers `valid_to`.
  - **A one-off fee** (`period: 'one_off'`, built for camps, TEST-048 of the payments spec). It gives one charge per person, but:
    - it knows no term or session count, so the public page shows "{amount} one-off" with no sessions or dates;
    - a late joiner pays the whole price;
    - it has no instalments;
    - nothing tells the treasurer what a leaving child has used.
- **Evidence.** The competitor benchmark lists one-time fees, monthly instalments, semester fees and season passes as a standard billing set (`research/2026-10-23-benchmark-competitors.md`, lines 144 and 237). Spond offers up to 12 instalments (line 269). The example club's swimming pool section (product brief, D25) sells courses this way. The owner's decision session of 2026-12-11 asked for this spec (#1456).
- **Who is affected:**
  - section coordinators and treasurers of course-based sections, who keep the course price, the term and who paid in a spreadsheet;
  - parents, who see a wrong label ("one-off" or a monthly fee) and no term;
  - the club administrator, who cannot publish an honest price on the public group page.

## Overview and Success Measures

- **Primary outcome:** at a club with a course-based section, every course participant's fee is a Vereino charge with its term, and the treasurer reconciles the course in Vereino instead of a spreadsheet. Target: in the first term after phase 1 ships, at least 90 % of the section's course charges are paid through Vereino's ledger (cash recorded, transfer matched or Stripe).
- **Leading indicators:**
  - course fees per club and their sessions (read in the club; the operator usage statistics of D-060 count charges and payments only);
  - share of course charges paid by their due date;
  - late joiners charged pro rata versus full;
  - leave settlements proposed, confirmed or waived (phase 4).
- **Baseline:** zero course fees; today a club either uses `one_off` (count of `one_off` group fees per club is the proxy) or keeps courses outside Vereino (unknown — the pilot club's sections are surveyed at onboarding).
- **Market / product reference:** the benchmark (above) and the course-and-term model common to swimming schools.
  - **Adopted:** a term with a fixed number of sessions and one upfront price, optional instalments (Spond's up to 12), pro rata for late joiners.
  - **Rejected:**
    - **Passes** (a card of N entries consumed per attendance). They need attendance-driven debiting and a balance per person, which is a different ledger.
    - **Automatic refunds** when a child leaves. Money leaves the club only on the treasurer's confirmation, as with every refund in Vereino (REQ-C08 of the parity payments spec).

## Goals

- **REQ-CF01** — A treasurer (or the club administrator) creates a course fee on a group: a name, a price, the number of sessions N (1–200), a term (start and end date, required), and a due date (default: the day before the term starts). The fee form shows the course fields only for the period `course`.
- **REQ-CF02** — Every participant on the group's roster on the issue day gets exactly one course charge (or one per instalment, REQ-CF08), with its due date. Generation is idempotent: running it again creates nothing new for the same person and fee.
- **REQ-CF03** — A participant who joins the group after the course charges were issued and before the term ends is charged by the next generation run. The amount follows the fee's late-join rule: **pro rata by sessions left** (default) or the full price.
- **REQ-CF04** — The parent sees a course charge on `/club/payments` labelled with the fee name, "{N} sessions" and the term, and pays it by cash, bank transfer or Stripe exactly as any other charge, including partial payments.
- **REQ-CF05** — The public group page and the E26 section sign-up form show a course fee as "{price} for {N} sessions, {start}–{end}" (and, from phase 3, "or in {k} instalments"), when the club publishes prices. The E26 accept sheet states the course rule instead of the monthly rule.
- **REQ-CF06** — A missed session never reduces a course charge. A session the club cancels does not reduce it automatically either. The fee's public conditions say so.
- **REQ-CF07** — The treasurer sees a course overview per course fee: each participant, the amount charged, paid and outstanding, late joiners marked, and leavers marked (phase 4).
- **REQ-CF08** — A course fee may be split into 2–12 instalments, each with a due date inside or before the term and an amount. The amounts add up to the price. Each instalment is its own charge.
- **REQ-CF09** — When a course participant's membership ends before the term ends, the club's leave rule applies:
  - `none` (default): every charge stays as issued;
  - `unused_sessions`: Vereino proposes a settlement — what the used sessions cost, the instalments to cancel, the amount to refund — and the treasurer confirms, edits or waives it.
  - Confirmation cancels open instalments through the existing cancel. Money paid above the used amount becomes "to refund" through the existing refund paths.
- **REQ-CF10** — Clubs with monthly, one-off or per-session fees see no change in their charges, generation, discounts, reminders or reports. A sibling discount applies to a course fee only when the rule lists `course` in its fee periods.
- **REQ-CF11** — Course fees, their charges and settlements stay in the club's scope. They are part of the club data export and deletion and of the cross-club isolation probes (D-034).

## Non-goals

- Passes or session cards debited per attendance.
- Online payment, a deposit or an entry fee at sign-up. E26 keeps its rule that a sign-up does not pay (section sign-up spec, line 120). A course charge appears once the coordinator accepts the child.
- Automatic refunds, credit notes, or crediting an overpayment to the next term.
- Reductions for missed sessions, make-up sessions, or a "sessions used" balance.
- Courses spanning several groups, waiting lists for a course, or per-session booking.
- Instalments for monthly, one-off or per-session fees.
- VAT invoices for courses. Invoicing stays as it is in `payments`.
- Real club, person or pilot data. The examples use "Dev Academy" only.

## Proposed Solution

A course is a **fee period**, not a new record type. The fee already targets one group, carries a validity range and drives the generator. Its charges already carry a `period_label` that the unique index uses for idempotency. A course adds the session count, an explicit due date, optional instalments and a late-join rule to the fee. It uses the fee's validity range as the term.

1. **Phase 1 — course fee, one payment.**
   - `period: 'course'` with `sessionCount`, `dueOn` and `lateJoinRule`.
   - A **separate course issue path** (DD-CF08): its own input read, its own pure plan and its own command. It writes a generation row of kind `course`. The monthly generator ignores course fees entirely, so its month window, its "moved between groups" rule (DD-L15) and its `monthGenerated` check stay as they are.
   - The plan gives one charge per participant (`period_label = 'course'`, `due_date = dueOn`), with pro rata for late joiners.
   - The parent's charge label, the treasurer's fee form and charges filter, and the public price wording change to match.
2. **Phase 2 — sign-up and accept sheet.**
   - The E26 form's group choice shows the course price line.
   - The accept sheet shows the course rule and the amount the child will be charged if accepted today (pro rata preview).
3. **Phase 3 — instalments and the course overview.**
   - `instalments` on the fee; one charge per instalment with `period_label = 'course-{i}'`.
   - The treasurer's course overview page.
4. **Phase 4 — leaving mid-course.**
   - The club's leave rule, a settlement proposal per leaver and its confirmation.

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| DD-CF01 — a course is the fee period `course` on `payments_fees` | reuses the fee form, the charge ledger, generation undo, discounts, reminders and the public prices service; no new record to keep consistent (the season rollover contributor skips course fees: a new term is a new fee) | a new `payments_courses` table referencing a fee, or a "course" on `groups` | two records that must agree (price, term, group) and a second generator; `groups` owns rosters, not money |
| DD-CF02 — the term is the fee's existing `valid_from`/`valid_to`, required for `course` | the generator already filters fees by validity; class groups have no season (`groups_seasons` serves teams only) | a term on the group, or reuse of `groups_seasons` | class groups have no season; a second term source could disagree with the fee |
| DD-CF03 — one charge per person per course (`period_label = 'course'`), one per instalment (`'course-{i}'`) | the unique index on (org, fee, person, period label) gives idempotency for free; reversing a generation stays per charge | one charge with an instalment schedule inside it | every payment path (cash oldest-first, bank matching, Stripe checkout) pays charges; a schedule inside a charge would need all of them changed |
| DD-CF04 — a participant on the roster at the term start pays the full price; a late joiner pays `price × sessionsLeft / sessionsInTerm` (the group's planned sessions, so a calendar with fewer than N sessions never under-charges on-time participants) | the price is for the term; the planned sessions on the group's calendar are the only count Vereino has (`activities_occurrences`, extended past the 16-week horizon by a new `activities` read) | pro rata by days left; or always full price | days misprice courses with holiday gaps; full price stays available as the fee's `lateJoinRule = 'full'` |
| DD-CF05 — a leaver's settlement is a proposal the treasurer confirms | money leaves only on a person's decision, as with every refund (parity payments REQ-C08); a club's real rule often has exceptions | automatic cancellation and refund | wrong refunds cannot be undone once paid out |
| DD-CF06 — the leave rule is a club setting (`payments_settings.course_leave_rule`), default `none` | the issue asks for a club setting with default none; one rule per club is what parents are told | per-fee leave rule | per-fee rules complicate the public conditions; a per-fee override can be added later additively |
| DD-CF07 — course charges are issued by a command (the fee page's "Issue course charges" and a pass of the existing daily job), not at the fee's save | the issue writes a generation row, so the existing undo (`charge-generations/[id]/undo`), counts and audit apply | a subscriber issuing charges on `payments.fee.created` | an issuing path without undo |
| DD-CF08 — the course issue is its own read and plan (`loadCourseInputs`, `planCourseCharges`) and writes `payments_charge_generations.kind = 'course'`; the monthly generator filters out course fees and its `monthGenerated` check counts only `kind = 'period'` | the monthly path filters fees by month (`activeInPeriod`), reads existing charges only for the month and `one_off` (`services/generation.ts`), keys them by fee and person (`charge-plan.ts`) and stops the month once any generation row exists (`commands/generate.ts`); a course branch inside it would re-plan issued course charges (the unique index then rolls back the whole run), miss a term that starts next month, and a course pass before `generation_day` would block that month's monthly charges | a `course` branch inside `planCharges` | each of the failures named here |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Course fee | a fee with `period = 'course'`, a group target (never an activity), `valid_from` ≤ `valid_to` (the **term**), `session_count` N (1–200), `due_on` and `late_join_rule` | `payments_fees` | 422 `course_fee_invalid` naming the field |
| Course charge | a charge with `source_type = 'fee'`, `source_id` = the course fee, `period_label` `course` (single payment), `course-{i}` (instalment i, 1-based) or `course-settlement` (phase 4) | `payments_charges` | the course read loads every existing course charge of the fee (labels `course%`, not cancelled) and the plan keys them by fee, person and label, so a second issue plans nothing; the unique index stays the last guard |
| Issue day | the day a course issue runs (`today` in the club's time zone); a course fee can be issued from the day it is saved until `valid_to`; the roster is read on the issue day and the sessions across the whole term | the course issue command | after `valid_to` nothing is issued |
| Course participant | a person with a `participant` membership of the fee's group that overlaps the term and is valid on the issue day, or starts later inside the term; their **join day** J is the membership's `valid_from` | `groups_memberships` | — |
| Sessions in term, sessions left | `sessionsInTerm`: the group's planned sessions (status ≠ `cancelled`) in [term start, term end]; `sessionsLeft`: those in [J, term end] | new read `activities.plannedSessionCount(groupId, from, to)`: generated occurrences plus the series rule expanded past `generated_until` (the 16-week `HORIZON_WEEKS`) | 0 sessions in term → the fee form warns; the issue charges the full price to on-time participants |
| Course amount | J ≤ term start, or rule `full`: the price; otherwise `round(price × sessionsLeft / sessionsInTerm)` to the grosz (half up), never above the price; 0 sessions left → no charge. The **basis** (sessionsInTerm, or sessionsLeft for a late joiner) is stored on the person's first course charge for the settlement | `lib/payments-rules.ts` (pure) | — |
| Instalment | `{ dueOn, amount }`, 2–12 per fee, amounts > 0 summing to the price, due dates strictly increasing and ≤ `valid_to` | `payments_fees.instalments` | 422 `course_instalments_invalid` |
| Late joiner with instalments | pays the course amount spread over the instalments not yet due on the issue day, in their proportions: each gets `floor(amount × share)` and the last takes the remainder, so the parts always add up; if none remain, one charge `course-{k}` (the last index) due 7 days after the issue day | `planCourseCharges` | — |
| Missed session | never reduces a course charge (REQ-CF06) | — | — |
| Leaver | a course participant whose membership `valid_to` falls before the term end and after the term start | `groups_memberships` | a leave before the term starts → proposal to cancel all unpaid course charges (any rule) |
| Leave settlement | proposal: `used` = planned sessions in [max(J, term start), leave day]; `charged` = the person's course charges net of discounts; `owed = round(charged × used / basis)`, never above `charged`; `paid` = what was paid on them. If `paid ≥ owed`: cancel every open course charge, `refund = paid − owed`. If `paid < owed`: cancel the open course charges and issue one charge `course-settlement` of `owed − paid` (due 14 days later), refund 0. Status `proposed` → `confirmed`, `waived` or `superseded` | `payments_course_leaves` (phase 4) | confirm re-checks charge versions; stale → 409 |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Club administrator, treasurer | create and edit course fees; issue charges; course overview; set the leave rule; confirm or waive settlements | own club (organization) | `payments.view`, `payments.manage` (existing); `payments.course_leaves.manage` (new, phase 4; granted with the treasurer's defaults) |
| Section coordinator, coach with fee access | see course charges of their groups in "My groups' payments" and record cash, as for any fee (`coach_fee_access`) | groups they coordinate or coach | existing `payments.groups.view`, `payments.groups.collect`, `payments.cash.record` |
| Parent (guardian), adult member | see and pay own and wards' course charges | own and wards' charges | existing `payments.view_own`, `payments.pay_online` |
| Guest | see the course price on the public group page and the sign-up form | published club, prices published | none (sessionless, D-024 slug lookup, existing) |

Scope is derived as everywhere in `payments`: `tenantId` and `organizationId` from the session (`authorizeScoped`), never from the payload. The public price read stays inside the existing `payments.publicPrices` call after the approved D-024 slug lookup. No new system-scope operation.

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Course fee | extend | `payments` (`payments_fees`) | new period value and columns | the fee is the priced, validity-bound charge source |
| Course charges, payments, refunds | reuse | `payments` | unchanged ledger, cash, bank matching, Stripe checkout, reverse, refund | every payment path already pays charges |
| Roster and leave day | reuse | `groups` | membership read service (scalar ids); `groups.membership.updated` event | `groups` owns memberships |
| Session count | reuse | `activities` | the session list `loadGenerationInputs` already reads; `countSessions` | per-session fees already count sessions |
| Public price | extend | `payments.publicPrices` + `club_core` `PublicClasses` | new wording key `club_core.public.classes.feePeriod.course` | one public price source |
| Sign-up price line, accept rule | extend | `enrolment` | reads `payments.publicPrices` and a new optional DI read `payments.courseQuote` | E26 owns the form and the sheet |
| Settlement proposals | app-own (new table) | `payments` | subscriber on `groups.membership.updated` + daily job pass | money decision record |

## Architecture and Data Flow

```text
treasurer ─ /backend/payments/fees/create (period=course) ─► payments.fees.create ─► payments_fees
treasurer ─ POST /api/fees/{id}/course-charges ─► payments.course_charges.issue ◄─ daily job course pass
      └─ loadCourseInputs (fee + roster on issue day + existing course% charges + activities.plannedSessionCount)
         ─► planCourseCharges ─► payments_charges + payments_charge_generations (kind = course)
monthly generation (unchanged) ─► loadGenerationInputs ignores period = course
parent ─ /club/payments ─► cash | transfer (GW code) | Stripe checkout ─► payments_payments (unchanged)
guest ─ /p/{club}/sections/{section} and …/apply ─► payments.publicPrices ─► "{price} for {N} sessions, {term}"
coordinator ─ E26 accept sheet ─► payments.courseQuote (pro rata preview) ; membership created ─► next generation charges it
groups.membership.updated (valid_to inside a term) ─► payments subscriber ─► payments_course_leaves (proposed)
treasurer ─ confirm ─► payments.course_leaves.confirm ─► charges cancel + "to refund"
```

- **Module boundaries:** everything is in `payments`, except the price line and the accept-sheet text in `enrolment` and the wording key in `club_core`. Both reach `payments` only through its DI services (`publicPrices`, new `courseQuote`), as today.
- **Extension points:** the existing `payments.publicPrices` service; a new optional DI read `payments.courseQuote` (`enrolment` degrades to the monthly rule text when absent); a new DI read `activities.plannedSessionCount` (scalar group id and dates, the caller's scope); the `groups.membership.updated` event.
- **Alternatives considered:** a new record type — see DD-CF01. Running everything through `one_off` with a longer label — it cannot do pro rata, instalments or settlements.
- **Compatibility:**
  - monthly, one-off and per-session generation, discounts and labels are unchanged (REQ-CF10; TEST-CF09 pins it);
  - consumers that phase 1 updates: `loadGenerationInputs` (filters out `course`), `monthGenerated` (counts `kind = 'period'` only), the season rollover contributor (`payments/services/season-rollover.ts`, skips course fees), `publicPricesBlock` (`lib/public-prices.ts`, shows a course fee until `valid_to` rather than only while active, with its sessions and term) and the service's select, the `enrolment.club.accept.feePeriod.course` key of `AcceptSheet`, the period label of `ChargesTable` and `ChargeRecord`, the `/club/payments` card, and the label comparisons of `lib/group-charges.ts`;
  - the `period` enum of the fee API and the `period_label` values of charges gain new values;
  - every Vereino consumer of those values is updated in the same PR (Q-CF11).

## User Journeys

### Journey J-CF01 — the treasurer sets up a term course

1. The Dev Academy treasurer opens `/backend/payments/fees/create`, chooses the group "Pływanie — początkujący" (Basen) and the period "Course".
2. The form shows: price 450.00 zł, sessions 15, term 2027-02-15 – 2027-06-15, due 2027-02-14 (prefilled as the day before the start), late joiners "pro rata by sessions left". The term must contain at least one planned session; a warning (not an error) shows when the group's calendar has fewer than N planned sessions in the term.
3. Save → `payments.fee.created`. The treasurer clicks "Issue course charges" on the fee (or the daily job's course pass runs while automatic generation is on, every day, independent of `generation_day`). The summary shows 12 created, 0 skipped; the run appears in the generations list as a course run and can be undone.
4. Failure: an activity target, a missing term, N = 0, or a due date after the term end → 422 at the field. An edit with a stale `updatedAt` → 409 with the reload notice. Changing the price after issue does not change issued charges (existing rule); the form says so.

### Journey J-CF02 — a parent pays

1. Anna, guardian of the fictional Zosia, opens `/club/payments`. She sees "Pływanie — początkujący · 15 sessions · 15 Feb – 15 Jun 2027 — 450.00 zł, due 14 Feb".
2. She pays by Stripe (or by transfer with the club's `GW-XXXX` code, or in cash to the coach). The charge becomes paid; a partial transfer leaves it partially paid.
3. Failure: Stripe fails → the existing checkout states; the charge stays open.

### Journey J-CF03 — a late joiner

1. Kuba is accepted into the group on 2027-03-15. Ten planned sessions remain.
2. The next course issue charges 450.00 × 10 / 15 = 300.00 zł (15 planned sessions in the term, 10 left), due on the issue day + 7 days (the fee's due date has passed).
3. In the accept sheet (phase 2), the coordinator saw beforehand: "Course fee: 300.00 zł for the 10 sessions left (pro rata)".

### Journey J-CF04 — instalments (phase 3)

1. The treasurer splits 450.00 zł into 3 instalments: 150.00 due 14 Feb, 150.00 due 14 Mar, 150.00 due 14 Apr.
2. Each participant gets three charges, "instalment 1 of 3", and so on. Overdue reminders work per charge as today.
3. A late joiner on 2027-03-15 owes 300.00 zł; only instalment 3 is not yet due, so one charge of 300.00 zł is due 14 Apr.

### Journey J-CF05 — a child leaves mid-course (phase 4)

1. The club's leave rule is `unused_sessions`. The coordinator ends Zosia's membership on 2027-04-01. Seven of 15 sessions were used.
2. Vereino proposes a settlement:
   - owed: 450.00 (charged) × 7 (used) / 15 (basis) = 210.00 zł;
   - Zosia paid 300.00 zł (instalments 1 and 2), so refund 90.00 zł;
   - instalment 3 (open) is cancelled.
3. The treasurer opens the course overview, reviews the proposal and confirms it, or edits the refund amount (with a reason), or waives it.
   - Confirm cancels instalment 3, puts 90.00 zł on "to refund" and records the decision.
   - The treasurer then pays the refund through the existing paths: a Stripe refund, or a transfer or cash reversal recorded by hand.
4. A late joiner who leaves owes in proportion to what they were charged: Kuba (charged 300.00 zł on a basis of 10 sessions) leaves after 4 → owes 120.00 zł. Had he paid nothing, his open charge is cancelled and one `course-settlement` charge of 120.00 zł is issued.
5. With the default rule `none`: no proposal. The course overview marks Zosia as left, and her open instalment stays due.
6. Failure: a charge changed since the proposal (paid, cancelled) → confirm answers 409 `course_leave_stale`, and the proposal is recomputed on reload.

## UI and Interaction Contracts

The reference pages are the existing payments fee form (`payments/backend/payments/fees/create/page.tsx`, `CrudForm`), the charges list (`backend/payments/charges`, `DataTable`), the parent payments page (`frontend/club/payments`), the public classes block (`club_core/components/public/PublicClasses.tsx`) and the E26 accept sheet (`enrolment/components/club/AcceptSheet.tsx`). Implementation invokes `om-backend-ui-design` and follows `.ai/guides/backend-ui.md`.

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| `/backend/payments/fees/create`, `…/[id]/edit` | period "Course" with sessions, term (required), due date, late-join rule; "Issue course charges" on the edit page; phase 3: instalments editor | `POST/PUT /api/fees` | same page | `CrudForm` (conditional fields by period), custom field component for the instalment rows | loading, validation per field, conflict (409), success | REQ-CF01, REQ-CF08 |
| `/backend/payments/charges` | filter "Course" period; label shows course name, term, instalment i/k | `GET /api/charges` | same page | `DataTable` | unchanged | REQ-CF07 |
| `/backend/payments/fees/[id]/course` (phase 3) | course overview: participants, charged, paid, outstanding, late-joiner and leaver tags; phase 4: settlement row actions | `GET /api/fees/{id}/course-overview`; phase 4 `POST /api/course-leaves/{id}/confirm|waive` | `backend/payments/charges` | `Page`, `PageBody`, `DataTable`, `StatusBadge` (status variants), confirm dialog | loading, empty ("No participants yet — issue charges"), error, conflict, permission denied | REQ-CF07, REQ-CF09 |
| `/backend/payments/settings` (phase 4) | "Leaving mid-course": no refund (default) / settle unused sessions | `PUT /api/settings` | same page | existing settings form | unchanged | REQ-CF09 |
| `/club/payments` | course label and term on the charge card; instalment i of k | `GET /api/my-charges` (label fields) | same page | existing member components (Tailwind) | unchanged | REQ-CF04 |
| `/p/{club}/sections/{section}` | price line "{price} for {N} sessions, {start}–{end}" (+ "or in {k} instalments") | `payments.publicPrices` | `PublicClasses` | existing | unchanged | REQ-CF05 |
| `/p/{club}/sections/{section}/apply` (phase 2) | the same price line on the group choice | `payments.publicPrices` | E26 form step 1 | existing | unchanged | REQ-CF05 |
| E26 accept sheet (phase 2) | course rule text and the pro rata amount if accepted on the chosen start day | `payments.courseQuote` | `AcceptSheet.tsx` | existing | quote unavailable → rule text only | REQ-CF03, REQ-CF05 |

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Treasurer | Payments → Fees → (course fee) → "Course overview" | none new | Fees → course fee → Course overview (3 clicks) |
| Parent | `/club/payments` | none new | Today → Payments → pay (≤3 clicks, unchanged) |

| Surface / widget | Empty state guidance and action | Responsive behavior | Keyboard / focus behavior |
|---|---|---|---|
| Course overview | "No participants yet. Issue charges to start the course." + "Issue charges" | the table collapses to cards at 375 px (DataTable default) | row actions reachable by Tab; the confirm dialog traps focus and returns it to the row |
| Instalment editor | "One payment" by default; "Split into instalments" adds two rows | rows stack at 375 px | add/remove buttons have labels; the sum error is announced and listed in the form's error summary |

### `/backend/payments/fees/[id]/course` — Course overview (phase 3)

```text
┌──────────────────────────────────────────────────────────────────┐
│ Pływanie — początkujący · 15 sessions · 15 Feb – 15 Jun 2027      │
│ 450.00 zł · 3 instalments      Charged 3 600.00 · Paid 2 850.00   │
├──────────────────────────────────────────────────────────────────┤
│ Participant │ Joined   │ Charged │ Paid   │ Outstanding │ Status   │
│ Zosia K.    │ 15 Feb   │ 450.00  │ 300.00 │ 150.00      │ Left ▸   │
│ Kuba W.     │ 15 Mar ● │ 300.00  │ 0.00   │ 300.00      │ Late join│
├──────────────────────────────────────────────────────────────────┤
│ Settlement for Zosia: used 7/15 · owed 210.00 · refund 90.00      │
│ cancel instalment 3          [Waive] [Edit amount] [Confirm]      │
└──────────────────────────────────────────────────────────────────┘
```

- **Behavior:**
  - sort by name, outstanding or status; filter by left / late join / outstanding;
  - confirm and waive send the proposal's `updatedAt`, and a 409 reloads the row with a notice;
  - "Edit amount" requires a reason (max 200 characters);
  - amounts are integer grosz, displayed with the club currency.
- **Responsive and accessibility:** status uses `StatusBadge` status variants (never `brand`, lesson `tag-brand-variant-low-contrast`); the settlement panel is a region labelled by the participant's name.
- **Localization:** `payments.course.*` in `payments/i18n/en.json` and `pl.json`; `club_core.public.classes.feePeriod.course`; `enrolment.club.accept.courseRule`.
- **Design-system and theming:** shared primitives and semantic tokens only; checked in light and dark mode and at 375 px.

## Data Models

### `payments_fees` (extended, phase 1 and phase 3)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `period` | text, existing; new value `course` | existing | no | `course` requires a group target and `valid_to` |
| `session_count` | int, null | — | no | required 1–200 for `course`; null otherwise |
| `due_on` | date, null | — | no | required for `course` without instalments; ≤ `valid_to`; default `valid_from − 1 day` in the form |
| `late_join_rule` | text, null (`pro_rata_sessions`, `full`) | — | no | required for `course` (default `pro_rata_sessions`); null otherwise |
| `instalments` | jsonb, null (phase 3) | — | no | `[{ dueOn, amount }]`, 2–12, sum = `amount`, increasing dates ≤ `valid_to`; when set, `due_on` is null |
| `due_day` | int, existing, not null | — | no | for a course fee the form stores the day of `due_on` (or of the first instalment), clamped to 1–28; the course path never reads it |

### `payments_charge_generations` (extended, phase 1)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `kind` | text, not null, default `period` (`period`, `course`) | existing | no | `course` rows carry `fee_id` and the issue day in `period` (`YYYY-MM` of the issue day, for display); `monthGenerated` counts only `period` rows |
| `fee_id` | UUID, null | — | no | set for `course` rows |

### `payments_charges` (extended, phase 1)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `course_basis` | int, null | — | no | the session basis of a course charge (sessionsInTerm, or sessionsLeft for a late joiner); read by the phase 4 settlement |

### `payments_settings` (extended, phase 4)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `course_leave_rule` | text, not null, default `none` (`none`, `unused_sessions`) | existing | no | changed with `payments.settings.update`; affects leaves after the change only |

### `payments_course_leaves` (new, phase 4)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `id` | UUID | primary key | no | immutable |
| `tenant_id` / `organization_id` | UUID, required | `(organization_id, fee_id)`; unique `(organization_id, fee_id, person_id)` where `status = 'proposed'` | no | trusted context only |
| `fee_id`, `person_id`, `membership_id` | UUID, required | — | no | scalar ids, no ORM relation across modules |
| `left_on` | date | — | no | the membership's `valid_to` |
| `used_sessions`, `basis_sessions` | int | — | no | snapshot at proposal |
| `charged_amount` | int (grosz) | — | no | net of discounts |
| `settlement_charge_id` | UUID, null | — | no | the `course-settlement` charge when `paid < owed` |
| `paid_amount`, `owed_amount`, `refund_amount` | int (grosz) | — | no | `refund_amount` may be edited on confirm (with reason) |
| `cancel_charge_ids` | uuid[] | — | no | open course charges to cancel |
| `status` | text (`proposed`, `confirmed`, `waived`, `superseded`) | — | no | `superseded` when the leave day changes or the membership is restored |
| `decision_reason` | text, null, max 200 | — | yes, encrypted (free text about a person, S5.6) | set on edit or waive |
| `decided_at`, `decided_by_user_id` | timestamp / UUID, null | — | no | set on confirm or waive |
| `created_at`, `updated_at` | timestamp | optimistic lock | no | — |

- The new table joins `payments/lib/club-tables.ts` in the same PR (lesson `new-tenant-table-joins-the-club-tables-list`). A person's departure removes or anonymises their rows through the existing `people.departure.payments` contributor. The person data export lists them.
- The migrations are additive. The new columns are nullable or defaulted, the new table is created, and there is no backfill. The `down()` steps drop the new columns and table. They are Ask First (Q-CF11) and CODEOWNERS paths.

## API, Command, and Error Contracts

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| `POST`/`PUT` (existing) | `/api/fees` / `payments.fees.create|update` | `payments.manage` | `period: 'course'`, `sessionCount`, `dueOn`, `lateJoinRule`, phase 3 `instalments` | existing; `payments.fee.created|updated` (payload unchanged: ids) | 422 `course_fee_invalid`, `course_instalments_invalid`; 409 stale `updatedAt` | REQ-CF01, REQ-CF08 |
| `GET` (existing) | `/api/fees`, `/api/charges`, `/api/my-charges` | existing | `period` filter accepts `course` | new optional response fields: fee `sessionCount`, `dueOn`, `lateJoinRule`, `instalments`; charge `course { feeName, sessionCount, startsOn, endsOn, instalment, instalmentCount }` | unchanged | REQ-CF04, REQ-CF07 |
| `POST` (new, phase 1) | `/api/fees/{id}/course-charges` / `payments.course_charges.issue` | `payments.manage` | `{}` (issue day = today in the club's time zone) | 201 `{ generationId, created, skipped }`; `payments.charge.created` per charge | 404 unknown or other club's fee; 422 `course_fee_not_issuable` (not a course, or after `valid_to`); undo through the existing `charge-generations/[id]/undo` | REQ-CF02, REQ-CF03 |
| `POST` (existing) | `/api/charges/generate` / `payments.charges.generate` | `payments.manage` | unchanged `{ period }` | unchanged; course fees are not part of it | unchanged | REQ-CF10 |
| DI (new, phase 1) | `activities.plannedSessionCount` | called by `payments` in the caller's scope | `{ groupId, from, to }` | integer: planned, not cancelled sessions of the group, generated or from its series rules | 0 for an unknown group | REQ-CF03 |
| `GET` (new, phase 3) | `/api/fees/{id}/course-overview` | `payments.view` | page, pageSize, sort, filter | `{ items, total, page, pageSize, totalPages, summary }` | 404 unknown or other club's fee; 422 not a course fee | REQ-CF07 |
| `POST` (new, phase 4) | `/api/course-leaves/{id}/confirm` / `payments.course_leaves.confirm` | `payments.course_leaves.manage` | `{ updatedAt, refundAmount?, reason? }` | 200; `payments.course_leave.confirmed`; cancels charges (`payments.charge.cancelled` each) | 409 `course_leave_stale`; 422 refund > paid | REQ-CF09 |
| `POST` (new, phase 4) | `/api/course-leaves/{id}/waive` / `payments.course_leaves.waive` | `payments.course_leaves.manage` | `{ updatedAt, reason? }` | 200; `payments.course_leave.waived` | 409 | REQ-CF09 |
| DI (new, phase 2) | `payments.courseQuote` | called by `enrolment` in the caller's scope | `{ groupId, startOn }` | `{ feeId, amount, sessionsLeft, sessionCount, rule } \| null` | null when no course fee | REQ-CF03, REQ-CF05 |

Every new route gets per-method `metadata` and `openApi`, error codes in `payments/lib/error-codes.ts`, and cross-club probes in `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/payments.json`, so that a club B id answers 404. Confirm and waive are undoable through the command's undo while no refund payment has been recorded against the settlement: undo restores the cancelled charges and the proposal.

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| daily job `payments.charges.generate_due` | `payments` | a course pass in the same job, after the monthly decision | runs `payments.course_charges.issue` for each course fee with `valid_to ≥ today`, every day while `auto_generate_charges` is on (not only on `generation_day`) | the plan skips existing course charges; a pass with nothing new writes no generation row; a course row never counts as the month's generation |
| `groups.membership.updated` / `.deleted` | `groups` | `payments` subscriber (phase 4) | membership `valid_to` inside a course term with leave rule `unused_sessions` → upsert a `proposed` leave; leave day changed → `superseded` + new proposal | idempotent per (fee, person, proposed); post-commit; a daily pass re-checks missed events |
| `payments.course_leave.proposed` | `payments` | notifications | in-app notice to treasurers: "Settlement to review: {participant}, {course}" | one per proposal |
| `payments.course_leave.confirmed|waived` | `payments` | audit log | — | command audit |

No new club job key (the course pass runs inside the existing `payments:generate-charges` job), so `SWEEP_SCHEDULES` does not change.

## Security, Privacy, and Compliance

- **Authorization:** feature gates only; a new feature `payments.course_leaves.manage` is granted in `setup.ts` to the roles that hold `payments.manage` today. Settlements check the club's treasurer or `club_admin` grant like other money decisions.
- **Tenant isolation:** every read and write is narrowed to the session's organization. `courseQuote` runs in the caller's scope. The public price read is unchanged (D-024).
- **Sensitive data:** amounts and sessions are not personal free text. `decision_reason` is free text about a person and is encrypted. Settlements are covered by the person data export, the departure and the club deletion.
- **Abuse and failure modes:**
  - a settlement can never refund more than was paid (422);
  - confirm is idempotent by status and version;
  - a pro rata computation never exceeds the price;
  - an edit of a course fee after issue does not touch issued charges.

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-CF01 | integration (API) | Dev Academy, swim group with 3 participants and 15 planned sessions in a term starting next month (beyond the 16-week horizon at its end) | create a course fee; issue twice; then run the monthly generation before `generation_day` passes and on it | 3 charges `course`, due `dueOn`, amount 450.00; the second issue creates 0; the monthly generation still runs on its day and ignores the course fee | REQ-CF01, REQ-CF02 |
| TEST-CF02 | integration (API) | as TEST-CF01, then add a participant with 10 sessions left; a second fee with `full` | generate | pro rata 300.00 on the first fee; 450.00 on the `full` fee; 0 sessions left → no charge | REQ-CF03 |
| TEST-CF03 | integration (browser) | a course charge for a guardian | `/club/payments` shows label and term; pay by recorded cash and by Stripe test checkout | the charge becomes paid; partial cash → partially paid | REQ-CF04 |
| TEST-CF04 | integration (browser) | prices published | public group page shows "for 15 sessions" and the term in en and pl | text from the catalogs (`uiText`) | REQ-CF05 |
| TEST-CF05 | integration (API) | invalid inputs | activity target, no `valid_to`, N=0, due after term, instalments not summing | 422 with the field | REQ-CF01, REQ-CF08 |
| TEST-CF06 | integration (browser) | phase 2: E26 form and accept sheet | group choice shows the course line; the accept sheet shows the pro rata amount | values match `courseQuote` | REQ-CF05, REQ-CF03 |
| TEST-CF07 | integration (API + browser) | phase 3: 3 instalments; late joiner | generate; open the course overview | 3 charges `course-1..3`; late joiner gets one charge on the remaining instalment; overview totals | REQ-CF07, REQ-CF08 |
| TEST-CF08 | integration (API + browser) | phase 4: rule `unused_sessions`; a participant with 2 of 3 paid; a late joiner with nothing paid; end both memberships | proposal values; confirm with stale version → 409; confirm → instalment 3 cancelled, 90.00 to refund; the late joiner's open charge cancelled and a `course-settlement` charge of the owed amount issued; undo; rule `none` → no proposal | REQ-CF09 |
| TEST-CF09 | integration (API) | monthly, one-off and per-session fees next to a course fee; a child in a course group and a monthly group who leaves the course group | generate for a month; season rollover | monthly, one-off and per-session charges identical to a run without the course fee; the leaver is not treated as moved; rollover does not copy the course fee; a sibling rule without `course` does not discount the course | REQ-CF10 |
| TEST-CF10 | security | two clubs | club B reads/writes club A's course overview, leave confirm and fee | 404, never 403; no data | REQ-CF11 |

The cross-club probes join `ISSUE-628-cross-club-isolation` through the inventory. Club export/delete coverage comes from the `club-tables` list and `ISSUE-610` style checks. Pure rules (pro rata, instalment split, settlement computation, course validation) live in `payments/lib/` with unit tests at 100 % coverage.

## Implementation Phases

### Phase 1 — course fee with one payment

- **Story:** #1489
- **Depends on:** Q-CF11 approved (migration and widened period) and Q-CF01–Q-CF05 answered — both done by the owner on #1456, 2026-12-12.
- **Outcome:** a club sells a term course with one upfront charge per participant; late joiners pay pro rata; parents pay as usual; the public page shows the course price.
- **Why this order / value delivered:** the smallest slice that replaces the spreadsheet for a swimming term.
- **Deliverables:**
  - migration (`payments_fees.session_count`, `due_on`, `late_join_rule`; `payments_charge_generations.kind`, `fee_id`; `payments_charges.course_basis`);
  - the `activities.plannedSessionCount` read;
  - validators, the fee form's conditional fields, `loadCourseInputs`, the pure `planCourseCharges` and its rules, the `payments.course_charges.issue` command and route, and the "Issue course charges" action;
  - the daily course pass; `loadGenerationInputs` and `monthGenerated` exclude course fees and course rows; the season rollover skips course fees;
  - the charge label fields; the labels on `/club/payments`, `ChargesTable`, `ChargeRecord` and `lib/group-charges.ts`; the `enrolment.club.accept.feePeriod.course` key;
  - the `publicPrices` course fields and wording, shown until `valid_to`;
  - i18n in en and pl.
- **Independent slices / estimated commits:** (a) pure rules + unit tests; (b) entity/migration/validators; (c) `activities` read; (d) course issue command, route and job pass, monthly-path exclusions; (e) labels and public wording. About 5 commits.
- **Requirements closed:** REQ-CF01–REQ-CF04, REQ-CF05 (public page part), REQ-CF06, REQ-CF10, REQ-CF11 (fees and charges)
- **Tests:** TEST-CF01–TEST-CF05, TEST-CF09, TEST-CF10 (fee probes)
- **Validation:** `yarn generate`, `yarn verify`, `yarn test:integration:vereino --filter <ID>` for each new test
- **Exit gate:** J-CF01–J-CF03 (without the accept-sheet preview) pass on a local run in light and dark mode at 375 px; monthly fees unchanged.

### Phase 2 — the sign-up form and the accept sheet (E26)

- **Story:** #1490
- **Depends on:** Phase 1 exit gate
- **Outcome:** a parent sees the course price before applying; the coordinator sees what an accepted child will pay.
- **Why this order / value delivered:** the honest price at sign-up removes the most common parent question; it needs the course fee from phase 1.
- **Deliverables:**
  - the `payments.courseQuote` DI service;
  - the price line on the E26 group choice;
  - the course rule and amount in `AcceptSheet`;
  - i18n.
- **Independent slices / estimated commits:** (a) quote service; (b) form and sheet. 2 commits.
- **Requirements closed:** REQ-CF05 (sign-up part), REQ-CF03 (preview)
- **Tests:** TEST-CF06
- **Validation:** as phase 1
- **Exit gate:** J-CF03 step 3 passes in the browser in both locales.

### Phase 3 — instalments and the course overview

- **Story:** #1491
- **Depends on:** Phase 1 exit gate; Q-CF06 answered (owner, 2026-12-12)
- **Outcome:** a club splits a course into up to 12 instalments; the treasurer sees each course's state in one table.
- **Why this order / value delivered:** instalments lower the barrier for expensive courses; the overview replaces the reconciliation spreadsheet.
- **Deliverables:**
  - migration (`instalments`);
  - the instalment editor;
  - the instalment branch of the generator, including late-joiner spreading;
  - `GET /api/fees/{id}/course-overview` and its page;
  - isolation probes;
  - i18n.
- **Independent slices / estimated commits:** (a) rules + generator; (b) editor; (c) overview route + page. About 3 commits.
- **Requirements closed:** REQ-CF07, REQ-CF08; REQ-CF05 (the "or in {k} instalments" wording, landed separately with #1640)
- **Tests:** TEST-CF07, TEST-CF10 (overview probe); TEST-CF04 and TEST-CF06 (instalment wording, #1640)
- **Validation:** as phase 1
- **Exit gate:** J-CF04 passes; the overview passes its loading, empty, error, keyboard, dark mode and 375 px states.

### Phase 4 — leaving mid-course

- **Story:** #1492
- **Depends on:** Phase 3 exit gate (the overview hosts the settlement); Q-CF07–Q-CF10 answered (owner, 2026-12-12)
- **Outcome:** with the club's rule `unused_sessions`, each leaver gets a settlement proposal; the treasurer confirms, edits or waives it; cancellations and "to refund" follow.
- **Why this order / value delivered:** the rarest case and the only one that moves money back; it builds on every earlier piece.
- **Deliverables:**
  - migration (`course_leave_rule`, `payments_course_leaves`);
  - the `club-tables` entry and the departure/export contributors;
  - the subscriber and the daily re-check;
  - the confirm and waive commands with undo, and their routes;
  - the settings field, the settlement panel and the notification;
  - the new feature in `acl.ts`/`setup.ts`;
  - isolation probes and i18n.
- **Independent slices / estimated commits:** (a) rules + table; (b) subscriber + job; (c) commands + routes; (d) UI. About 4 commits.
- **Requirements closed:** REQ-CF09, REQ-CF11 (settlements)
- **Tests:** TEST-CF08, TEST-CF10 (leave probes)
- **Validation:** as phase 1
- **Exit gate:** J-CF05 passes with both rules; club export and deletion include the new table.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-CF01 | J-CF01, fee form | `payments_fees` columns, `/api/fees` | 1 | TEST-CF01, TEST-CF05 | AC-CF01 |
| REQ-CF02 | J-CF01 | generator course branch, unique index | 1 | TEST-CF01 | AC-CF01 |
| REQ-CF03 | J-CF03, accept sheet | pro rata rule, `courseQuote` | 1, 2 | TEST-CF02, TEST-CF06 | AC-CF02 |
| REQ-CF04 | J-CF02, `/club/payments` | charge `course` label fields | 1 | TEST-CF03 | AC-CF03 |
| REQ-CF05 | public page, E26 form | `publicPrices`, `courseQuote` | 1, 2 | TEST-CF04, TEST-CF06 | AC-CF04 |
| REQ-CF06 | conditions text | no reduction rule | 1 | TEST-CF01 (charge unchanged after a cancelled session) | AC-CF03 |
| REQ-CF07 | course overview | `/api/fees/{id}/course-overview` | 3 | TEST-CF07 | AC-CF05 |
| REQ-CF08 | J-CF04, instalment editor | `instalments`, `course-{i}` | 3 | TEST-CF07, TEST-CF05 | AC-CF05 |
| REQ-CF09 | J-CF05, settlement panel | `payments_course_leaves`, confirm/waive | 4 | TEST-CF08 | AC-CF06 |
| REQ-CF10 | monthly clubs | unchanged generator branches, discount `feePeriods` | 1 | TEST-CF09 | AC-CF07 |
| REQ-CF11 | all | scope, club-tables, isolation inventory | 1, 3, 4 | TEST-CF10 | AC-CF08 |

## Rollout, Migration, and Rollback

- Three additive migrations, one per phase that needs one (1, 3, 4). Each is generated with `yarn db:generate`, its SQL is reviewed for scope, and it is committed only after the owner's yes (Q-CF11). Phase 2 needs none.
- No feature flag. A club that creates no course fee sees only the new period choice. Rollback before any course fee exists is a code revert.
- After course fees exist, a revert of the code would leave fees with `period = 'course'`, which old code does not plan. Their already issued charges stay valid ordinary charges, because `source_type = 'fee'` and every payment path is unchanged. The migration's `down()` is never run in production (S14.6).
- The operator usage statistics (D-060) count charges and payments; course charges count with the others. Course-specific usage numbers would need a contributor change, which is not in scope.

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| A consumer of `period` or `period_label` assumes `YYYY-MM` or `one_off` (labels, filters, reminders, the payments invariants check, the CSV export, the coach group charges) | wrong label or a crash on course charges | grep all `ONE_OFF_PERIOD_LABEL` / `isBillingPeriod` / `period_label` uses in phase 1; TEST-CF09 and the label tests | low |
| Pro rata counts sessions that are later cancelled or moved | a late joiner pays slightly more or less than the final count | the amount is fixed at issue (as fee changes are); the treasurer can cancel and reissue by hand | accepted |
| Sessions beyond the 16-week horizon are not generated yet | sessions are undercounted for long terms | `activities.plannedSessionCount` expands the series rule up to the term end | low |
| Rounding of pro rata and instalment parts | parts not adding up to the amount | `floor` per part, the last part takes the remainder; unit tests on the pure rules | none |
| Two course issues at once | a duplicate charge | the plan skips existing course charges; the unique index is the last guard and the losing transaction rolls back only that course issue | none |
| A leaver's membership end is changed several times | several proposals | one `proposed` per (fee, person), older ones `superseded` | low |
| Treasurer confirms a refund, then the bank payment is reversed | refund larger than final payment | confirm re-checks paid amounts and versions; undo while no refund was recorded | low |
| The club changes the leave rule mid-term | parents told one rule get another | the rule applies to leaves after the change only; the settings page says so | accepted |

## Acceptance Criteria

- [x] **AC-CF01** — The Dev Academy treasurer creates a 15-session course fee for the swim group. One generation gives each of the participants one charge of 450.00 zł due on the set date, and a second run creates nothing. Evidence: TEST-CF01 (#1489).
- [x] **AC-CF02** — A child accepted with 10 of 15 sessions left is charged 300.00 zł by the next run with the default rule, or 450.00 zł with `full`. A child accepted with no sessions left is not charged. Evidence: TEST-CF02 (#1489); the accept sheet quote in TEST-CF06 (#1490).
- [x] **AC-CF03** — A guardian sees the course name, the sessions and the term on `/club/payments`, and pays by cash, transfer or Stripe. A missed or club-cancelled session leaves the charge unchanged. Evidence: TEST-CF03 (#1489); TEST-CF01 checks the charge after a cancelled session.
- [x] **AC-CF04** — The public group page and (phase 2) the sign-up form show "{price} for {N} sessions, {term}" in en and pl when prices are published. Evidence: TEST-CF04 (#1489) and TEST-CF06 (#1490), both extended with the "or in {k} instalments" wording in en and pl (#1640).
- [x] **AC-CF05** — (phase 3) A course of 3 instalments gives 3 charges per participant, and the course overview shows charged, paid and outstanding per participant. Evidence: TEST-CF07 (#1491); ISSUE-1512 for the instalment validation messages.
- [x] **AC-CF06** — (phase 4) With `unused_sessions`, ending a membership mid-course creates a proposal with the formula's values. Confirming cancels the open instalments and puts the excess on "to refund". With `none`, nothing is proposed. Evidence: TEST-CF08 (#1492).
- [x] **AC-CF07** — Monthly, one-off and per-session charges of a club are identical with and without the course feature. Evidence: TEST-CF09 (#1489, #1492).
- [x] **AC-CF08** — Club B never reads or changes club A's course fees, overviews or settlements (404). Club export and deletion include `payments_course_leaves`. Evidence: the course probes in `_fixtures/isolation/inventory/payments.json` run by `ISSUE-628-cross-club-isolation` (#1489, #1491, #1492); `payments_course_leaves` in `payments/lib/club-tables.ts` (#1492).
- [x] Every listed backend surface matches its recorded Open Mercato reference and uses the canonical shell/components, shared API helpers, semantic tokens, and complete loading, empty, error, conflict, keyboard, accessibility, responsive, light-mode, and dark-mode states. Evidence: the axe, 375 px and colour-scheme checks of TEST-CF03, TEST-CF04, TEST-CF06, TEST-CF07 and TEST-CF08; QA follow-ups #1513 and the manual QA fix of PR #1519.
- [x] Every affected API and UI path has self-contained integration coverage and the configured validation gate passes. Evidence: TEST-CF01–TEST-CF09, ISSUE-1512, ISSUE-1513 and the cross-club probes; `yarn verify` green on each phase PR and on #1640.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md`, `BACKWARD_COMPATIBILITY.md`, `.ai/guides/spec-delivery.md`, `om-spec-writing`; payments, groups, enrolment code read |
| Data models, APIs, events, UI, and tests are internally consistent | pass | traceability table |
| Every workflow completes end to end without a catch-all integration phase | pass | J-CF01–J-CF05 map to phases 1–4 |
| Platform-native reuse and extension points were chosen before custom code | pass | DD-CF01, DD-CF03, DD-CF07; reuse map |
| UI contracts identify references, canonical components, and theme/state coverage | pass | UI table |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | phases 1–4 |
| Blocking open questions resolved and Ask First items approved | pass | owner decisions on #1456, 2026-12-12: Q-CF01…Q-CF10 and Q-CF12 defaults accepted, Q-CF11 approved |

Verdict: `Ready for implementation — every open question answered and the Ask First item Q-CF11 approved by the owner on #1456 (2026-12-12)`.

## Open Questions

Each question had a **recommended default**, and the spec is written as if the default were accepted. On 2026-12-12 the owner accepted every default (Q-CF01…Q-CF10, Q-CF12) and gave the explicit yes to the Ask First item Q-CF11 on #1456.

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-CF01 | Is a course a fourth fee period on the existing fee, or a separate course record? | Władek Kuć | phases 1, 2, 3, 4 | **resolved 2026-12-12** — owner accepted the default (#1456): a fee period `course` on `payments_fees` (DD-CF01); no new record type |
| Q-CF02 | Where does the term come from: the fee's validity range, the group's season, or new course dates? | Władek Kuć | phase 1 | **resolved 2026-12-12** — owner accepted the default (#1456): the fee's `valid_from`/`valid_to`, required for a course (DD-CF02); class groups have no season |
| Q-CF03 | When is a single course payment due by default? | Władek Kuć | phase 1 | **resolved 2026-12-12** — owner accepted the default (#1456): the day before the term starts, editable per fee; late joiners due 7 days after their charge is issued |
| Q-CF04 | How is a late joiner charged? | Władek Kuć | phase 1 | **resolved 2026-12-12** — owner accepted the default (#1456): a participant on the roster at the term start pays the full price; a late joiner pays `price × sessionsLeft / sessionsInTerm` (planned, not cancelled sessions of the group, counted through a new `activities` read past the 16-week horizon), rounded to the grosz; per fee the club may choose the full price instead |
| Q-CF05 | Do missed sessions or sessions the club cancels reduce a course charge? | Władek Kuć | phase 1 | **resolved 2026-12-12** — owner accepted the default (#1456): no, never automatically; the treasurer may cancel and reissue a charge by hand; the public conditions say so |
| Q-CF06 | Instalments: how many, and who sets them? | Władek Kuć | phase 3 | **resolved 2026-12-12** — owner accepted the default (#1456): 2–12 per course fee, set by the treasurer (due date and amount each, summing to the price); the same for every participant; no instalments chosen by the parent |
| Q-CF07 | What is the default rule for a child leaving mid-course, and is it a club or a fee setting? | Władek Kuć | phase 4 | **resolved 2026-12-12** — owner accepted the default (#1456): a club setting, default `none` (no refund, open instalments stay due); option `unused_sessions` (DD-CF06) |
| Q-CF08 | With `unused_sessions`, does Vereino refund automatically? | Władek Kuć | phase 4 | **resolved 2026-12-12** — owner accepted the default (#1456): no; it proposes the settlement and the treasurer confirms, edits (with a reason) or waives it; money leaves through the existing refund paths (DD-CF05) |
| Q-CF09 | Does the sibling discount apply to course fees? | Władek Kuć | phase 1 | **resolved 2026-12-12** — owner accepted the default (#1456): only when the club's rule lists `course` in its fee periods (existing `conditions.feePeriods`); the default sibling rule stays monthly only (payments spec Q-006) |
| Q-CF10 | May a parent pay a course at sign-up (E26)? | Władek Kuć | no | **resolved 2026-12-12** — owner accepted the default (#1456): no; E26 keeps "no payment at sign-up", and the charge appears once the child is accepted and the next run issues it |
| Q-CF11 | **Ask First:** approve three additive migrations in `payments`: (1) `payments_fees.session_count`, `due_on`, `late_join_rule`, `payments_charge_generations.kind` and `fee_id`, `payments_charges.course_basis`; (2) `payments_fees.instalments`; (3) `payments_settings.course_leave_rule` and the new table `payments_course_leaves`. Also approve the widened contract values: fee `period` value `course`, charge `period_label` values `course`, `course-{i}` and `course-settlement`, generation `kind` `course`, the new optional response fields, the routes `POST /api/fees/{id}/course-charges`, `GET /api/fees/{id}/course-overview` and `POST /api/course-leaves/{id}/confirm` and `…/waive`, the feature `payments.course_leaves.manage`, the events `payments.course_leave.proposed`, `.confirmed` and `.waived` and the DI services `payments.courseQuote` and `activities.plannedSessionCount`. No new module, no new dependency, nothing existing removed or narrowed. | Władek Kuć | phases 1, 3, 4 | **approved** by the owner on #1456 (2026-12-12): the three additive migrations, the widened values, routes, feature, events and DI services as listed |
| Q-CF12 | Phase 4 (leaving mid-course: a new table, a subscriber, a feature, events and refund flow) can work without phases 1–3's later parts. Should it be its own spec? | Władek Kuć | phase 4 | **resolved 2026-12-12** — owner accepted the default (#1456): keep it in this spec as a separately built phase. The issue asks for one spec covering leavers, and phase 4 depends on the course charges and the overview. Split it only if the owner wants to decide on refunds later |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-11-vereino-course-fees-paid-upfront/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row), so parallel PRs never conflict here; `cat .ai/specs/changelog/2026-12-11-vereino-course-fees-paid-upfront/*.md` lists them in date order. Never add rows to this section.
