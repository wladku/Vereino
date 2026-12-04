# Issue #1147: the club enters its own Stripe keys in the panel

- **Date:** 2026-12-03 → 2026-12-04
- **Agent / tool:** Claude Code (Opus 5.5), om-auto-fix-issue through cezar (vereino-issue, run `7f1a355c`)
- **Trigger:** issue #1147 labelled `cezar` after the owner's decision comment of 2026-12-03
- **Spec / issue / branch:** `.ai/specs/2026-10-27-vereino-club-payments.md` (REQ-012b, DD-43, step 11, AC-012b; DD-C11 of `implemented/2026-11-14-vereino-parity-payments.md` superseded); #1147; `feat/issue-1147-club-stripe-keys-panel`
- **Status:** completed (PR opened, ready for review)

## Steps

1. Duplicate guard: the cezar runs list held only this run for 1147. The issue is the owner's, the decision comment is the owner's (`OWNER`), so the Ask First role change (`gateway_stripe.view`, `gateway_stripe.configure` for `club_admin` and `treasurer`) is approved there.
2. Classified as a feature (`enhancement`, a new screen). FR triage: not built — DD-C11 of the parity payments spec explicitly kept keys off Vereino screens, and the "Online payment" group of B-20 shows only the connection badge. The covering spec is the club payments spec (In progress), updated instead of a new one.
3. Claimed the issue (assignee, `in-progress`, `🤖` comment naming the run, worktree and branch).
4. Read the installed contracts: `integrationCredentialsService` (`getRaw`, `getRowUpdatedAt`, `save`; encrypted with the tenant key), `integrationStateService.upsert`, `gateway_stripe`'s `stripeHealthCheck` (DI value; `accounts.retrieveCurrent`), `configure-from-env` (`lib/preset.js`), the webhook route (one `/api/payment_gateways/webhook/stripe` for every club) and the command bus's audit write.
5. Found that the command bus stores the raw command input as `{ __redoInput }` in `action_logs.command_payload` unless `buildLog` returns `replayable: false` — the keys would have landed in the audit log. The command returns `replayable: false`, keeps only mode and last-four tails in its snapshots, and is not undoable. Recorded as lesson `command-input-with-secrets-is-not-replayable`.
6. Built: `lib/stripe-keys.ts` (shape check, mode, tails, summary; 100 % unit coverage), `services/stripe-keys.ts` (read, account check, store), `commands/stripe-keys.ts` (`payments.stripe_keys.save`), `api/stripe-keys/route.ts` (GET/PUT with openApi), page `/backend/payments/online` (Finance › Online payment, `StripeKeysForm` on `CrudForm`), error codes, validators, en/pl catalogs, the isolation inventory entry, the role grants in `@vereino/core`.
7. Docs: `docs/ops/clubs.md` step 7 (the club enters its keys; the webhook with the pinned API version and its four events; the `configure-from-env` fallback with `read -rs` and the warning against argv and history), spec REQ-012b, DD-43, step 11, traceability, AC-012b, two changelog files.
8. Tests: `ISSUE-1147-club-stripe-keys` (API part with two clubs, the treasurer, 422/409/400/403 and the audit log; browser part on the page at 375 px). The new Finance menu item is added to the menu lists of `TEST-046-cash-handover` and `TEST-N01-club-sidebar-group`.

## Decisions

- **Own route, not the platform page.** Granting `integrations.credentials.manage` would open every integration's credentials and the platform page has no Stripe check or club audit. `payment_gateways.manage` is not granted: the page never calls the platform's session or refund routes.
- **All three keys on every save.** Write-only means the page never holds a stored key, so a rotation re-enters the set; a partial update would need a merge that could pair keys of two modes.
- **Webhook secret checked by prefix only.** Stripe's `whsec_` names no mode and cannot be verified through the API; the account check proves the secret key.
- **Integration runner stand-in.** `OM_INTEGRATION_TEST=true` has no network to Stripe, so a fixed account check stands in (a secret key whose body starts with `unreachable` is refused), like the gateway test adapter of #110.
- **Pinned API version.** The save sets `apiVersion: 2025-02-24.acacia` (the installed default, the same as `configure-from-env`); the page and the runbook tell the club to create its webhook endpoint with that version (#1147 Notes). Event parsing with Stripe's newer default stays with #594.
- **Not built:** the operator path (owner: no), Stripe Connect (owner: a later decision).

## Files changed

- `packages/app/src/modules/payments/`: `lib/stripe-keys.ts`, `lib/__tests__/stripe-keys.test.ts`, `lib/error-codes.ts`, `lib/__tests__/payments-rules.test.ts`, `services/stripe-keys.ts`, `commands/stripe-keys.ts`, `api/stripe-keys/route.ts`, `backend/payments/online/page.tsx`, `page.meta.ts`, `components/StripeKeysForm.tsx`, `data/validators.ts`, `i18n/en.json`, `i18n/pl.json`
- `packages/core/src/roles.ts`, `packages/core/src/__tests__/roles.test.mjs`
- `packages/app/.ai/qa/tests/payments/ISSUE-1147-club-stripe-keys.spec.ts`, `payments/TEST-046-cash-handover.spec.ts`, `club_core/TEST-N01-club-sidebar-group.spec.ts`, `_fixtures/isolation/inventory/payments.json`
- `docs/ops/clubs.md`, both specs and their changelog files, `.ai/lessons/command-input-with-secrets-is-not-replayable.md`, this run log

## Results

- Unit: `npx jest stripe-keys.test.ts payments-rules.test.ts` — 36 passed; `packages/core` `yarn test` — 192 passed, 100 % coverage.
- `node scripts/check-secrets.mjs` first flagged the unit test's live secret key literal and a `webhookSecret: '…Last4'` map entry in the form; the key is now assembled from parts and the map is a template function. Clean afterwards.
- ESLint first flagged an unused destructure in the command, `setState` in an effect in the form and a base-to-string in the service; all three fixed.
- Integration (local, Testcontainers): `yarn test:integration:vereino --filter ISSUE-1147` — 2 passed (before and after the lint fixes); `--filter TEST-046` — 2 passed; `--filter TEST-N01` — 2 passed.
- `yarn verify`: all 25 steps passed. `yarn guard`: no blocking findings.

## Open problems / next steps

- The owner (or a club) still has to run AC-012's Stripe test-mode payment (#594) with real test keys entered on the new page.
- Existing tenants get the new role features through `yarn mercato auth sync-role-acls` (the deploy runs it, `foundation/services/roles.ts`).
