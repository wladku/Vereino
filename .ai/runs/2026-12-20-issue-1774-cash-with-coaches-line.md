# Run: "Cash with coaches: X — settle" on the order campaigns widget (#1774)

- **Goal and trigger:** cezar run `af8eefe0` (`om-auto-fix-issue`), issue #1774 (E57-S01, epic #1773, gap analysis
  P7, mockup item B-01): add the mockup's "Cash with coaches: X — settle" line to the administrator's "Order
  campaigns" dashboard widget, reusing the existing cash-custody read; no new table.
- **Branch:** `feat/issue-1774-cash-with-coaches-line`. Route: `direct` (small UI addition on an existing read; the
  mockup is the model, D-031; no contract, migration or dependency change).

## Steps

1. Duplicate guard: no other queued or running run of #1774. Claimed #1774 (assignee, `in-progress`, 🤖 comment).
2. Mockup `docs/ux-concept/mockups/app.ts` `kitDashboardWidget`: below the campaign list (also when the list is empty)
   `kit.kitDashboardWidget.cashHeld` "Cash with coaches:" + bold total + " — " + link `settle` to
   `/backend/payments/cash-custody`, shown only while the held total is above zero.
3. `PaymentsDashboardWidget.tsx`: new `CashWithCoachesLine` under the order campaigns body. It runs the platform
   feature check for `payments.cash.settle` first (the widget itself needs only `payments.orders.manage`, so a
   caller without the settle feature makes no custody read), then `GET /api/payments/cash-custody` with
   `OWN_FORBIDDEN_HEADERS` through `nullWhenForbidden` (the route also needs the club grant; no "Access denied"
   toast). A refusal, a failure or a zero total hides the line; the campaigns are never affected. Query key under
   `CASH_CUSTODY_QUERY_KEY`, with the dashboard's `refreshToken`.
4. i18n: `payments.dashboard.widgets.orderCampaigns.cashHeld` / `.settle` in `en` and `pl` (mockup wording).
5. Integration test `ISSUE-1774-cash-with-coaches-line.spec.ts`.

## Decisions

- Feature check before the read (AGENTS.md rule for reads a caller may be refused): the widget is offered with
  `payments.orders.manage`, the custody route needs `payments.cash.settle`.
- The line is hidden, not an error, when the read fails: it is a secondary hint on a widget about campaigns.
- No new route, no new table: the B-33 read already returns the total held by all collectors.

## Files changed

- `packages/app/src/modules/payments/components/PaymentsDashboardWidget.tsx`
- `packages/app/src/modules/payments/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/payments/ISSUE-1774-cash-with-coaches-line.spec.ts` (new)
- `.ai/runs/2026-12-20-issue-1774-cash-with-coaches-line.md` (this log)

## Commands and results

- `yarn generate`, `yarn typecheck`: passed.
- `yarn test:integration:vereino --filter ISSUE-1774` (first run): the UI part passed; then
  `Error: POST /api/people/persons {"error":"Unauthorized"}` when creating the second staff member — the browser
  sign-in had ended the administrator's API token (lesson `sign-in-browser-ends-the-api-token`). Fixed by taking a
  fresh token from the returned password.
- `yarn test:integration:vereino --filter ISSUE-1774` (second run): `1 passed (3.4m)`.
- `yarn verify` (full): `FAIL format:check` (the new test and the widget not formatted) → `yarn format`;
  `yarn verify --from format:check`: `FAIL glossary:check` — `"payments.dashboard.widgets.orderCampaigns.cashHeld"
  names the default words for people and lacks the variant(s) …__instruction, …__classes` → added the variants
  ("Cash with instructors:", pl "Gotówka u instruktorów:" / "Gotówka u prowadzących:");
  `yarn verify --from glossary:check`: `[verify] all 15 step(s) passed`.
- `yarn test:integration:vereino --filter TEST-C10` (the older test of this widget): `1 passed (3.2m)`.
- Final full `yarn verify`: see the PR body.

## Open problems / next steps

- None. Screenshots of the widget (1280 px pl/en, 375 px en) are attached to the PR.
