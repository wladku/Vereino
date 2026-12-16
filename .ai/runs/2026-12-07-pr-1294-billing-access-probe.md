# Run: PR #1294, fix the failing integration shard 8/9 (TEST-R13)

- **Trigger:** cezar `vereino-pr` run: the required check `integration (shard 8/9)` on PR #1294 (issue #1244) concluded FAILURE.
- **Spec:** `.ai/specs/implemented/2026-12-06-vereino-facility-season-rentals-and-renter-billing.md` (phase 2, REQ-SR06)
- **Branch:** `feat/issue-1244-renter-billing-details` (worked on a detached HEAD, pushed with `HEAD:` to the branch)

## Cause

CI run 47836537574, job `integration (shard 8/9)`: `TEST-R13-attendant-on-the-phone.spec.ts:312` failed on
`expect(consoleErrors).toEqual([])`. The console held eight copies of `Failed to load resource: the server responded with a
status of 403 (Forbidden)`. The PR's `useBillingAccess` (`facilities/components/billing-client.ts`) asks
`GET /api/facilities/renters/billing` whether to show the "Invoice details" section, on the rental record and in the
slot rental form. The route answered the facility attendant 403. `nullWhenForbidden` keeps the platform toast away, but the
browser still logs every 4xx resource load as a console error, and TEST-R13 signs in as an attendant and collects them.

## Fix

- The route without a renter is the access probe: it answers 200 `{ billing: null, allowed }` to every caller with
  `facilities.rentals.manage` (`allowed: false` for the attendant). With a renter named, a non-administrator still gets
  403 `scope_denied`. The query is now validated before the scope check.
- `useBillingAccess` reads `allowed === true`.
- TEST-SR08: the administrator's probe expects `{ billing: null, allowed: true }`; the attendant's probe expects 200
  `{ billing: null, allowed: false }`, and the attendant's prefill with a named renter expects 403.
- The spec's API row is updated, with a changelog file `2026-12-07-issue-1244-billing-access-probe.md`.
- Merged `origin/main` into the branch (no conflicts).

## Decisions

- Chose a 200 probe over swallowing the console error in the test: the attendant's real console would show the 403 on
  every rental page, and the test's "no console errors" rule is right. The route is new in this PR and not merged yet,
  so its shape is no published contract (BACKWARD_COMPATIBILITY.md does not apply).

## Commands and results

- `yarn generate`, then `yarn typecheck`: exit 0
- `yarn format:check`: 0 unformatted
- `yarn test:integration:vereino --filter TEST-R13`: 1 passed (1.9m)
- `yarn test:integration:vereino --filter TEST-SR08`: first two local runs failed at line 302 in `heldRequest` with
  `[internal] no request row for the token`. A diagnostic showed the request row was stored, but its
  `verification_token_hash` did not match the test worker's `hashAuthToken(token)`. Cause: the server and the
  Playwright worker resolve different token-hash secrets (`AUTH_TOKEN_SECRET` > `AUTH_SECRET` > `NEXTAUTH_SECRET` >
  `JWT_SECRET`): the runner gives the server its own `JWT_SECRET`, while this worktree's `packages/app/.env` sets
  `AUTH_SECRET`.
  TEST-R10 (green in CI) failed locally the same way, so this happens only in local runs, not because of the PR. With
  `AUTH_TOKEN_SECRET` exported for both processes: 1 passed (1.6m).
- `yarn test:integration:vereino --filter ISSUE-628`: 1 passed (3.8m)

## Open problems / next steps

- Local integration runs in a worktree whose `.env` sets `AUTH_SECRET` fail every `requestIdByToken` after a verify;
  export one `AUTH_TOKEN_SECRET` before `yarn test:integration:vereino` (existing lesson
  `local-env-auth-secret-breaks-token-hash-lookups`, evidence added; it recurred, so it is a candidate for an AGENTS.md rule).

- CI on the pushed head; the merge train takes it from there.
