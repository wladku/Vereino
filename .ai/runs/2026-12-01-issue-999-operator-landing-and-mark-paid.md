# Run: issue #999 — operator landing, mark-paid tier error, localized operator invitation

- **Trigger:** Cezar run `0fe71f0a-44c3-4850-98ac-c6092acef0d8` (`vereino-issue`), skill `om-auto-fix-issue`.
- **Issue:** #999 (bug, priority-medium, risk-low), found in the manual QA of #996 (pilot register phase 1, #993).
- **Branch:** `fix/issue-999-operator-landing-and-mark-paid`.
- **Spec:** `.ai/specs/2026-12-01-vereino-pilot-register.md` (no spec change: a bug fix inside its contract; no migration, no new ACL).

## Goal

1. The operator's sign-in lands on Operator › Pilots instead of `/backend?notice=person-not-linked` and the broken club dashboard.
2. Mark as paid with an empty agreed tier shows a message on the tier field instead of the generic "could not save".
3. `pilot_register init-operator-scope --locale pl` e-mails a Polish invitation.

## Steps and decisions

1. Duplicate guard: no other queued/running run for #999. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. **Landing.** The `people.member-landing` interceptor rewrites only the platform default `/backend`. Added
   `pilot_register.operator-landing` on `POST /api/auth/login` with priority 5, so it runs before `people`'s (priority 0)
   and sets `/backend/operator/pilots` for a session of the configured operator tenant and organization
   (`VEREINO_OPERATOR_*`, environment only) whose user holds `pilot_register.view`; `people` then keeps that redirect.
   Club accounts and the superadmin never match the operator scope, so their landing is unchanged. The second-factor
   gate stores the intercepted redirect in its challenge marker, so the landing survives the e-mailed code.
   Pure rule in `lib/operator-landing.ts` (unit-tested), RBAC check in `services/operator-landing.ts`.
3. **Mark as paid.** `lib/dialog-fields.ts`: `missingFields` (tier required for mark-paid, reason for the others) and
   `invalidFields` (reads the zod issue paths the platform client copies onto the thrown error as `details`). The
   dialog marks the tier input `required`/`aria-required`, blocks the submit with a field message
   (`pilot_register.dialog.tierRequired`, `data-testid="pilot-dialog-tier-error"`, `aria-invalid`, `aria-describedby`)
   and maps a 400 on `agreedTierLabel` to the same message. The reason keeps its existing alert (TEST-PR04 asserts it).
4. **Invitation.** The platform's `auth.users.create` renders its invitation in the request locale; the CLI has none,
   so it came out English. `init-operator-scope` now creates the invited user through `createAccount` with
   `sendInviteEmail: false` and sends `sendAccountInvitation(..., locale, 'operator')`. `sendAccountInvitation` got an
   optional `variant` (`club` default, unchanged callers) with an operator copy (`foundation.account.operatorInvitation.*`,
   en + pl) that names no club — the club copy said "You are the administrator of {club}".
5. Tests: unit tests for both new `lib` files; TEST-PR04 extended — the operator signs in through the real `/login`
   form and lands on the register (no notice, no dashboard error), the empty-tier check sends no request, and a new
   case runs `init-operator-scope --locale pl` for a fresh e-mail and checks the captured Polish subject and title.

## Files changed

- `packages/app/src/modules/pilot_register/api/interceptors.ts` (new), `services/operator-landing.ts` (new),
  `lib/operator-landing.ts` (new), `lib/dialog-fields.ts` (new), `lib/__tests__/operator-landing.test.ts` (new),
  `lib/__tests__/dialog-fields.test.ts` (new), `components/PilotActionDialog.tsx`, `components/pilot-client.ts`,
  `services/operator-scope-init.ts`, `i18n/en.json`, `i18n/pl.json`
- `packages/app/src/modules/foundation/services/accounts.ts`, `index.ts`, `i18n/en.json`, `i18n/pl.json`
- `packages/app/.ai/qa/tests/pilot_register/TEST-PR04-operator-changes.spec.ts`, `_fixtures/pilot-register.ts`

## Commands and results

- `yarn workspace @vereino/app jest src/modules/pilot_register` — 8 suites, 52 tests passed.
- `yarn generate` — ok; `yarn typecheck` — ok.
- `yarn test:integration:vereino --filter TEST-PR04` — 2 passed (the operator flow incl. form sign-in landing and the
  empty-tier check; the new `init-operator-scope --locale pl` case).
- `yarn test:integration:vereino --filter TEST-PR02` — 1 passed (club administrators and superadmin still refused).
- `yarn test:integration:vereino --filter E09-S05` — 1 passed (club landing per role unchanged).
- `yarn guard` — no blocking findings.
- `yarn verify` — all 25 steps passed (unit tests 2604 passed, coverage 100 %).

## Open problems / next steps

- None. The lesson `invited-account-without-email-needs-direct-user-write` now records the CLI-locale rule.

## Re-sync with main (2026-12-02, PR #1013)

- Trigger: the branch conflicted with `main` again after #995 (pilot register reminders) and later merges.
- Merged `origin/main` (no rebase, no force-push). Conflicts only in `pilot_register/i18n/en.json` and `pl.json`:
  both sides added keys; kept `pilot_register.dialog.tierRequired` and the `pilot_register.email.*` keys of #995
  (catalogs stay sorted and valid).
- `yarn generate`, `yarn typecheck` — ok; `yarn verify` — all 25 steps passed.
- `yarn test:integration:vereino --filter TEST-PR04` — 2 passed; `--filter TEST-PR02` — 1 passed;
  `--filter E09-S05` — 1 passed.
