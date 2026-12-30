# Run: issue #2122 — injection spot per charge on the member's payments page

- **Trigger**: Cezar run `8c50b333-5932-4fa7-879d-a7f273c69660` (workflow `vereino-issue`, label `cezar` on #2122), skill `om-auto-fix-issue`.
- **Issue**: #2122 (owner; "Owner decision (2026-12-30): approved for building, in chat, including the Ask First item"). **Branch**: `feat/issue-2122-injection-spot-per-charge`.
- **Route**: `umes` + `backend-ui` (a host spot on a Vereino-owned member page) + `module-data` (an additive read field); Axis 3 `direct` — the issue fixes the spot and its context, no schema or new route, so no spec.

## Steps

1. Duplicate guard: only this run for #2122. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. The charge has no group of its own: a fee charge (`sourceType: 'fee'`) names its fee in `sourceId`, and the fee names the group. `services/my-charges.ts` reads the fees of the listed charges (one extra query, scoped, deleted fees included) and adds `groupId` (null otherwise) to every item; `GET /api/payments/my-charges` declares it on `items` and `history` (additive field).
3. `payments/lib/charge-spot.ts`: `CLUB_PAYMENTS_CHARGE_SPOT = 'vereino:club:payments:charge'` and `chargeSpotContext(charge)` → `{ chargeId, groupId }`, nothing else. Unit tests at 100 %.
4. `payments/components/club/ChargeSpot.tsx`: the spot inside `ChargeSpotBoundary` (an error boundary: `InjectionSpot` has none, so a throwing widget would unmount the whole page) inside a wrapper with `empty:hidden`, so without a widget the card has no extra space.
5. `ClubPaymentsPage.tsx`: the spot on every card still to pay (under the label, outside it, so a tap on a widget does not toggle the checkbox; aligned with the text) and on every paid-history row.
6. Component test `payments/__tests__/charge-spot.test.tsx`: a registered widget gets exactly `{ chargeId, groupId }` once per charge (the platform's own `sharedState` aside); no widget → empty wrappers; a throwing widget → titles and the pay button still render.
7. TEST-C11 (M-08 at 375 px, both locales and colour schemes) now asserts `groupId` on open and paid fee charges and that every spot wrapper is empty and hidden.
8. Documented in `payments/README.md` and `BACKWARD_COMPATIBILITY.md` (§4, additive).

## Decisions

- One spot id for open cards and paid rows: the issue asks for a note next to a charge, and a paid charge is still a charge; the context says which charge it is.
- The error boundary lives in `payments`: no second consumer yet (AGENTS.md: move to `@vereino/ui` only on reuse).
- No new route, so no isolation inventory change; the field reads the caller's own charges' fees in the caller's scope.

## Commands and results

- `yarn jest src/modules/payments/__tests__/charge-spot.test.tsx src/modules/payments/lib/__tests__/charge-spot.test.ts --coverage=false` — first run failed: the platform adds `sharedState` to a widget's context (`toEqual` saw the extra key); the test now names the extra keys (only `sharedState`); 7/7 pass.
- `yarn verify` (1st) — `FAIL lint`: `'_shared' is assigned a value but never used`, `Async arrow function has no 'await' expression` (test) and `Unexpected console statement no-console` (`componentDidCatch` in `ChargeSpot.tsx`, removed: React reports the error itself). `yarn format` reformatted `ChargeSpot.tsx`. `yarn verify --from lint`: all 23 steps passed.
- `yarn test:integration:vereino --filter TEST-C11` — 1 passed (3.0 m): `groupId` on open and paid fee charges, every spot wrapper empty and hidden at 375 px in `en` and `pl`, light and dark, axe and no page overflow.

## Open problems / next steps

- None. `yarn verify` (final, full): all 28 steps passed. `yarn guard`: no blocking findings.
