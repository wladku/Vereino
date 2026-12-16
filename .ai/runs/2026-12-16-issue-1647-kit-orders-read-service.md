# Issue #1647 — generic read service for the delivered orders of a kit order campaign

- **Date:** 2026-12-16
- **Agent / tool:** Claude Code (Opus 5.5), `om-auto-fix-issue` with the repo-local override, cezar run `842b9376-a43e-45ef-8c18-e19bbb83d6f9`
- **Trigger:** cezar `vereino-issue` workflow on the `cezar` label of #1647
- **Spec / issue / branch:** `.ai/specs/2026-10-27-vereino-club-payments.md` (DD-30, REQ-032/033); #1647; `feat/issue-1647-kit-orders-read-service`
- **Status:** completed

## Goal

Add an additive, generic DI read service `payments.kitOrders` so an optional module can read the hand-over-ready orders of a kit campaign (member, paid, lines with sizes and print fields) without importing `payments` entities. The hand-over stays the command `payments.orders.hand_over`.

## Steps

1. Duplicate guard: two runs of #1647 queued; this run (created 23:03:09.398Z) was the earlier one, so it went on; the other (`ed61b996…`, 23:03:12.895Z) is the duplicate.
2. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming the run, worktree and branch).
3. Routed: `module-data` (payments), covered by the payments spec DD-30 (`reuse-spec`: a changelog file, no new spec). Ask First recorded on the issue (owner, 2026-12-10).
4. Pure mapping `payments/lib/kit-orders.ts` (input parsing, hand-over readiness, paid rule, line mapping) with unit tests at 100 % coverage.
5. Service `payments/services/kit-orders.ts` (`createKitOrders`, token `payments.kitOrders`), registered scoped in `payments/di.ts`.
6. Integration test `ISSUE-1647-kit-orders-read-service` with a probe process (`_fixtures/payments-kit-orders-probe/probe.mjs`), since the service has no route.
7. Contract row in `BACKWARD_COMPATIBILITY.md` §4, a row in the module README, a spec changelog file.

## Decisions

- **Line shape:** a line carries `size` for a single product and `components: [{ productId, productName, size }]` for a set (the stored `component_sizes`), plus `productId`. `printName`/`printNumber` live on the order in `payments`, so each line repeats them as the issue asks; `quantity` is always 1 (an order holds each product or set once). Additive to the issue's list; the meaning is kept.
- **Readiness:** campaign status in `HAND_OVER_STATUSES` (`delivered`, `completed`, the same list the hand-over command uses), order `submitted`, `handed_over_at` null. `handedOverAt` is therefore always null today; the field stays for a later filter.
- **Paid:** `remainingOf(amountDueOf(charge), paidTotal(payments))` = 0 with overpayments left out and no charge = nothing due — exactly what `payments.orders.hand_over` computes before `order_unpaid_confirm_required`.
- **Scope:** the caller passes its trusted scope as the first argument (like `payments.paidOnTime`); every query carries tenant + organization, so another club's campaign id finds nothing. Missing scope, a non-uuid id or an unsupported filter answer an empty list (fail closed, no database call).
- **Products** are read without a `deletedAt` filter so a product removed from the form later still names the lines ordered before.
- No route, so no isolation inventory entry; no new table, so no `club-tables.ts` change; no migration.

## Files changed

- `packages/app/src/modules/payments/lib/kit-orders.ts` (new), `lib/__tests__/kit-orders.test.ts` (new)
- `packages/app/src/modules/payments/services/kit-orders.ts` (new), `di.ts`, `README.md`
- `packages/app/.ai/qa/tests/_fixtures/payments-kit-orders-probe/probe.mjs` (new), `_fixtures/orders.ts` (`kitOrdersInProbe`)
- `packages/app/.ai/qa/tests/payments/ISSUE-1647-kit-orders-read-service.spec.ts` (new)
- `BACKWARD_COMPATIBILITY.md`, `.ai/specs/changelog/2026-10-27-vereino-club-payments/2026-12-16-issue-1647-kit-orders-read-service.md`

## Commands and results

- `npx jest src/modules/payments/lib/__tests__/kit-orders.test.ts --coverage` — 11 passed; `kit-orders.ts` 100 % statements, branches, functions, lines.
- `yarn generate` then `yarn typecheck` — clean.
- `yarn test:integration:vereino --filter ISSUE-1647` — 1 passed (2.3m).
- `yarn verify` — failed at `format:check` ("packages/app/.ai/qa/tests/_fixtures/orders.ts is not formatted (run yarn format)" and three more new files); after Prettier, `yarn verify --from format:check` — "all 21 step(s) passed".
- `yarn guard` — "No blocking findings."
- PR #1657 opened with `review`, `feature`, `skip-qa`, `priority-high`, `risk-medium`; claim released on #1647.

## Open problems

None. The duplicate run `ed61b996…` of #1647 should stop on its own duplicate guard.

## Next steps

Review of PR #1657; a consuming module (hand-out with the family's confirmation) can resolve `payments.kitOrders`.
