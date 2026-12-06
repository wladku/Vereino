# Run: issue #1195 — the sign-in code e-mail names the club (2026-12-05)

- **Goal and trigger:** cezar `vereino-issue` run (om-auto-fix-issue), queued by the `cezar` label on #1195 (found in manual QA of #1187). The second-factor code e-mail said only "Vereino", so a person signing in to two clubs could not tell the codes apart.
- **Issue / branch:** #1195, `fix/issue-1195-sign-in-code-names-club`. Route: `debugging` (direct fix, no spec); copy and template only, no migration, no new route.

## Steps

1. Duplicate guard: no other queued/running run for #1195. Claimed the issue (assignee, `in-progress`, `🤖` comment naming this run).
2. Root cause: `sendCodeEmail` in `foundation/services/second-factor/challenge.ts` used fixed keys `foundation.secondFactor.email.subject`/`intro` with no club parameter, although the sign-in already knows the club's tenant and organization.
3. Fix:
   - `codeEmailCopy` (pure, `foundation/lib/second-factor.ts`) builds the subject and the lines: with a club name it uses the new keys `foundation.secondFactor.email.clubSubject` / `clubIntro` (`{club}`), without one the unchanged Vereino keys; the code, expiry and "not you" lines are the same either way.
   - `sendCodeEmail` reads the club's public short name (`values.shortName`, as the member header shows it, #1152/#1161) through `club_core`'s optional `clubCoreSettings` DI service (`hasRegistration`, structural type, no import of `club_core`), in the sign-in's own tenant and organization. No service, no short name (e.g. the operator tenant) or a failed read (logged, never thrown) keeps the Vereino wording; the code still goes out.
   - `en.json` and `pl.json` (the only locales the module ships) gain the two keys.
4. Tests: unit tests for `codeEmailCopy` (club named; null/empty/blank → Vereino; unchanged code/expiry/ignore lines). New integration test `ISSUE-1195` reads the captured e-mail (`OM_TEST_EMAIL_CAPTURE_PATH`) of a club administrator's sign-in before and after the club gets a short name.

## Decisions

- Short name only, no fallback to the organization's full name: the issue asks for the public short name as the member header uses it, and a tenant without club settings (operator, library) must keep "Vereino".
- New keys instead of a `{club}` parameter on the old ones, so the Vereino wording stays exactly as before.

## Files changed

- `packages/app/src/modules/foundation/lib/second-factor.ts`, `lib/__tests__/second-factor.test.ts`
- `packages/app/src/modules/foundation/services/second-factor/challenge.ts`
- `packages/app/src/modules/foundation/i18n/en.json`, `i18n/pl.json`
- `packages/app/.ai/qa/tests/foundation/second-factor/ISSUE-1195-code-email-names-club.spec.ts`

## Commands and results

- `npx jest src/modules/foundation/lib/__tests__/second-factor.test.ts` — 26 passed
- `yarn test:integration:vereino --filter ISSUE-1195` — 1 passed (1.5m)
- `yarn verify` — first pass failed at `lint`: `second-factor.test.ts 96:42 error Invalid type "string | number" of template literal expression (@typescript-eslint/restrict-template-expressions)`; fixed with `String(value)`, `yarn verify --from lint` — all steps passed (generate … typecheck:qa passed in the first pass)
- `yarn guard` — no blocking findings
- Callers that read the code from the subject (`_fixtures/auth.ts` `capturedCodes`, `scripts/vereino-dev-mail.mjs`, `vereino-capacity-seed.mjs`) match `123 456` at the end of the subject, which both wordings keep.

## Open problems / next steps

- None. PR opened for review; the merge train merges it.
