# Run: #1799 — payment reminder names the payers it cannot reach

- **Trigger:** cezar run `98a822a3-a2c6-4a62-8f30-17102f2209ce` (workflow `vereino-issue`, label `cezar`), skill
  `om-auto-fix-issue` with the repo-local override.
- **Issue / branch:** #1799 (owner `wladku`, `enhancement`, `priority-medium`, `risk-low`) /
  `feat/issue-1799-payment-reminder-unreachable-payers`.
- **Spec:** `.ai/specs/implemented/2026-10-27-vereino-club-payments.md` (REQ-033, M-18); changelog file
  `.ai/specs/changelog/2026-10-27-vereino-club-payments/2026-12-20-issue-1799-reminder-reach.md`.

## Goal

"Send reminder" on the coach's group payments page answered "Przypomnienie wysłano do płatników: 0" with no reason
when the payers had no e-mail address: the command e-mailed only, skipped payers without an address and returned only
the sent count.

## Decisions

- **Route:** direct (enhancement of an existing, implemented capability; the owner's issue states the change). No
  migration, no new dependency, no new route or method; the response gains fields only (additive, BC §"Prefer
  additive"), so no Ask First item.
- **Channels:** the coach's reminder now goes on the channels of the daily overdue reminder (#301, DD-C09): e-mail with an
  address, in-app (`payments.charge_overdue`, already the template's `notificationType`) with an account. The rule
  moved into `reminderChannels` (`payments/lib/group-charges.ts`), which the daily job now uses too. The payer is the
  charge's payer (a direct recipient), so the audience guardian expansion of `resolveMembers` does not apply; the same
  contact resolver is used.
- **Answer:** `sent`, `withoutEmail` (reached only in the app) and `unreachable` (neither); `recipients` kept for older
  clients (= `sent`). The audit context adds `withoutEmail` and `unreachable`.
- **Before sending:** `GET /api/payments/group-charges` adds `children[].unreachablePayerIds` (selected group only, one
  contact read); M-18 names those payers under the buttons and disables "Send reminder" when none of the payers can be
  reached (`reminderReachability`), with `aria-describedby` to the hint.
- **Toast:** "Reminder sent: N." or "Nobody got the reminder.", plus "Only in the app…: N." and "No e-mail address and no
  account: N — call them or tell them in person." (warning when someone was missed).

## Files changed

- `packages/app/src/modules/payments/lib/group-charges.ts` (+ `__tests__/group-charges.test.ts`): `reminderChannels`,
  `addReach`, `reminderReachability`.
- `packages/app/src/modules/payments/commands/group-charges.ts`: channels, reach, audit context.
- `packages/app/src/modules/payments/api/group-charges/remind/route.ts`, `api/group-charges/route.ts`: fields + OpenAPI.
- `packages/app/src/modules/payments/services/group-charges.ts`: `unreachablePayerIds`.
- `packages/app/src/modules/payments/services/overdue-reminders.ts`: uses `reminderChannels`.
- `packages/app/src/modules/payments/components/club/coach/CoachPaymentsPage.tsx`, `coach-client.ts`: hint, disabled
  state, toast.
- `packages/app/src/modules/payments/emails/templates.ts`: comment.
- `packages/app/src/modules/payments/i18n/en.json`, `pl.json`: `payments.coach.remind.done` replaced by `sent`, `nobody`,
  `inAppOnly`, `unreachable`, `hintSome`, `hintNobody`.
- `packages/app/.ai/qa/tests/payments/ISSUE-1799-payment-reminder-reach.spec.ts` (new), `TEST-045-coach-group-payments.spec.ts`
  (asserts the new fields).

## Commands and results

- `yarn workspace @vereino/app jest … lib/__tests__/group-charges.test.ts`: 31 passed.
- `yarn typecheck`: 0 (after `yarn generate`).
- `yarn test:integration:vereino --filter ISSUE-1799`: 1 passed (3.1m).
- `yarn test:integration:vereino --filter TEST-045 --no-build`: 1 passed (3.3m).
- `yarn verify`: first run failed at `secrets:check` (`group-charges.test.ts:213`, `:214` `[email]`: the unit test used
  a real-looking address); replaced with `payer@example.com`; `yarn verify --from secrets:check`: all 22 remaining
  steps passed (the earlier steps generate, typecheck, entity-tables, typecheck:packages, typecheck:qa and lint had
  passed in the first run; the fix changed only a string literal in a test).
- `yarn guard --base origin/main`: no blocking findings.

## Open problems / next steps

- None known. A payer with an account but no address (reached only in the app) is covered by unit tests only: an
  integration fixture for an account without an e-mail address does not exist.
