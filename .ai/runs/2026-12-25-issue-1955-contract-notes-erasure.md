# Run: issue #1955 — anonymising a person leaves the free text on their contracts

- **Trigger**: cezar `vereino-issue` run `d8afd9d0-a2a5-4bef-9ac1-507c52e164ac` on the `cezar` label of #1955 (owner
  issue, from the security report since 2026-12-06, unit PR #1889).
- **Skill**: `om-auto-fix-issue` with the repo-local override.
- **Branch**: `fix/issue-1955-anonymise-free-text-leak`.

## Goal

After `people.persons.anonymize`, the person's contracts hold no free text about them, covered by a test of the
departure flow.

## Root cause

#1879 added the encrypted free-text `club_core_contracts.notes`, but `club_core`'s departure contributor
(`people.departure.club_core`) had no `erase`, so `eraseContributorData` never reached the contracts.

## Decisions

- **Only `notes` is cleared.** `terms` holds numbers and flags only (coach rates in grosz, a management agreement's
  payment days and auto-expiry; `parseContractTerms` in `club_core/lib/contracts.ts` drops anything else), so it never
  describes the person; it stays with kind, period and the signed PDF as a staff contract under retention schedule R14
  (the bookkeeping basis of the coach's payments).
- **Every contract of the person**, soft-deleted ones too: a departure removes a contract that would only start later
  (`deleted_at`), and its notes are still stored.
- `nativeUpdate` with the caller's EntityManager inside the anonymisation's transaction, as the other contributors do;
  the part reports `club_core_contracts` with the row count and the kept category `staff_contracts` (R14).
- **Sweep (the issue's second point)**: a read-only sweep of every person-linked free-text column found four more that
  no erase reaches and no retention row excludes: `activities_substitution_entries.reason`,
  `facilities_rentals.decision_reason`, `facilities_internal_bookings.purpose` / `cancel_reason`,
  `payments_cash_handovers.rejection_reason`. They belong to other modules and need decisions about retention (R1, R12),
  so they are listed on the PR for the owner instead of being changed here.

## Files changed

- `packages/app/src/modules/club_core/services/departure-contribution.ts` — `erase` and `CLUB_CORE_KEPT_ON_ERASURE`.
- `packages/app/.ai/qa/tests/club_core/ISSUE-1955-contract-notes-erasure.spec.ts` (new).
- `docs/compliance/retention.md` — R14 names the erasure.
- `.ai/lessons/person-data-in-a-module-needs-an-erase-part.md` — the recurrence and the same-PR rule.

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1955-contract-notes-erasure`: first runs failed on the test's own
  setup (`contract_terms_invalid` on `matchRate`, then `contract_overlap` between the two open-ended contracts, then a
  ciphertext comparison of `terms` that the departure re-encrypts with a new IV); after fixing the test: **1 passed
  (2.7m)**.
- Regression oracle: the same test with a no-op `erase` fails at the `notes: null` assertion (1 failed).
- `yarn lessons:check`: valid.
- `yarn verify`: `lint` failed first on minified Playwright report assets left in the ignored
  `packages/app/.ai/qa/test-results/` by the local integration runs (149 `react-hooks/rules-of-hooks` errors in
  `trace/*.js`); after deleting that folder `yarn verify --from lint`: **all 23 steps passed** (the first five passed in
  the first run).
- `yarn guard`: no blocking findings.

## Open problems / next steps

- The four columns of the sweep above (follow-up for the owner).
