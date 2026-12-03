# Run: issue #1060 — rate-limit or cache the sessionless web app reads

- **Trigger:** cezar run `5b767d35-6019-4dd9-ac95-468b7122ddef` (`vereino-issue`, label `cezar` on #1060), skill `om-auto-fix-issue`.
- **Issue:** #1060 (bug, security, A04, from the security report #1032).
- **Branch:** `fix/issue-1060-rate-limit-sessionless-icon-manifest`.

## Goal

`/manifest.webmanifest`, `/app-icon/[size]` and the `<meta name="theme-color">` of every page on a club address ran
the public slug lookup (D-024/D-026) on every sessionless request with no limit. Acceptance: the routes join the
public-read rate limit, or the slug lookup is cached per slug for a short time; a test covers it.

## Decisions

- **Cache, not a rate limit.** The theme colour is read on every page render (`generateViewport`), where a 429 is no
  answer, and `manifest.ts` is a Next.js metadata route that cannot answer 429 either. A per-slug cache covers all three
  callers with one change; the per-client limit of the API dispatcher does not reach these non-`/api` routes.
- **15 s window, 500 slugs per process** (`WEB_APP_CLUB_TTL_MS`, `WEB_APP_CLUB_MAX_ENTRIES`). Only public values (name,
  colour, logo version) are kept, under the globally unique public slug, so the cache can leak nothing across clubs. A
  change to a club (colour, logo, publication) shows within 15 s; no event-based invalidation (subscribers may run in
  another process, and the window is short).
- **Concurrent misses share one load; a failed load is not kept** (the caller already falls back to Vereino).
- **Store on `globalThis`** (`Symbol.for`), so the route-handler and page layers of Next.js share one cache even if they
  instantiate the module twice.
- The logo bytes are still read only on a drawn-icon miss (already bounded by the icon route's own cache).

## Files changed

- `packages/app/src/modules/club_core/lib/slug-cache.ts` (+ `lib/__tests__/slug-cache.test.ts`, 100 % coverage)
- `packages/app/src/modules/club_core/services/web-app-club.ts` (new, the cached read)
- `packages/app/src/modules/club_core/services/web-app.ts`, `services/request-club.ts` (use it)
- `packages/app/src/modules/club_core/README.md`
- `.ai/lessons/sessionless-reads-outside-api-cache-the-slug-lookup.md` (new lesson)
- `packages/app/.ai/qa/tests/club_core/E31-S01-installable-web-app.spec.ts` (the unpublish test polls up to 30 s)

## Commands and results

- `npx jest src/modules/club_core/lib/__tests__/slug-cache.test.ts --coverage`: 9 passed, 100 % lines/branches/functions.
- `yarn test:integration:vereino --filter E31-S01`: 4 passed (1.7m); the unpublish test took 10.5 s, its poll waiting out the
  kept club, which shows the cache at work in the production build.
- `yarn verify` first run: FAIL at `lint` (`require-await` in the new test, `no-confusing-void-expression` in
  `slug-cache.ts`); fixed, then `yarn verify` full run: all 25 steps passed.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- A flood of distinct random slugs still costs one index-backed lookup per new slug (bounded to 500 kept per process);
  a per-client limit on these routes would need the dispatcher's limiter outside `/api` — left out deliberately.
