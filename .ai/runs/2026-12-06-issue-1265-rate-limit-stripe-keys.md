# Run: issue #1265 — rate-limit saving the club's Stripe keys (2026-12-06)

- **Goal and trigger:** cezar `vereino-issue` run (om-auto-fix-issue) for #1265 (security report finding D-6 of PR #1149): `PUT /api/payments/stripe-keys` asks Stripe about the secret key on every call and had no limit of its own, so a treasurer or administrator session could use the instance as a Stripe key checker.
- **Spec:** none needed (bug fix, `direct`); the route belongs to the club payments spec REQ-012b (#1147).
- **Branch:** `fix/issue-1265-rate-limit-stripe-keys`.

## Steps

1. Duplicate guard: no other queued/running run for #1265. Claimed the issue (assignee, `in-progress`, claim comment).
2. Read the route, the catch-all limiter (`src/app/api/[...slug]/route.ts`) and the foundation limiter. Found that `metadata.rateLimit` is keyed only by client address, so a per-user limit has to be counted in the handler.
3. Route: `metadata.PUT.rateLimit` 30 per hour per address (`payments_stripe_keys_save`), plus 10 per hour per user (`payments_stripe_keys_save_user`, key `<tenantId>:<userId>` from the trusted session scope) counted through `enforceSessionlessLimits` before the command runs. Over the user limit the route answers 429 `stripe_keys_rate_limited` with the limiter's `Retry-After` headers. `GET` is unchanged. OpenAPI lists the 429.
4. Error code `stripe_keys_rate_limited` (429) in `lib/error-codes.ts` with en and pl messages. The form already shows the server's `error` text (`apiCallOrThrow` → `raiseCrudError`), so the form needed no change.
5. Integration test `ISSUE-1265` (opt-in test limiter): 10 counted saves, the 11th from the form shows the localized message and stores nothing, an API save with a key the runner's Stripe check would refuse gets 429 (not 422, so Stripe is not asked), GET still answers, and the treasurer of the same club is still checked (422 `stripe_account_unreachable`).
6. Lesson `rate-limits-need-proxy-depth-and-test-opt-in` extended with the per-user rule.

## Decisions

- Address limit looser than the user limit (30 vs 10 per hour) so a user sees the specific message first and a club office behind one address still works.
- One test case instead of two: the address counter is `global` in the runner and survives a Playwright retry; one attempt counts 13 saves, so a retry stays under 30.

## Failed approach

- First test run failed: `signedInStaff` after `signInBrowser` got 401, because the browser sign-in ends the administrator's API tokens (lesson `sign-in-browser-ends-the-api-token`). Fix: create the treasurer before the browser sign-in.

## Files changed

- `packages/app/src/modules/payments/api/stripe-keys/route.ts`
- `packages/app/src/modules/payments/lib/error-codes.ts`, `lib/__tests__/payments-rules.test.ts`
- `packages/app/src/modules/payments/i18n/en.json`, `i18n/pl.json`
- `packages/app/.ai/qa/tests/payments/ISSUE-1265-stripe-keys-rate-limit.spec.ts` (new)
- `.ai/lessons/rate-limits-need-proxy-depth-and-test-opt-in.md`
- `.ai/runs/2026-12-06-issue-1265-rate-limit-stripe-keys.md` (this log)

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1265` — first run: 1 failed (`POST /api/people/persons {"error":"Unauthorized"}`, Expected 201, Received 401); after the fix: 1 passed.
- `yarn test:integration:vereino --filter ISSUE-1147 --no-build` — 2 passed.
- `yarn test:integration:vereino --filter ISSUE-628 --no-build` (cross-club isolation inventory) — 1 passed.
- `yarn verify` — first run failed at `test`: `payments vocabularies › declares the error codes with their statuses` (the new `stripe_keys_rate_limited: 429` was missing from the expected table); after adding it, `yarn verify` — all 26 steps passed.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- None.
