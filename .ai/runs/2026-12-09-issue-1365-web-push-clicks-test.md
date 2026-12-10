# Run — issue #1365: integration test for `POST /api/web_push/clicks`

- **Trigger:** cezar run `493b8005-d633-4357-ac1d-bcd961548196` (workflow `vereino-issue`, `cezar` label on #1365), skill `om-auto-fix-issue` with the repo-local override.
- **Issue:** #1365 (E38-S06, epic #1076); spec `.ai/specs/implemented/2026-12-02-vereino-web-push-notifications.md` (API → clicks, REQ-WP07).
- **Branch:** `test/issue-1365-web-push-clicks-test`.

## Goal

Cover the route behaviour of `POST /api/web_push/clicks`, which only the cross-club probe called: own delivery 204 with `clicked_at` set once, a repeat keeps the first time, another user's row / unknown id / invalid body 404 `delivery_not_found`, no session 401. Tests only.

## Steps

1. Duplicate guard: no other queued or running run for #1365. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. Read the route (`web_push/api/clicks/route.ts`), `recordClick` in `services/own-rows.ts`, the `ISSUE-1123-web-push-*` tests and the `_fixtures/web-push.ts` helpers.
3. Wrote `packages/app/.ai/qa/tests/web_push/ISSUE-1365-web-push-clicks.spec.ts`: the guardian and the coach each get a delivery row through the test push (`POST /api/web_push/test` returns the row id, the stub receives it); the payload `id` equals the row id the service worker reports.
4. First local run: cases 1–3 passed, case 4 got 404 instead of 401: the shared Playwright `request` context kept the cookie of an earlier sign-in, so the "anonymous" call ran as a signed-in user. Fixed with a fresh `playwright.request.newContext` (existing lesson `sessionless-tests-new-request-context`; no new lesson).
5. Second local run: `yarn test:integration:vereino --filter ISSUE-1365-web-push-clicks` → `1 passed (2.2m)`.
6. Spec changelog file `.ai/specs/changelog/2026-12-02-vereino-web-push-notifications/2026-12-09-issue-1365-clicks-test.md`.
7. `yarn verify` → `all 27 step(s) passed`; `yarn guard` → no blocking findings.

## Decisions

- A new spec file rather than a case in `ISSUE-1123-web-push-api.spec.ts`: that test already spends its one-a-minute test push on the guardian and ends by deleting her, so a separate club keeps both readable and independent.
- No code change: the route behaved as specified once the test called it without a session.

## Files changed

- `packages/app/.ai/qa/tests/web_push/ISSUE-1365-web-push-clicks.spec.ts` (new)
- `.ai/specs/changelog/2026-12-02-vereino-web-push-notifications/2026-12-09-issue-1365-clicks-test.md` (new)
- `.ai/runs/2026-12-09-issue-1365-web-push-clicks-test.md` (this log)

## Open problems / next steps

None.
