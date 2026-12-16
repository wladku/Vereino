# Vereino — facility season rentals and renter billing details (brief phase 5, follow-up)

**Date**: 2026-12-06
**Status**: Implemented — phase 1 (#1243, PR #1295), phase 2 (#1244, PR #1294) and follow-ups #1302 (PR #1305), #1313 (PR #1327), #1350 (PR #1371) on `main` (close-out #1644, 2026-12-16); spec story #1212; approved by the owner on #1212 (2026-12-06): Q-SR01…Q-SR12 resolved with their recommended defaults, Q-SR04 clarified (staff may turn an outside club's request into a series), Q-SR10 Ask First approved (the two additive migrations and the additive contract changes; no new module, no new dependency).

> Use `om-spec-writing` for every new application, multi-module feature, or other non-trivial business slice. Keep every section below; write `N/A — {reason}` when a section does not apply. Change the status to `Ready for implementation` only after every blocking open question is resolved and the traceability table covers every requirement.

## TLDR

Brief phase 5 is built. These specs cover it:

- `.ai/specs/implemented/2026-10-27-vereino-facilities.md` (close-out #452).
- `.ai/specs/implemented/2026-11-14-vereino-parity-facilities.md` (close-out #719).
- D-040, which adds the Day / Week / Month calendar.

Built so far:

- the facility calendar of a pitch or hall (B-23, M-11, P-04);
- the club's own time: sessions from `activities` series, internal bookings, closures and maintenance;
- one-off rentals by outside renters, entered by staff or requested online (R06: approval, 48 h hold);
- rates per 90-minute unit, the R05 cancellation rule and cancellation links;
- the optional charge through `payments.chargeService` (D-028).

This spec covers only what phase 5 still lacks for **outside renters**. Every leading booking tool has these two things; Vereino has neither:

1. **Season rentals (phase 1).** A regular renter, for example a company team every Tuesday 19:00–20:30 from September to June, is entered once as a **rental series**. The system expands the weekly pattern with the existing P-24 recurrence (`@vereino/core` `Recurrence`). Each date is checked against everything that already occupies the place, in one batched check. The series is saved as ordinary rentals that share a `series_id`. Every existing rule then applies per date unchanged: lifecycle, charge, payment deadline, R05 cancellation, cancellation link, closures and calendar display. The renter gets one e-mail per series instead of one per date. Staff can cancel the series from a chosen date onwards.
2. **Renter billing details and the billing list (phase 2, independent of phase 1).** Vereino does **not** issue invoices. A rental's payee is the facility owner (DD-19, `payee: 'owner_institution'`), and in Poland issuing a VAT invoice now means KSeF. Instead, a rental or series can carry the renter's billing details (name, address, tax id, "needs an invoice"). Staff, or the renter on the public form, enter them. A monthly **billing list** (CSV) gives whoever issues the documents what they need: rentals per renter, dates, amounts, payment state and billing details.

No new module and no new dependency. Both phases need additive migrations in `facilities`; the owner approved them (Q-SR10, 2026-12-06). The design uses only the fictional example club "Dev Academy" and its Orlik-type pitch (D-025).

## Problem Statement

- **Season rentals.** Regular renters (company teams, amateur leagues, other clubs' sections) rent the same slot every week for a season. Today staff enter each date as its own rental: about 40 entries for one renter's season, with one quote, one e-mail and one payment deadline each. Nothing links those rentals, so cancelling or moving the rest of a season means finding every one by hand. A coordinator cannot see "the Tuesday team's season" anywhere. Vendor pages of LemonBooking, Pitchbooking, YepBooking, BookingLab GovBook and ClubSpark all name recurring or block bookings for seasonal hirers as a core feature (Market reference below). The facility module is the product's differentiator against ProTrainUp, which lists "facilities and reservations" from its Club Pro plan (brief, benchmark row).
- **Billing details.** Renters that are firms need an invoice for the rental. The payee is the facility owner (the municipality or its sports centre). Vereino stores no billing name, address or tax id for a renter, so the club passes this data on by phone and e-mail. The owner report (B-28) shows money per zone, not per renter with billing details. Issuing invoices in Vereino is the wrong fix: the club is usually not the seller (DD-19), and since 2026 Polish VAT invoices go through KSeF (mandatory for all VAT payers from 2026-04-01, the smallest from 2027-01-01; B2C invoices are outside it). That would be an external integration with credentials and legal liability for a document the club does not issue.

Affected users: the club administrator and facility staff (`facilities.rentals.manage`), the facility attendant (reads the calendar), the renter (public request form, e-mails), and whoever issues documents for the owner (receives the billing list).

## Overview and Success Measures

- **Primary outcome:** a regular renter's season is entered in at most 3 minutes on a phone, with one form and one preview, instead of about 40 separate entries. The rest of a season is cancelled with one action.
- **Leading indicators:** the share of rentals with a `series_id` on the example club and the pilot club; how many series dates staff cancel within a week of saving the series (a high count means the conflict preview misses something); the number of billing-list exports per month.
- **Baseline:** unknown. The pilot club is not chosen yet (Q18), so the example club has no real renters. Measurement plan: once the pilot runs, count rentals per renter and month, and series versus one-off, from `facilities_rentals`.
- **Market / product reference:** vendor pages, agent-checked on 2026-12-06 and not yet re-checked by a human (same rule as the brief's benchmark table):
  - *LemonBooking*: you set the pattern once, it generates the season's calendar and invoices each hirer monthly, weekly, quarterly or per season.
  - *Pitchbooking*: block booking management and recurring payments.
  - *YepBooking*: recurring bookings for seasonal club bookings; you edit or delete single dates or the whole series.
  - *ClubSpark*: recurring bookings block courts from casual play.
  - *Skedda*: repeat bookings, approval rules per space and per day, invoices through accounting integrations (QuickBooks, Xero), never issued natively.
  - *LeagueApps Facilities*: external booking invoices and offline payments.
  - **Adopted:** set the pattern once; show every date's conflict before saving; one action for the whole series and still single dates for exceptions; per-date change.
  - **Rejected:** recurring online payment and native invoicing. N05 keeps online payment out; invoicing would put KSeF liability on a club that is not the seller. Skedda's model (billing data out, documents issued elsewhere) is the one adopted.

## Goals

- **REQ-SR01** — Staff with `facilities.rentals.manage` enter a season rental: place, renter, weekdays, start time, units, first and last date, optional excluded dates. Before saving they see every date with its result: free, or the existing reason it cannot be booked (the `RentalIssueCode`s of `services/rental-slot.ts`: outside opening hours, zone not bookable for the category, closure or maintenance, club session or internal booking, another rental, entry ban, missing rate; plus a start in the past). A date that collides with an online request still on hold (`pending_approval`, which does not occupy) is free but carries the warning `pending_request`. Only staff create a series (Q-SR04). Staff may turn an outside club's request into a series as the request asks: a phone call or e-mail, or a one-off online request (P-05) whose renter asks for the whole season. From the staff page of such a request, "Make a season series" opens the series form prefilled with the request's place, renter, weekday, start time and units (billing details too, once phase 2 is in); staff then decide the one-off request as usual (reject it, or keep it and exclude its date from the series).
- **REQ-SR02** — Saving a series creates one ordinary rental per free date in one transaction under the occupancy lock (DD-43). Staff choose either "skip the dates that cannot be booked" (they become exception dates of the series) or nothing is saved. Each rental is quoted with the rate valid on its own date (season and lighting), gets its own charge when `payments` provides `chargeService` (DD-19, unchanged), and gets its own payment and cancellation deadlines.
- **REQ-SR03** — Staff with `facilities.rentals.manage` (the club administrator for every place, the facility attendant for the places of their grant; owner decision on #1313) see a series: its pattern, renter, dates with status, total amount and amount still open. From the series they cancel every rental from a chosen date onwards. Each date follows the existing cancellation rule: `cancellationOutcome` against the date's stored `cancellation_deadline` (R05: by default 24 h before the start). The renter gets one e-mail listing the cancelled dates, not one per date.
- **REQ-SR04** — A single date of a series behaves like any rental: confirm, cancel, move, no-show, cancellation link. Moving or cancelling it detaches nothing. It stays in the series and shows its own status. The staff rental page names its series and links to it, in the panel and on the attendant's phone page `/club/facility/rentals/[id]` (#1313).
- **REQ-SR05** — The renter gets one confirmation e-mail for the whole series instead of one summary per date. It lists the dates with each date's cancellation link (DD-SR08), the amount per date and in total, the payee's account, the payment deadline rule and the cancellation rule, in the renter's language.
- **REQ-SR06** — A rental, a series and an online request may carry the renter's billing details: billing name, address, tax id (NIP, checksum-validated when given), and "needs an invoice". They are encrypted at rest, erased with the person and included in their data export. When staff pick a **registered** renter (an institution or person with `renter_id`) who rented before, the form is prefilled from that renter's last rental with billing details. An unregistered renter is never prefilled.
- **REQ-SR07** — Holders of `facilities.reports.view` download a monthly billing list (CSV, and a phone-readable list on the page). It shows, per renter (grouped by `renter_type` + `renter_id` for registered renters; each unregistered renter's rental, or series, is its own row): rentals in `confirmed`, `done`, `cancelled_late` or `no_show` (the amounts owed), the dates, amounts, payment state (charge state, or the rental register when `payments` is off), the series and the billing details. A filter limits it to renters that need an invoice.

## Non-goals

- Issuing invoices, receipts or KSeF documents (Q-SR07). Vereino hands over billing data only.
- Online payment for renters, recurring card payments and accounts for regular renters (N05; Q-SR02, Q-SR11).
- An online request for a whole series by the renter on the public page (Q-SR04). The public form stays one-off; a regular renter asks by phone, by e-mail or in a one-off request, and staff enter the series (REQ-SR01).
- Season discounts or package prices (Q-SR03).
- Editing a series' pattern in place. A changed pattern is "cancel from date X" plus a new series (DD-SR03).
- Series of internal bookings. The club's own regular time already comes from `activities` series, and matches and one-offs from internal bookings.
- Real club, person or pilot data. Examples use "Dev Academy" only.
- Changes to Q04 / R05 values. They stay the Orlik reference values until the pilot club's facility rules are known (Q-SR01).

## Proposed Solution

**Phase 1 — rental series.**

- New entity `facilities_rental_series` holds the pattern: the P-24 RRULE subset (`FREQ=WEEKLY`, `INTERVAL`, `BYDAY`, `UNTIL`, `EXDATE`), with a required end date. It also holds the start time, the units, the place, and a renter snapshot shaped like the rental's.
- The new command `facilities.rental_series.create` expands the pattern in the club's time zone (`occurrenceDates` + `zonedInstant`). It checks every date with a **batched assessor** (DD-SR09) and either refuses with the per-date issues or creates the rentals.
- The quote route `POST /api/facilities/rentals/quote` gets a series twin, `POST /api/facilities/rental-series/quote`, which answers 200 with the per-date list and writes nothing.
- Each created rental is an ordinary `facilities_rentals` row with the new nullable `series_id`. That keeps the calendar, the today view, the owner report, the rented-hours report, the lifecycle job, the charge contract and the cancellation links unchanged.
- The rental events (`facilities.rental.requested`, `facilities.rental.cancelled`) gain optional `seriesId` and `seriesBulk` payload fields (additive). The per-date summary and cancellation e-mail subscribers skip events with `seriesBulk`, and the series subscribers send one e-mail instead (DD-SR08).
- `facilities.rental_series.cancel_from` cancels the series' rentals on or after a date through the existing cancel rules and emits one series-level e-mail.

**Phase 2 — billing details and the billing list.**

- Four encrypted, nullable columns on `facilities_rentals` and `facilities_rental_series`.
- An optional "Invoice details" section on the staff rental and series forms and on the public request form (P-05).
- A new read `GET /api/facilities/reports/billing` (JSON list + CSV) next to the owner report, under `facilities.reports.view`.

This is the smallest platform-native answer:

- It reuses the shared recurrence primitive, the occupancy lock, the rental lifecycle, the charge contract, the CSV pattern of the owner report and the encryption map.
- It adds one table and five columns.
- It changes no existing route's behaviour.

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| **DD-SR01** A series is a parent record, and each date is a full `facilities_rentals` row linked by `series_id` | Every existing rule, report, job and screen already works on rentals. A date's own status, charge and cancellation link need no new code | Store only the pattern and expand it at read time (virtual occurrences) | Charges, deadlines, no-shows and cancellation links all need a row per date. Virtual rows would fork the calendar, reports and lifecycle job |
| **DD-SR02** Creation is all-or-nothing with explicit skips: the save carries the dates the staff accepted to skip, and any other issue found under the lock refuses the whole save (409 `rental_series_conflict` with the per-date list). An entry ban is a per-date issue like the others, not a separate refusal | No half-saved season. A slot taken between preview and save is not silently dropped | Save the free dates and report the rest afterwards | The renter would get a season with holes nobody agreed to |
| **DD-SR03** No in-place pattern edit: "change the season" = `cancel_from(date)` + a new series | The P-24 series-edit plan is built for sessions and their attendance. Rentals carry money, deadlines and cancellation fees, so a pattern edit needs a clear answer per date for what is free and what is late. Cancel + new series gives that answer with the existing R05 rule | Port the activities series-edit plan to rentals | More surface and more ways to forfeit a renter's money by accident. Can be added later without a schema change |
| **DD-SR04** One charge per date (the DD-19 contract unchanged); the billing list sums per renter and month | No change to the `payments` contract; a cancelled date cancels exactly its own charge | One charge per series or per month | Needs a new `payments` contract (a charge with several sources) and partial-cancellation rules. Deferred behind Q-SR06 |
| **DD-SR05** A series has a required end date, at most 300 days after its first date (about one Orlik season, September–June) | Rates and zones are seasonal (`facilities_rental_rates.season_*`, zone rules). An open-ended rental series would book dates whose rate does not exist yet | Open-ended series with rolling expansion (like `activities`) | Rentals need a price and a deadline at creation. Rolling expansion would create charges months later without anyone looking |
| **DD-SR06** Billing details are a snapshot on the rental and the series, prefilled from the renter's last rental, not a new renter-account record | N05 keeps "accounts for regular renters" out. Unregistered renters have no record to hang data on. A snapshot keeps what was billed | A billing profile on the `club_core` institution | Covers only institution renters, puts `facilities` data into `club_core`, and invites the renter accounts N05 excludes |
| **DD-SR07** Vereino issues no invoices; it exports the billing list | The payee is the owner (DD-19). KSeF issuing would be a new integration with credentials and legal liability (Ask First) | Issue invoices through a KSeF provider | See Problem Statement; Q-SR07 lets the owner reopen it |
| **DD-SR08** One e-mail per series action. `facilities.rental.requested` and `facilities.rental.cancelled` gain two optional payload fields (additive): `seriesId`, and `seriesBulk: true`, which only the series commands (`create`, `cancel_from`) set. `rental-summary-email` and `rental-cancelled-email` return early when `seriesBulk` is set. The series confirmation calls the existing `reissueCancelLink` (`services/rental-links.ts`) for each date and lists each date's link. A single date cancelled or moved later on its own still gets its usual e-mail, because its event has no `seriesBulk` | 40 e-mails for one season is spam; the per-date cancellation link (DD-R13) must survive | No suppression; or one series cancellation link | 40 mails per series; a series link needs a new token table and new public routes |
| **DD-SR09** A batched assessor: `assessRentalSlots(em, scope, slots[])` in `services/rental-slot.ts` reads occupancy, closures, zones, opening hours, rates, bans and the agreement **once for the window**, then a pure function in `lib/` (100 % unit-tested) judges each date. The existing `assessRentalSlot` becomes its one-slot case, and the start-in-the-past and place checks move inside it | The current `assessRentalSlot` runs about 7 queries per date, so ~1,000 queries for 150 dates under the occupancy lock | Loop `assessRentalSlot` per date | Holds the club's occupancy lock for seconds; two code paths for one rule set |
| **DD-SR10** The series status is derived on read (`active`: at least one date in `requested`/`confirmed` whose start is ahead; `cancelled`: the last action was `cancel_from` and nothing is left; `ended` otherwise), not stored | Date commands (single cancel, auto-expiry DD-R11, move, lifecycle) change the dates without touching the series; a stored status would go stale | A stored status updated by every date command | Couples every rental command to the series; a missed path leaves a wrong status |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Rental series | A renter's weekly pattern on one place between a first and a last date. Its dates are rentals with its `series_id` | `facilities_rental_series` | — |
| Series date | One rental of a series, with every rule of a one-off rental | `facilities_rentals` (`series_id` set) | as for rentals |
| Exception date | A date the pattern hits on which no rental is created (staff skipped it, or it is listed in `EXDATE`) | `facilities_rental_series.exdates` | — |
| Pattern | P-24 RRULE subset: `FREQ=WEEKLY`, `INTERVAL` 1–4, `BYDAY` non-empty, `UNTIL` required; no `COUNT` | `@vereino/core` `Recurrence` | 422 `rental_series_pattern_invalid` |
| Series length | `until` − first date ≤ 300 days; 1–150 dates after exceptions | — | 422 `rental_series_too_long` / `rental_series_empty` |
| Date check | Exactly the checks of a staff entry (`facilities.rentals.create`): opening hours (DD-41), zone and category, closures and maintenance, occupancy (sessions, internal bookings, rentals in `OCCUPYING_RENTAL_STATUSES`), entry bans, rate, place, start not in the past, units 1–4; plus the non-blocking warning `pending_request` for an overlapping `pending_approval` request | `assessRentalSlots` (DD-SR09) | the per-date `RentalIssueCode` |
| Series status | `active`, `ended` or `cancelled`, derived on read (DD-SR10); `cancel_from` records `cancelled_at` on the series | derived from the series' rentals + `cancelled_at` | — |
| Cancel from date | Every series rental with `starts_at` on or after the date (club zone) and status `requested` or `confirmed` (the only states with a cancel transition) is cancelled by `cancellationOutcome(now, cancellation_deadline)`: `cancelled_free` up to the stored deadline (R05 default 24 h before), `cancelled_late` after it. Its charge is cancelled or forfeited per DD-19 | `facilities.rental_series.cancel_from` | 409 `rental_series_nothing_to_cancel` when no date qualifies |
| Billing details | `billing_name` (≤ 200), `billing_address` (≤ 500), `billing_tax_id` (Polish NIP, 10 digits, checksum; or empty), `needs_invoice` boolean. All optional; `needs_invoice` = true requires name and address | rental / series snapshot | 422 `billing_details_invalid` with the field |
| Billing month | A rental counts in the month of its `starts_at` in the club's time zone | — | — |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Club administrator | preview, create, read and cancel series; enter and read billing details | own organization, every place (the club-wide `club_admin` grant) | `facilities.view` + `facilities.rentals.manage` |
| Facility attendant | preview, create, read and cancel the series of their places, as one-off rentals (owner decision on #1313, 2026-12-08); sees series dates on the calendar and Today like any rental (existing redaction); never billing details: the series read answers them empty, a save naming them answers 403 `scope_denied`; a series of another place answers 403 `scope_denied` and is missing from the list | places of their `facility_operator` grant | `facilities.view` + `facilities.rentals.manage` |
| Report reader (administrator, treasurer) | billing list JSON and CSV | own organization | `facilities.reports.view` |
| Renter (no account) | gets the series confirmation and cancellation e-mails; cancels one date through its existing link; enters billing details on the public one-off request form | the request's club only (D-024 slug lookup, unchanged) | none (sessionless, existing request route) |

Scope is derived as today: `tenantId` and `organizationId` come from the session (`ctx.auth`), never from the payload. The public request keeps the single D-024 lookup and narrows at once. No new system-scope read.

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Weekly pattern, expansion in the club zone | reuse | `@vereino/core` `Recurrence`, `occurrenceDates`, `zonedInstant` | import | P-24 is the shared primitive (foundation II) |
| Occupancy lock and checks | reuse + extend | `foundation` `lockOccupancy`; `facilities/services/rental-slot.ts` (`assessRentalSlot` → batched `assessRentalSlots`, DD-SR09) | public helper / service | one lock and one rule set for every occupancy write (DD-43) |
| Erasure, departure, data export | extend | `facilities/services/person-erasure.ts`, `departure-contribution.ts`, `data-export-contribution.ts` | existing contributors | series snapshots and billing details are personal data |
| Rental lifecycle, links, deadlines, reschedule flags | reuse | `facilities` | existing commands and job | dates are ordinary rentals (DD-SR01) |
| Rental charge | reuse | `payments.chargeService` (optional DI) | DD-19 contract, unchanged | DD-SR04 |
| Renter search and picker | reuse | `GET /api/facilities/renters` (DD-R07) | option source | same picker as the rental form |
| Payee and account | reuse | `club_core` place payee / `facility_management` contract (DD-R10) | DI service | the e-mail names the owner's account |
| E-mails | extend | `facilities/emails` | new templates `rental-series-confirmed`, `rental-series-cancelled` | renter language as for rentals |
| CSV export | reuse | owner report CSV pattern (`reports/owner`) | same helper | one export style |
| Series record, billing columns | app-own | `facilities` (no new module) | — | the module owns rentals |

## Architecture and Data Flow

```text
staff (B-24 Rentals → New season rental)
  -> POST /api/facilities/rental-series/quote   -> expand pattern -> assessRentalSlots (batched, read only)
  -> POST /api/facilities/rental-series         -> command facilities.rental_series.create
       lockOccupancy(org) -> assessRentalSlots again -> insert series + N rentals (+ N charges via chargeService)
       post-commit: afterCommit() of each charge; N x facilities.rental.requested {seriesId, seriesBulk};
                    facilities.rental_series.created -> one e-mail rental-series-confirmed (N cancel links)
  -> POST /api/facilities/rental-series/{id}/cancel-from -> command facilities.rental_series.cancel_from
       lockOccupancy(org) -> cancel each qualifying rental by cancellationOutcome -> cancelForSource per charge
       post-commit: N x facilities.rental.cancelled {seriesId, seriesBulk};
                    facilities.rental_series.cancelled -> one e-mail rental-series-cancelled
report reader -> GET /api/facilities/reports/billing?month=YYYY-MM[&needsInvoice=true][&format=csv]
```

- **Module boundaries:** everything stays in `facilities`. A series and its dates must change in one transaction, so they live in one module.
- **Extension points:** the B-24 Rentals page gets an action and a tab, the rental detail page a series card, the owner report page a "Billing list" tab. All are pages of `facilities` itself, not injections into installed pages.
- **Alternatives considered:** a series of internal bookings, or reusing `activities` series. Rejected because the club's own time is already modelled there, and rentals carry money that sessions do not.
- **Compatibility:** additive only. The rental read `GET /api/facilities/rentals` (`facilities.rentals.manage`) gains `seriesId` (nullable) and, in phase 2, the billing fields. The public request body gains optional fields. The rental events gain the optional payload fields `seriesId` and `seriesBulk` (DD-SR08), additive under `BACKWARD_COMPATIBILITY.md`; a consumer that ignores them sees the same events as today. Existing calls and responses keep their meaning (`BACKWARD_COMPATIBILITY.md`: additive response fields and optional input fields are non-breaking). The events `facilities.rental_series.created` and `facilities.rental_series.cancelled` are new.

## User Journeys

### Journey J-SR01 — Enter a regular renter's season on a phone

1. The administrator of Dev Academy opens Facilities → Rentals (B-24) and taps "New season rental".
2. They pick the pitch, the renter "FC Example Amateurs" (renter search), Tuesday, 19:00, 1 unit, 2027-09-07 to 2028-06-27.
3. They tap "Check dates". The list shows 43 dates: 40 free, one "closure: winter break" (2027-12-28), one "club session: U12 training" (2027-10-12) and one "rate missing" (2028-06-27, after the last rate's `valid_to`). A free date that overlaps an online request on hold shows the warning "request waiting for approval".
4. They accept skipping the three dates and tap "Save season". 40 rentals are created in `requested`, each with its own amount and deadlines. The renter gets one e-mail with the 40 dates, each date's cancellation link, the total and the payment rules, and no per-date summary e-mails.
5. **Failure:** another staff member books 2027-11-02 between steps 3 and 4. The save answers 409 `rental_series_conflict` naming that date. The form keeps its input and re-runs the check, and staff skip the date or cancel. Without `facilities.rentals.manage` the action is hidden and the API answers 403. Another club's place id answers 404.

### Journey J-SR02 — The renter stops halfway through the season

1. The renter phones on 2028-02-10. The administrator opens the series (from a rental's series card or the Series tab) and taps "Cancel from date", choosing 2028-02-15.
2. The confirmation shows how many dates are free and how many late (none late here, since every date is before its cancellation deadline). After confirming, 19 dates become `cancelled_free` and their open charges are cancelled. The renter gets one e-mail listing them. The series becomes `cancelled`.
3. **Failure:** a date whose charge is already paid is cancelled with the warning `charge_paid`, as for a one-off rental (refunds belong to `payments`, DD-42). Two staff members cancelling at once serialize on the occupancy lock; the second finds nothing left and gets 409 `rental_series_nothing_to_cancel`.

### Journey J-SR03 — The monthly billing list

1. In early March the administrator opens Facilities → Reports → Billing list, month 2028-02, filter "needs an invoice".
2. Each renter appears with their billing details, their February dates and amounts, the total, and the paid / open state. They tap "Download CSV" and send it to the sports centre's accounting.
3. **Failure:** a month with no rentals shows the empty state. A reader without `facilities.reports.view` does not see the tab, and the API answers 403.

## UI and Interaction Contracts

Closest references: the B-24 Rentals page (`backend/facilities/rentals/page.tsx`, a card list on a phone, DD-R16), the rental detail page (`backend/facilities/rentals/[id]/page.tsx`), the owner report (`backend/facilities/reports/owner/page.tsx`), the public request form (`frontend/p/...` P-05), and `.ai/guides/backend-ui.md`. Phone-first (D-029): every surface is usable at 375 px. Implementation invokes `om-backend-ui-design`.

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| `/backend/facilities/rentals` (action "New season rental", tab "Series") | start a series; list series (renter, place, pattern text, dates left, status) | `GET /api/facilities/rental-series` | B-24 Rentals | `Page`, `PageBody`, `DataTable` (cards on a phone as DD-R16) | loading, empty, error, permission denied | REQ-SR01, REQ-SR03 |
| `/backend/facilities/rentals/series/create` | series form + date preview + save | `POST …/rental-series/quote`, `POST …/rental-series` | rental create dialog (B-24), `CrudForm` | `CrudForm` (place, renter pickers, weekday chips, time, units, dates), preview list of `StatusBadge` rows | loading, validation, per-date issue, conflict (409 re-check), success | REQ-SR01, REQ-SR02, REQ-SR06 |
| `/backend/facilities/rentals/series/[id]` | pattern, renter, billing details, dates with status, totals; "Cancel from date" | `GET …/rental-series/{id}`, `POST …/{id}/cancel-from` | rental detail page | `Page`, sections, `DataTable` of dates, confirm dialog | loading, not found, error, conflict, permission denied | REQ-SR03, REQ-SR04 |
| `/backend/facilities/rentals/[id]` (series card) | name and link the series | `GET /api/facilities/rentals` (`seriesId`) | same page | existing card | — | REQ-SR04 |
| `/club/facility/rentals/[id]` (series card, attendant's phone; #1313) | name the series and link to `/club/facility/rentals/series/[id]` | `GET /api/facilities/rentals` (`seriesId`) | the panel's series card | `RentalRecord` `phone` variant | — | REQ-SR04 |
| `/club/facility/rentals/series/[id]` (attendant's phone; #1313) | pattern, renter and contact, dates with status (each opening its phone rental page), totals; "Cancel from date"; no billing details | `GET …/rental-series/{id}`, `POST …/{id}/cancel-from` | `/backend/facilities/rentals/series/[id]` | member frame + `RentalSeriesRecord` `phone` variant | loading, not found, permission denied (a series of another place), error, conflict | REQ-SR03, REQ-SR04 |
| `/backend/facilities/rentals/[id]` (action "Make a season series" on a one-off request, Q-SR04) | open the series form prefilled from the request (`/backend/facilities/rentals/series/create?fromRental=<id>`; prefill read through the existing rental read, no new route) | existing `GET` rental read | same page | existing action bar | hidden without `facilities.rentals.manage` (#1313) | REQ-SR01 |
| rental and series forms, P-05 public request ("Invoice details" section, collapsed) | enter billing details | existing create and request routes + new fields | P-05 form | `CrudForm` group / public form fields (Tailwind) | validation (NIP) | REQ-SR06 |
| `/backend/facilities/reports/owner` (tab "Billing list") | month picker, "needs an invoice" filter, list per renter, CSV | `GET …/reports/billing` | owner report | `DataTable`, export button | loading, empty, error, permission denied | REQ-SR07 |

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Administrator / facility staff | Facilities → Rentals (new tab "Series" on the B-24 page; Requests stays its own page) → Reports (owner report page gains a "Billing list" tab). The implementation greps `packages/app/.ai/qa/tests` for the B-24 and owner-report testids, menu hrefs and `pageTitleKey`s it touches (AGENTS.md rule) | none new | Rentals → New season rental → Check dates → Save (3 taps after the form) |
| Facility attendant (phone, D-029) | `/club/facility` → Rentals tab → a rental → its series card → the series page (#1313) | none new | a date of the season → Open the season rental → Cancel from date |

**D-029 exception (owner decision on #1313, 2026-12-08; revisit 2027-03-01):** the facility attendant works from the phone on `/club/facility` (D-029), where they read a series and cancel it from a date. Entering a new series ("New season rental", "Make a season series", the B-24 Series tab) stays in the `/backend` panel for the attendant too until the revisit date: the form with its date preview is the panel's, and the attendant reaches it by its address. The revisit decides whether `/club/facility` gets "New season rental".

| Surface / widget | Empty state guidance and action | Responsive behavior | Keyboard / focus behavior |
|---|---|---|---|
| Series tab | "No season rentals yet. A regular renter's season is entered once." + "New season rental" | cards on a phone, table from `md` | the action is reachable first; Enter opens a row |
| Date preview | "Check the dates to see which can be booked." | one card per date; the issue reason as text, not colour only | focus moves to the summary after "Check dates"; the result is announced through `aria-live` |
| Billing list | "No rentals owed in this month." | cards per renter on a phone | the month picker comes first in focus order |

### `/backend/facilities/rentals/series/create` — New season rental

```text
┌──────────────────────────────────────────────┐
│ New season rental                             │
│ Place [Pitch ▾]   Renter [search…]            │
│ Days [Mo][Tu✓][We][Th][Fr][Sa][Su] every [1]wk│
│ Start [19:00]  Units [1 ▾] (90 min each)      │
│ From [2027-09-07]  To [2028-06-27]            │
│ ▸ Invoice details (optional)                  │
│                       [Check dates]           │
├──────────────────────────────────────────────┤
│ 40 free · 3 cannot be booked · total 4 800 zł │
│ ✓ Tue 7 Sep 19:00–20:30   120 zł              │
│ ✕ Tue 12 Oct  club session: U12 training      │
│ ✕ Tue 28 Dec  closure: winter break           │
│ …                                             │
│ [ ] Skip the 3 dates that cannot be booked    │
│                         [Cancel] [Save season]│
└──────────────────────────────────────────────┘
```

- **Behavior:** "Save season" stays disabled until the dates are checked and every issue is either skipped or gone. Changing any field clears the preview. A 409 on save re-runs the check and keeps the input. Leaving with unsaved input asks for confirmation.
- **Responsive and accessibility:** weekday chips are toggle buttons with `aria-pressed`. Every issue is text plus an icon. The preview is a list with headings, so a screen reader announces the summary first.
- **Localization:** `facilities.rentalSeries.*` keys in `i18n/en.json` and `i18n/pl.json`. Dates and money use the club locale and currency.
- **Design-system and theming:** shared `StatusBadge` status variants (never `brand`), semantic tokens, checked in light and dark.

## Data Models

### `RentalSeries` / `facilities_rental_series` (new, phase 1)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `id` | UUID, required | primary key | no | immutable |
| `tenant_id` / `organization_id` | UUID, required | `(tenant_id, organization_id)`; `(organization_id, place_id, starts_on)` | no | trusted context only |
| `place_id` | UUID, required | — | no | a `club_core` place of the organization |
| `renter_type`, `renter_id?`, `renter_display_name`, `renter_category` | as on `facilities_rentals` | — | `renter_display_name` yes (as on rentals) | snapshot at creation |
| `contact_name?`, `contact_phone?`, `contact_email?`, `contact_locale?` | text | — | yes | snapshot; copied to each date |
| `recurrence_rule` | text, required | — | no | P-24 subset, `UNTIL` required |
| `exdates` | text, nullable | — | no | `EXDATE` line |
| `starts_on` / `ends_on` | date, required | — | no | `ends_on` = `UNTIL`; ≤ 300 days apart |
| `start_time` | text `HH:MM`, required | — | no | club wall time |
| `units` | smallint, required | — | no | 1–4 |
| `cancelled_at` | timestamp, nullable | — | no | set by `cancel_from` when nothing is left; status is derived (DD-SR10) |
| `billing_name?`, `billing_address?`, `billing_tax_id?` | text (phase 2) | — | yes | see REQ-SR06 |
| `needs_invoice` | boolean, default false (phase 2) | — | no | — |
| `notes?` | text | — | yes | — |
| `created_at` / `updated_at` / `deleted_at` | timestamps | `updated_at` optimistic lock | no | never hard-deleted by commands; deleted with the club (club tables list) |

### `facilities_rentals` (changed)

- Phase 1: `series_id` uuid nullable, index `(organization_id, series_id)`. No foreign key to another module (same module; a plain id, as the module does elsewhere).
- Phase 2: `billing_name`, `billing_address`, `billing_tax_id` (text, nullable, encrypted), `needs_invoice` boolean default false.

Other rules:

- `facilities_rental_series` joins `facilities/lib/club-tables.ts` in phase 1, so `club_core export-club` and `delete-club` cover it.
- The new encrypted columns join `facilities/encryption.ts`.
- Personal data: the series' renter and contact snapshot and the billing details (rental and series) join the existing person erasure (`person-erasure.ts`, `people.person.anonymized`), departure and data-export contributors, with tests. Billing details of an online request that ends `rejected`, `expired` or `superseded` are cleared by the command that moves it there (nothing was rented, nothing is billed).
- Both migrations are additive and generated with `yarn db:generate`. They were Ask First; the owner approved them (Q-SR10, 2026-12-06).

## API, Command, and Error Contracts

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| `POST` | `/api/facilities/rental-series/quote` | auth + `facilities.rentals.manage` | `{ placeId, renter…, weekdays[], interval, startTime, units, startsOn, endsOn, exdates[] }` | 200 `{ dates: [{ date, startsAt, endsAt, amount?, issues[] }], totals }` (writes nothing) | 400, 403, 404 (place of another club), 422 `rental_series_pattern_invalid` / `_too_long` / `_empty` | REQ-SR01 |
| `POST` | `/api/facilities/rental-series` → `facilities.rental_series.create` | same | quote input + `skipDates[]` + billing (phase 2) | 201 `{ id, rentalIds[] }`; event `facilities.rental_series.created` (ids only) | 409 `rental_series_conflict` `{ dates[] }` (any unskipped per-date issue, including an entry ban); 422 as above | REQ-SR02, REQ-SR05 |
| `GET` | `/api/facilities/renters/billing` | auth + `facilities.rentals.manage` | `renterType` (`institution`\|`person`), `renterId` (both or neither) | 200 `{ billing \| null, allowed }`: the billing details of that registered renter's latest rental with any (phase 2 prefill); without a renter, the forms' access probe, 200 `{ billing: null, allowed }` to every caller (`allowed` false for the facility attendant, so no 403 reaches a rental page's console) | 400, 403 (a renter named by a non-administrator); another club's renter id answers `{ billing: null }` like an unknown one | REQ-SR06 |
| `GET` | `/api/facilities/rental-series` | auth + `facilities.rentals.manage` | `page`, `pageSize`, `status` (derived, filtered in SQL through the series' rentals), `placeId` (no free-text search: the renter name is encrypted) | `{ items, total, page, pageSize, totalPages }` | 400, 403 | REQ-SR03 |
| `GET` | `/api/facilities/rental-series/{id}` | auth + `facilities.rentals.manage` | — | series + dates (status, amount, charge state) + totals + derived status | 404 | REQ-SR03, REQ-SR04 |
| `POST` | `/api/facilities/rental-series/{id}/cancel-from` → `facilities.rental_series.cancel_from` | auth + `facilities.rentals.manage` | `{ fromDate, reason? }` | 200 `{ cancelled: [{ rentalId, status }], warnings[] }`; event `facilities.rental_series.cancelled` | 404; 409 `rental_series_nothing_to_cancel` (serialized on the occupancy lock) | REQ-SR03 |
| `GET` | `/api/facilities/reports/billing` | auth + `facilities.reports.view` | `month=YYYY-MM`, `needsInvoice?`, `format=json\|csv` | `{ items: [{ renter, billing, rentals[], total, paid, open }], total… }` or CSV | 400, 403 | REQ-SR07 |
| existing | `POST /api/facilities/rentals`, `PUT …/{id}`, public `POST /api/facilities/public/{clubSlug}/places/{placeSlug}/requests` | unchanged | + optional billing fields (phase 2) | unchanged | + 422 `billing_details_invalid` | REQ-SR06 |

Contract notes:

- All new routes are custom guarded command routes with per-method `metadata` and `openApi`, like the existing rental routes.
- Error codes go in `facilities/lib/error-codes.ts`.
- Series commands are not undoable, the same as rental commands (forward-only statuses).
- Every new route gets cross-club probes in `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/facilities.json` (a club B series id answers 404).
- Idempotency: the create command runs under the occupancy lock and creates every date in the series' transaction. A retried request after a timeout whose first attempt committed finds every date taken and is refused with 409 `rental_series_conflict`; the form then shows the series already saved. No duplicate series arises.
- The billing CSV writes every field through the owner report's `csvField` (`lib/owner-report.ts`), which guards against spreadsheet formula injection.

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| `facilities.rental_series.created` | `facilities` (post-commit) | e-mail sender (`facilities` subscriber) | one series confirmation to the renter, if a contact e-mail exists | ids-only payload; the subscriber re-reads; a repeat sends at most one more e-mail (accepted, as for rentals) |
| `facilities.rental_series.cancelled` | `facilities` (post-commit) | same | one e-mail listing the cancelled dates | same |
| charge `afterCommit()` per date | `payments` (when registered) | `payments` | its own charge events | DD-19, unchanged |
| `facilities:rental-lifecycle` (existing, 15 min) | worker | — | unchanged; the series status is derived (DD-SR10), so no job writes it | — |

No new club job key, so `SWEEP_SCHEDULES` and `CLUB_JOBS` in `ISSUE-629` are unchanged. The per-date reschedule notices of closures (DD-R14) are unchanged.

## Security, Privacy, and Compliance

- **Authorization:** feature gates as above. Billing details appear only for `facilities.rentals.manage` (records) and `facilities.reports.view` (billing list), never to the attendant or the maintainer.
- **Tenant isolation:** every read and write filters by the session's tenant and organization. A place, renter or series of another club answers 404 (D-034 probes).
- **Sensitive data:** the billing name, address, tax id and contact data are encrypted at rest through `facilities/encryption.ts`. A natural person's tax id is personal data, so the billing list CSV is generated on demand and never stored. Audit logs record command ids, not the billing values. Erasure (`people.person.anonymized`), departure and data export cover the series snapshot and every billing field; billing details of a request that ends `rejected`, `expired` or `superseded` are cleared.
- **Abuse and failure modes:** a series is a write amplifier (up to 150 rentals). That is bounded by DD-SR05, by `facilities.rentals.manage`, and by one transaction under the occupancy lock, which serializes with other occupancy writes for the club. The public form gains only optional text fields under its existing rate limit.

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-SR01 | integration (API) | example club, pitch with opening hours, zones, a rate for half the season, a closure, a session series, an existing rental | quote a Tuesday series over the whole season; add a `pending_approval` request on one free date | per-date issues name the closure, session, rental, missing rate and opening hours; the request date is free with the warning `pending_request`; nothing written | REQ-SR01 |
| TEST-SR02 | integration (API) | same + `payments` charge service registered | create with `skipDates` = the issue dates | N rentals with `series_id`, amounts per date's rate, deadlines; N charges; exactly one e-mail (no per-date summary) holding N cancellation links; one link cancels its date; events emitted with `seriesBulk` | REQ-SR02, REQ-SR05 |
| TEST-SR03 | integration (API) | quote, then a one-off rental on a free date, then create | create | 409 `rental_series_conflict` naming that date; nothing created | REQ-SR02 |
| TEST-SR04 | integration (API) | a series with dates before and past their `cancellation_deadline`, one paid charge | cancel-from; then cancel-from again | statuses `cancelled_free` / `cancelled_late` by `cancellationOutcome`; `charge_paid` warning; one e-mail, no per-date cancellation e-mails; derived status `cancelled`; the second call answers 409 `rental_series_nothing_to_cancel` | REQ-SR03 |
| TEST-SR05 | integration (API) | a series | move one date; cancel one date by its link; run the lifecycle job past the last date | the date keeps `series_id` and gets its usual per-date e-mail; the series lists each status; the derived status turns `ended` | REQ-SR04 |
| TEST-SR06 | security | two clubs; staff without `facilities.rentals.manage`; the attendant of the series' place and of another place | quote/create/list/read/cancel-from with club B ids; the same by both attendants | 404 for club B ids; 403 without `facilities.rentals.manage`; the attendant of another place gets 403 `scope_denied` and an empty list; the attendant of the place lists, reads (billing details empty), quotes, saves (403 `scope_denied` with billing details) and cancels from a date (#1313); the attendant's calendar shows the series dates with the existing redaction | REQ-SR01–REQ-SR04, REQ-SR06 |
| TEST-SR07 | UI (phone 375 px, pl + en) | administrator | J-SR01 and J-SR02 in the browser | form, preview, 409 re-check, series page, cancel dialog; no console errors; axe clean | REQ-SR01–REQ-SR04 |
| TEST-SR09 | UI (phone 375 px, pl + en) | administrator's series with billing details; the attendant of its place | the attendant opens a date on `/club/facility/rentals/<id>`, follows the series card, opens a date, cancels from a date (#1313) | the series card and link on the phone page; the series page without billing details; dates open their phone rental pages; the last two dates `cancelled_free`; no console errors; axe clean; no overflow | REQ-SR03, REQ-SR04 |
| TEST-SR08 | integration (API + UI) | rentals in a month with and without billing details | staff enter billing details (invalid NIP, then valid); public request with "needs an invoice"; open the billing list; download CSV | 422 `billing_details_invalid`; values encrypted in the DB; prefill only for a registered renter; list and CSV grouped by registered renter, unregistered rentals as own rows; a `=cmd` billing name is neutralized in the CSV; filter works; after `people.person.anonymized` and a rejected request the billing details are cleared; the person's data export includes them | REQ-SR06, REQ-SR07 |

## Implementation Phases

### Phase 1 — Season rentals

- **Depends on:** nothing further: the spec, its migration (Q-SR10) and the defaults of Q-SR03…Q-SR06, Q-SR08 and Q-SR12 were approved by the owner on #1212 (2026-12-06).
- **Outcome:** staff enter, see and cancel a renter's season. Each date is an ordinary rental.
- **Why this order / value delivered:** the largest staff-time saving. Phase 2 does not need it.
- **Deliverables:**
  - the entity and migration `facilities_rental_series` + `facilities_rentals.series_id`, with club tables and encryption entries;
  - the batched assessor `assessRentalSlots` (DD-SR09): a window read in `services/rental-slot.ts`, a pure per-date judge in `lib/` with unit tests (100 %), and `assessRentalSlot` reduced to its one-slot case (the existing rental integration tests stay green);
  - the optional `seriesId` / `seriesBulk` event payload fields and the early return in `rental-summary-email` and `rental-cancelled-email`;
  - the series snapshot in the erasure, departure and data-export contributors;
  - commands `facilities.rental_series.create` and `cancel_from`, routes and OpenAPI;
  - two e-mail templates (en, pl);
  - pages: the Series tab, the create form (with the `fromRental` prefill, Q-SR04), the series page, the rental series card and the "Make a season series" action;
  - the isolation inventory and seed.
- **Independent slices / estimated commits:** (a) lib, pattern and check + unit tests; (b) entity, migration, commands, routes; (c) e-mails; (d) pages. About 4–6 commits.
- **Requirements closed:** REQ-SR01–REQ-SR05.
- **Tests:** TEST-SR01–TEST-SR07.
- **Validation:** `yarn generate`, `yarn verify`, `yarn test:integration:vereino --filter TEST-SR01` … one id per run.
- **Exit gate:** J-SR01 and J-SR02 pass on the example club in the browser at 375 px and on desktop, in pl and en, light and dark. The owner report and the rented-hours report still count series dates like one-off rentals.

### Phase 2 — Renter billing details and the billing list

- **Depends on:** nothing further: the spec, the Q-SR07 default and the migration (Q-SR10) were approved by the owner on #1212 (2026-12-06). Not on phase 1: if phase 2 ships first, the billing columns go on `facilities_rentals` only and phase 1 adds them to the series table.
- **Outcome:** billing details travel with rentals, and a monthly billing list replaces phone and e-mail hand-offs.
- **Why this order / value delivered:** second by value. It closes the "invoices" ask without KSeF. With phase 1 in place the list also names each rental's series.
- **Deliverables:**
  - migration of the billing columns on both tables, with encryption entries;
  - a NIP checksum in `@vereino/core` (pure, 100 % unit-tested) unless one already exists;
  - form sections on staff rental, series and P-05;
  - `GET /api/facilities/renters/billing` (prefill) and `GET /api/facilities/reports/billing` + CSV through `csvField`;
  - the billing fields in the erasure, departure and data-export contributors, and their clearing on a rejected, expired or superseded request;
  - the Billing list tab;
  - the isolation inventory entry.
- **Independent slices / estimated commits:** (a) core validation; (b) migration and command fields; (c) report route; (d) UI. About 3–4 commits.
- **Requirements closed:** REQ-SR06, REQ-SR07.
- **Tests:** TEST-SR08 (and TEST-SR06 extended).
- **Validation:** as Phase 1.
- **Exit gate:** J-SR03 passes in the browser in pl and en at 375 px. The CSV opens in a spreadsheet with correct Polish characters (UTF-8, built like `ownerReportCsv`).

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-SR01 | J-SR01, series create | `POST …/rental-series/quote` | Phase 1 | TEST-SR01, TEST-SR06, TEST-SR07 | AC-SR01 |
| REQ-SR02 | J-SR01, series create | `facilities.rental_series.create`, `facilities_rental_series`, `series_id` | Phase 1 | TEST-SR02, TEST-SR03 | AC-SR02 |
| REQ-SR03 | J-SR02, series page (panel and phone) | `GET …/rental-series[/{id}]`, `cancel_from`, event | Phase 1, #1313 | TEST-SR04, TEST-SR06, TEST-SR07, TEST-SR09 | AC-SR03 |
| REQ-SR04 | rental page series card (panel and phone) | `seriesId` on rental reads | Phase 1, #1313 | TEST-SR05, TEST-SR09 | AC-SR04 |
| REQ-SR05 | series confirmation e-mail | `facilities.rental_series.created` | Phase 1 | TEST-SR02 | AC-SR05 |
| REQ-SR06 | forms, P-05 | billing columns, `billing_details_invalid` | Phase 2 | TEST-SR08, TEST-SR06 | AC-SR06 |
| REQ-SR07 | J-SR03, billing list | `GET …/reports/billing` | Phase 2 | TEST-SR08 | AC-SR07 |

## Rollout, Migration, and Rollback

- Migrations: two additive migrations (phase 1, phase 2), generated with `yarn db:generate` and reviewed for scope. Never applied against a dev or real database by an agent. The owner approved both on #1212 (2026-12-06, Q-SR10); the reviewed SQL is still shown in each phase PR.
- No feature flag. The new action is visible only with `facilities.rentals.manage`, and the clubs that do not rent see no change.
- Rollback: the code rolls back by revert. The tables and columns stay (nullable, additive), and existing series dates remain valid one-off rentals with a dangling `series_id` that no screen reads after a revert.
- Data: no backfill. Existing rentals stay without a series.

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| A long transaction for 150 dates holds the club's occupancy lock | other occupancy writes for the club wait | DD-SR05 caps dates; DD-SR09 reads the window once instead of ~7 queries per date; TEST-SR02 records the create's duration | brief waits for the same club only |
| A series takes a slot an online request is holding (`pending_approval` does not occupy) | the request's later approval fails with a conflict | the preview warns `pending_request`; staff decide before saving | staff may still override |
| The club's own season plan arrives after renters booked its slots | club sessions collide with rented dates | existing behaviour: a session series edit flags the collision (`needs_reschedule`); Q-SR12 decided no extra gate (first come, first served) | depends on the club's process |
| One charge per date gives the renter many payment lines | renter confusion | the confirmation lists one total; the billing list sums per month; Q-SR06 can move to a monthly charge later | accepted for 1.0 |
| Billing data is personal data | privacy | encrypted columns, feature-gated reads, CSV never stored | data in the downloaded CSV is the reader's responsibility |
| Rate missing for part of the season | some dates cannot be booked | the preview names `rental_rate_missing`; staff add the rate first | none |

## Acceptance Criteria

- [x] **AC-SR01** — On the example club, a season preview of 40 Tuesday dates lists each date with free or its exact existing issue code, and writes nothing. — PR #1295, `facilities/TEST-SR01-season-quote.spec.ts`
- [x] **AC-SR02** — Saving with the issue dates skipped creates exactly the free dates as rentals with one `series_id`, per-date amounts and deadlines, and charges when `payments` is on. A date taken in between refuses the whole save with 409. — PR #1295, `facilities/TEST-SR02-season-create.spec.ts`, `facilities/TEST-SR03-season-conflict.spec.ts`
- [x] **AC-SR03** — "Cancel from date" cancels every `requested` or `confirmed` date on or after the chosen date by `cancellationOutcome` against its stored deadline (free / late), cancels or forfeits charges per DD-19, sends one e-mail, and sets the series status. — PR #1295, `facilities/TEST-SR04-season-cancel-from.spec.ts`; the attendant on the phone PR #1327 (`facilities/TEST-SR09-season-attendant-phone.spec.ts`)
- [x] **AC-SR04** — A series date can be confirmed, moved, cancelled by its link and marked no-show like a one-off rental, and still appears in its series. — PR #1295, `facilities/TEST-SR05-season-dates.spec.ts`; PR #1327 (`facilities/TEST-SR09-season-attendant-phone.spec.ts`)
- [x] **AC-SR05** — The renter receives one confirmation e-mail per series and no per-date summaries, in their language, with dates, amounts, total, payee account and rules. — PR #1295, `facilities/TEST-SR02-season-create.spec.ts` (one e-mail in the club's language, no per-date summary)
- [x] **AC-SR06** — Billing details are optional, validated (NIP checksum), encrypted at rest, prefilled only for a registered renter, hidden from the attendant, erased with the person, included in their data export, and cleared on a request that ends without a rental. — PR #1294 (rentals), PR #1295 (series columns, erasure, export), `facilities/TEST-SR08-billing-details-and-list.spec.ts`, `facilities/TEST-SR06-season-security.spec.ts`
- [x] **AC-SR07** — The billing list for a month shows each renter's owed rentals, totals, payment state and billing details, filters by "needs an invoice", and downloads as CSV. — PR #1294, PR #1305 (series named), PR #1371 (series link only for staff who can open it), `facilities/TEST-SR08-billing-details-and-list.spec.ts`
- [x] Every listed backend surface matches its recorded Open Mercato reference and uses the canonical shell/components, shared API helpers, semantic tokens, and complete loading, empty, error, conflict, keyboard, accessibility, responsive, light-mode, and dark-mode states. — `facilities/TEST-SR07-season-ui.spec.ts` and `facilities/TEST-SR09-season-attendant-phone.spec.ts` (375 px, pl and en, axe, no overflow), the billing tab in `facilities/TEST-SR08-billing-details-and-list.spec.ts` (cards below `md`, #1309)
- [x] Every affected API and UI path has self-contained integration coverage and the configured validation gate passes. — TEST-SR01…TEST-SR09 on `main`; the series and billing routes in `_fixtures/isolation/inventory/facilities.json` (`foundation/ISSUE-628-cross-club-isolation.spec.ts`)

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md`, `.ai/guides/spec-delivery.md`, the facilities and parity specs, `BACKWARD_COMPATIBILITY.md` rule for additive fields |
| Data models, APIs, events, UI, and tests are internally consistent | pass | traceability table |
| Every workflow completes end to end without a catch-all integration phase | pass | J-SR01…J-SR03 map to Phase 1 and Phase 2 |
| Platform-native reuse and extension points were chosen before custom code | pass | Reuse map: P-24, DD-43, DD-19, renter search, CSV pattern |
| UI contracts identify references, canonical components, and theme/state coverage | pass | UI table and mockup |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | Implementation Phases |

Verdict: `Implemented — approved by the owner on #1212 (2026-12-06): every Open Question resolved, migrations approved (Q-SR10); phases 1 and 2 on main (close-out #1644)`.

## Open Questions

All questions were resolved by the owner's decision on #1212 (2026-12-06): every recommended default accepted, Q-SR04 clarified, Q-SR10 approved.

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-SR01 | Facility rules (brief Q04, spec Q-008): the pilot club's opening hours, zones, rates, payment deadline and season start. Do series wait for them? | the pilot club's accountable person (Q18 open) | no | **Recommended:** no. Build on the Orlik reference values already configured (R05, D30). Series use whatever rates and zones the club enters. **Accepted** by the owner on #1212 (2026-12-06) |
| Q-SR02 | Online payment for renters (N05): change it for series? | Władek Kuć | no | **Recommended:** no. N05 stays; payment is a transfer to the owner's account. **Accepted** by the owner on #1212 (2026-12-06) |
| Q-SR03 | Pricing: a season discount or package price for a series? | Władek Kuć | phase 1 | **Recommended:** no discount. Each date is priced by the rate valid on that date (the owner's regulations set rates, not the club). **Accepted** by the owner on #1212 (2026-12-06) |
| Q-SR04 | Who may book a series: staff only, or also the renter online from the public page? | Władek Kuć | phase 1 | **Recommended:** staff with `facilities.rentals.manage` only. A public series request would hold up to 150 slots for 48 h each under R06; the renter phones or e-mails. **Accepted with a clarification** on #1212 (2026-12-06): only staff with `facilities.rentals.manage` create a series, and staff may turn an outside club's request (for example a one-off booking request) into a recurring series as the request asks (REQ-SR01, "Make a season series"). No public form to request a series |
| Q-SR05 | Cancellations: is cancelling the rest of a season per date by R05 (free > 24 h, late otherwise) enough, or does a season carry its own notice period or fee? | Władek Kuć (rules towards the owner: pilot club, Q04) | phase 1 | **Recommended:** per date by R05, no season-level fee. **Accepted** by the owner on #1212 (2026-12-06) |
| Q-SR06 | Payment for a series: one charge per date (DD-19 unchanged) or one per month? | Władek Kuć | phase 1 | **Recommended:** one per date. A monthly charge needs a new `payments` contract; the billing list gives the monthly sum. **Accepted** by the owner on #1212 (2026-12-06) |
| Q-SR07 | Invoices: should Vereino issue invoices or receipts for rentals (KSeF), or only hand over billing details and a billing list? | Władek Kuć | phase 2 | **Recommended:** hand over only (DD-SR07). The payee is the owner, and issuing would be a KSeF integration (Ask First). **Accepted** by the owner on #1212 (2026-12-06) |
| Q-SR08 | Maximum series length? | Władek Kuć | phase 1 | **Recommended:** 300 days and 150 dates, one Orlik season (DD-SR05). **Accepted** by the owner on #1212 (2026-12-06) |
| Q-SR09 | One spec for two independently deployable capabilities (series; billing), or two specs? | Władek Kuć | no | **Recommended:** one spec with two phases that do not depend on each other (either may ship first). Both answer the same renter ask of #1212. **Accepted** by the owner on #1212 (2026-12-06) |
| Q-SR10 | **Ask First:** approve the additive migrations: phase 1 `facilities_rental_series` + `facilities_rentals.series_id`; phase 2 the billing columns on both tables. Also listed for the same yes: the additive contract changes (new routes, `seriesId` / `seriesBulk` on two rental events, optional billing fields on the public request body; non-breaking under `BACKWARD_COMPATIBILITY.md`). No new module, no new dependency | Władek Kuć | phases 1, 2 | **Approved** by the owner on #1212 (2026-12-06): both additive migrations and the additive contract changes may be built; no new module, no new dependency |
| Q-SR11 | Accounts for regular renters (N05, second part): reopen? | Władek Kuć | no | **Recommended:** no. Billing details are a snapshot per rental (DD-SR06). **Accepted** by the owner on #1212 (2026-12-06) |
| Q-SR12 | Should the club's own season plan get first pick before renters' series are entered (for example series only after a "season open for renters" date per place)? | Władek Kuć | phase 1 | **Recommended:** no extra gate in 1.0. First come, first served, as for one-off rentals; collisions are flagged by the existing reschedule flag. **Accepted** by the owner on #1212 (2026-12-06) |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-06-vereino-facility-season-rentals-and-renter-billing/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row), so parallel PRs never conflict here; `cat .ai/specs/changelog/2026-12-06-vereino-facility-season-rentals-and-renter-billing/*.md` lists them in date order. Never add rows to this section; the first entry is `2026-12-06-initial-draft.md`.
