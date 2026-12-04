# Run: issue #1113 — open tournaments phase 3, entry fees (E37-S04)

- **Goal and trigger:** cezar run `a38accb5` (workflow `vereino-issue`, re-queued after the phase 2 PR merged) for
  #1113: every accepted entry's fee becomes a `payments` charge; the organiser records cash and transfers; nothing is
  collected online (open tournaments spec phase 3, `.ai/specs/2026-12-02-vereino-open-tournaments-external-sign-up.md`).
- **Branch:** `feat/issue-1113-entry-fees` (the earlier stopped run `35462ebe` left a local-only branch
  `feat/issue-1113-entry-fees-charges` with its run log `2026-12-03-issue-1113-entry-fees-blocked.md`, carried into
  this branch).
- **Approvals checked before code:** `event_entry` source type and `recordSourcePayment` in `payments` — owner on
  #1080 (Q-OE06, 2026-12-03); tiers `standard` / `member` / `partner` — owner on #1080 (Q-OE07); additive migrations of
  the module — owner on #1075 (2026-12-02). Phase 2 (#1112) merged as `edc841bf` before this run claimed the issue.

## Steps

1. Duplicate guard: the only other run of #1113 (`35462ebe`) was `done`; claimed the issue (assignee, `in-progress`,
   `🤖` claim comment naming this run, worktree and branch).
2. `payments`: `CHARGE_SOURCE_TYPES` + `event_entry`; `SourceChargeInput` a union of `{ rental, owner_institution }`
   and `{ event_entry, club, payeeInstitutionId: null }`; `cancelForSource` / `rescheduleForSource` take either source;
   new `recordSourcePayment(em, { sourceType, sourceId, method, paidOn, today, recordedByUserId, recordedByPersonId },
   ctx)` — the whole remaining amount as one payment in the caller's transaction (reuses `cashRefusal`, the receipt
   numbering lock and `KP` numbers; cash is collected by the recording person, so the D-042 handover already takes it:
   `cashCustody` / `collectorHandovers` select by collector, never by payer).
3. `open_events`: fee columns (`fee_tier`, `fee_amount`, `fee_state`, `fee_paid_at`, `charge_id`, with check
   constraints) — migration `Migration20261203235357_open_events` generated offline with `yarn db:generate` (a rerun
   reports no changes), header added; pure rules in `lib/fees.ts` (`acceptedFee`, `confirmedTierProblem`,
   `closingCancelsCharge`, `feeStateOnClose`, `feeRecordable`, `feeCancellable`, `paidAfterClose`, `feeStateOfCharge`,
   `feePayerLabel`, `feeDueDate`, `formatFee`) with `lib/__tests__/fees.test.ts`; `services/fees.ts` declares the
   charge contract again (the `facilities` precedent) and creates / cancels charges.
4. Commands: `accept` takes `feeTier` (optional; the claim stands without it; 422 `fee_tier_invalid` for a team's
   `member`) and creates the charge in its transaction; `add` charges the claimed tier; the entrant's and the
   organiser's withdrawal close the fee (cancel until the deadline, BR-OE8); `cancel_for_event` and the daily job cancel
   unpaid charges and tell the organisers of paid ones (`open_events.paid_fee_after_cancel`); new
   `open_events.entries.record_fee` and `open_events.entries.cancel_fee`; `erase_entrant` reports `chargesKept`.
5. Routes `POST /api/open_events/entries/{id}/fee` and `POST /api/open_events/entries/{id}/fee/cancel` (with
   isolation probes); list/detail/status responses gain the fee; `feeState` list filter.
6. UI: accept sheet with the tier choice and the fee of each tier; fee section, "Paid in cash" / "Paid by transfer"
   sheets (day of payment) and "Cancel fee" on M-OE3; fee and fee state on list cards; "Paid fees of cancelled
   entries" block; fee line on the status page (P-OE4) and in the `accepted` e-mail. en/pl catalogs.
7. CLI `entrant-data` lists `charges` (and `chargesKept` after `--erase`) with the R1 note; READMEs of both modules,
   `docs/compliance/data-subject-requests.md`, the spec changelog file.
8. TEST-OE05 (`packages/app/.ai/qa/tests/open_events/TEST-OE05-entry-fees.spec.ts`).

## Decisions

- **Signature of `recordSourcePayment`.** The spec writes `recordSourcePayment(scope, { em, … })`; the method follows
  the existing contract style `(em, input, ctx)` and takes the club's `today` from the caller, which reads it before
  its transaction (#549: no second pooled connection inside the transaction). Scope still comes from `ctx` only.
- **The entrant's own withdrawal has no session.** `payments` derives the scope from the command context, so
  `open_events` passes a job context of the club the scoped token lookup already found (`chargeContext`).
- **BR-OE8 hand cancellation** needs an action the spec's route table does not list: added
  `POST /api/open_events/entries/{id}/fee/cancel` (organisers, BR-OE5; 409 `fee_not_due` unless the fee of a closed
  entry is still due). Recorded in the spec changelog file.
- **Accept keeps working without `feeTier`** (the entrant's claim stands), so phase 2 callers and tests are unchanged.
- **No new unique index for `event_entry` charges in `payments`**: the accept holds the entry's row lock and
  `createForSource` is idempotent per source; a `payments` migration was not needed.
- **`fee_state` is a cache.** A payment the treasurer reverses in `payments` is not mirrored back (follow-up candidate).

## Commands and results

- `yarn typecheck` — green.
- `npx jest src/modules/open_events/lib src/modules/payments/lib/__tests__/payments-rules.test.ts --coverage` — 74
  passed; `open_events/lib` 100 % lines, branches, functions.
- `yarn route-isolation:check` — `337 route(s), 747 probe(s), 0 problem(s)`.
- `yarn qa-texts:check` — `0 problem(s)`.
- `npx eslint` on the changed files — clean after flattening the tier radio label (`jsx-a11y/label-has-associated-control`).
- `yarn db:generate` — `open_events: generated Migration20261203235357_open_events.ts`; rerun `open_events: no changes`.
- `yarn test:integration:vereino --filter TEST-OE05` — `1 passed (1.6m)` on the first run.
- Regression of the touched phase 2 paths, `--no-build`: TEST-OE04 `1 passed`, TEST-OE03 `1 passed`, TEST-OE07 `1 passed`.
- `yarn verify` — first run failed at `typecheck:qa`: `TEST-OE05-entry-fees.spec.ts(92,20): error TS2322: Type '{ … kind: string; … }' is not assignable to type 'Category'` (the categories typed as `Category`); `yarn verify --from typecheck:qa` → `all 22 step(s) passed` (unit: 234 suites, 2808 tests).
- `yarn guard` — `No blocking findings.`

## Open problems / next steps

- Follow-up: refresh `fee_state` from `payments.chargeService.statusOf` when a treasurer reverses or records a payment
  on an `event_entry` charge directly in the ledger.
