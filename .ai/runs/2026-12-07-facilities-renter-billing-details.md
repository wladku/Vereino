# Run: facilities phase 2 — renter billing details and the monthly billing list (#1244)

- **Trigger:** cezar run `c950df33-0f28-435d-9067-85b18a13ca87` (`vereino-issue`, label `cezar` added to #1244 on 2026-12-07); skill `om-auto-fix-issue` (feature route, spec already approved).
- **Spec / issue / branch:** `.ai/specs/implemented/2026-12-06-vereino-facility-season-rentals-and-renter-billing.md` phase 2 (REQ-SR06, REQ-SR07, TEST-SR08); #1244 (owner approval of the spec and the Ask First migrations on #1212, 2026-12-06); branch `feat/issue-1244-renter-billing-details`.

## Goal

Build phase 2 as the spec lists it: encrypted billing details on rentals (erased with the person, in the data export, cleared on a request that ends without a rental), the NIP checksum, the "Invoice details" sections, the prefill and billing list routes, the Billing list tab, the isolation inventory and TEST-SR08. Vereino issues no invoices.

## Steps

1. Duplicate guard: no earlier queued or running run for #1244 (a parallel run builds phase 1, #1243). Claimed #1244 (assignee, `in-progress`, `🤖` claim comment).
2. `@vereino/core`: `normalizePolishTaxId` (`tax-id.ts`) with 100 % unit tests.
3. `facilities` data: four columns on `Rental` (`billing_name`, `billing_address`, `billing_tax_id` encrypted; `needs_invoice`), the encryption map entries, `yarn db:generate` → `Migration20261207131430_facilities` (additive), plus `buildEncryptionMapBackfillSql` for the stored `facilities:rental` maps of existing tenants.
4. Pure logic `lib/billing.ts` (validation and merge, billed statuses, month window, `billingList` grouping, `billingListCsv` through `csvField`) and `billingDetailsAllowed` in `lib/place-scope.ts`, all unit-tested (100 %).
5. Commands: `facilities.rentals.create` and `.update` take the billing fields (club administrator only, 403 `scope_denied` for the attendant; 422 `billing_details_invalid` at the field; a correction may write them in every status, undo restores them); `submit_request` takes them from the guest; `reject`, `expire_requests` and the internal booking's supersession clear them.
6. Reads: the rental list carries the billing fields (cleared in `afterList` unless the caller is the club administrator); new `GET /api/facilities/renters/billing` (prefill; without a renter a 200/403 access probe) and `GET /api/facilities/reports/billing` (JSON and CSV).
7. Erasure (`person-erasure.ts`, the departure contributor's `erase`) and the data export row include the billing fields.
8. UI: `BillingFields` (collapsed section) in the slot dialog's rental body (with the prefill of a registered renter) and the public request dialog; an "Invoice details" group in the rental page's `CrudForm`; the Billing list tab (`/backend/facilities/reports/billing`, `BillingListReport`), en and pl catalogs.
9. Isolation inventory entries and seed billing details (`inventory/facilities.json`, `seed-facilities.ts`); TEST-N03 lists the new tab.
10. TEST-SR08 (API + UI at 375 px in pl and en).

## Decisions

- Billing details go on `facilities_rentals` only: phase 1 (#1243) is not merged, and the spec says the series table then gets them with phase 1.
- "Facility staff" in the spec's actor table is read as the club administrator: the attendant also holds `facilities.rentals.manage` (for their places), and the spec says the attendant never sees billing details, so the gate is the club-wide rental grant (`billingDetailsAllowed`), fail closed.
- The billing list's "needs an invoice" filter works per renter (the renter's latest details), so it is applied by `billingList`, not by the query.
- A rental's payment state follows the owner report: a charge counts when `paid`, a rental without a charge from the register (confirmed, done).
- The encryption map backfill is part of the approved additive migration: without it, existing tenants' stored maps would leave the new columns in plaintext.

## Commands and results

- `yarn workspace @vereino/core test`: 194 passed, coverage 100 %.
- `npx jest src/modules/facilities`: 279 passed; `lib/billing.ts` 100 % lines, branches, functions.
- `yarn typecheck`, `yarn typecheck:qa`, `yarn lint`, `yarn route-isolation:check` (389 routes, 819 probes, 0 problems): pass.
- `yarn test:integration:vereino --filter TEST-SR08`: first two runs failed in setup with `Error: [internal] no request row for the token` — so did TEST-035 — because the worktree's `packages/app/.env` sets `AUTH_SECRET` (lesson `local-env-auth-secret-breaks-token-hash-lookups`); with a shared `AUTH_TOKEN_SECRET` exported: 1 passed (again after the encryption map backfill was added to the migration: 1 passed).
- Older tests touched by the change, one id per run, all passed: TEST-N03 (new report tab), ISSUE-628 (isolation seed and inventory), TEST-035 (reject, expiry, supersession clear billing), TEST-R06 (correction and undo), TEST-L07 (anonymisation erase, 3 passed).
- `yarn verify`: first run failed at `typecheck:packages` (`src/tax-id.ts(13,77): error TS2532: Object is possibly 'undefined'.`); fixed without an uncovered branch; `yarn verify --from typecheck:packages`: all remaining steps passed (generate and typecheck had passed before).
- `yarn guard`: no blocking findings.

## Open problems / next steps

- Phase 1 (#1243) adds the billing columns to `facilities_rental_series` and the series name to the billing list; whichever PR merges second resolves the facilities snapshot and migration order.
