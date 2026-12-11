# Run: fix #1314 — first request to a public page after a fresh start fails with "DI registrars not registered"

- **Trigger**: cezar `vereino-issue` run `3df30e9c` (issue labelled `cezar`), skill `om-auto-fix-issue`.
- **Issue**: #1314 (`bug`, `priority-low`, `risk-medium`).
- **Branch**: `fix/issue-1314-first-request-di-registrars`.
- **Spec**: none (bug fix, route `direct`).

## Goal

Every frontend page bootstraps the server before it renders, so the first request after a process start answers like every later one.

## Steps

1. Duplicate guard: no other queued or running run for #1314. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run).
2. Confirmed the cause: `SiteCatchAll` in `src/app/(frontend)/[...slug]/page.tsx` called `bootstrap()` only on the staff and portal auth paths, and `generateMetadata` only for `/p/[clubSlug]` pages. Searched `src/app` for other server files calling `createRequestContainer()` without a bootstrap: `(frontend)/layout.tsx`, `(backend)/backend/layout.tsx` and `(backend)/backend/page.tsx` had the same gap (their reads fall back silently on errors, so the club logo, time zone and staff idle timer were missing on a cold first request; `/backend` itself could fail).
3. Fix: `ensureServerBootstrap()` once at the top of `SiteCatchAll` and `generateMetadata` (after the route match), replacing the three conditional calls; `bootstrap()` from `@/bootstrap` at the start of both layouts and the `/backend` index page. `bootstrap()` is idempotent.
4. Regression test `packages/app/.ai/qa/tests/platform/ISSUE-1314-first-request-bootstrap.spec.ts`: per case a fresh `startClubDomainApp()` process, the page on the club's address as its first page request (invitation link, `/p/<slug>`, `/p/<slug>/events/<event>`): 200, the club's name in the HTML, then an API route on the same process answers 200, and the server log holds neither `DI registrars not registered` nor `Duplicate command loader registration`. `_fixtures/club-domain.ts` now pipes the process output into a bounded buffer exposed as `app.log()` (it used `stdio: 'ignore'`).
5. Oracle: ran the new test with the source fix set aside — the invitation link answered **500** (`1 failed, 2 did not run`, serial mode). Then with the fix: `3 passed`.

## Decisions

- Bootstrap unconditionally at the top rather than only before `match.route.load()`: the `requireAuth` path's `requestClub()` and the page middleware can reach the container too, and the call is idempotent.
- Layouts and the `/backend` index page fixed in the same PR (issue step 2 asked to check them); they render beside the page, so the page's bootstrap does not cover them.
- Pages use `@/bootstrap`, never `@/bootstrap-api` (lesson `app-route-handlers-use-the-api-bootstrap`); the test asserts the API dispatcher still works after a page bootstrapped first.

## Files changed

- `packages/app/src/app/(frontend)/[...slug]/page.tsx`, `(frontend)/layout.tsx`, `(backend)/backend/layout.tsx`, `(backend)/backend/page.tsx`
- `packages/app/.ai/qa/tests/_fixtures/club-domain.ts`, `packages/app/.ai/qa/tests/platform/ISSUE-1314-first-request-bootstrap.spec.ts`
- `.ai/lessons/pages-and-layouts-bootstrap-before-the-container.md` (new), `.ai/lessons/app-route-handlers-use-the-api-bootstrap.md` (fixture now has `app.log()`)

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1314` without the fix: `1 failed` (`Expected: 200, Received: 500` on the invitation link), `2 did not run`.
- `yarn test:integration:vereino --filter ISSUE-1314` with the fix: `3 passed (1.7m)` (invitation link 3.3s, public club page 3.2s, public club event page 3.4s).
- `yarn verify`: `all 27 step(s) passed`.
- `yarn guard`: `No blocking findings.`
- `yarn test:integration:vereino --filter TEST-M03` (an existing user of the changed club-domain fixture): `3 passed (2.0m)`.

## Open problems / next steps

- None known.
