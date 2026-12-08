# Run log — #1261 cache and limit the club-slug lookup of /.well-known/assetlinks.json

- **Trigger**: cezar run `d7813825-d3cd-4587-a842-f6f787c372d8` (workflow `vereino-issue`), skill `om-auto-fix-issue`, 2026-12-06.
- **Issue**: #1261 (finding B-2 of the security report over the merges since 2026-12-02; related #1060, #1235 / PR #1249).
- **Branch**: `fix/issue-1261-cache-limit-club-slug-lookup`.
- **Route**: `debugging` + `module-data` (club_core), direct fix (no spec: a security fix of one route, no contract change;
  the only new answer is the 404 over the limit, which the issue's acceptance criteria name).

## Goal

`GET /.well-known/assetlinks.json` ran one API bootstrap and one public slug lookup (`isKnownHost`) for every request on
a club host, with no cache and no per-client limit (the route is under `src/app`: no dispatcher `rateLimit`, and `.json`
is outside the `src/proxy.ts` matcher). Send it through a per-slug cache and a per-client limit.

## Steps

1. Duplicate guard: only this run for #1261. Claimed the issue (assignee, `in-progress`, claim comment).
2. Read the route, `club_core/lib/slug-cache.ts`, `services/web-app-club.ts` and PR #1249 (still open, CI green).
3. Decided against reusing `webAppClub` directly: it answers only for clubs that publish their page, while the asset
   links statement answers for every live club (TEST-GP01 checks a club that does not publish). Reusing it would have
   changed the answer for real hosts.
4. New `club_core/services/asset-links-host.ts`: a `createSlugCache<true | null>` store on `globalThis` (15 s, 500 slugs),
   "no club" kept too. The per-client limit is counted inside the cache loader, so only a miss counts (concurrent misses
   of one slug share one load and one count); over the limit the loader throws a private refusal that the cache does not
   keep, and the service answers `refused` without resolving the container or running the lookup. A failed lookup is
   not kept and still answers 503. The limiter fails open, as #1249 and every other sessionless route.
5. Constants `ASSET_LINKS_HOST_TTL_MS`, `ASSET_LINKS_HOST_MAX_ENTRIES`, `ASSET_LINKS_HOST_LOOKUP_LIMIT` (60 misses per
   minute and client, key prefix `club_core_asset_links_lookup`) in `lib/store-app.ts`, with a unit test.
6. Route: `assetLinksHost(request, slug, …)`; anything but `known` answers 404.
7. TEST-GP01: the second app process enables the opt-in limiter; new case — one unknown label asked 70 times plus 58
   distinct labels leave a fresh live club still allowed (60th lookup, 200); the next fresh club is refused (404) for
   that client and answers 200 for another client; the cached club keeps answering 200 over the limit.

## Decisions

- **Do not touch PR #1249's files** (`slug-cache.ts`, `web-app-club.ts`) so both PRs merge in any order. Values are
  `true | null`, so once #1249 lands its default `isKnown` (non-null) puts unknown labels in its own bucket and they can
  no longer push a known club out; no change needed here then.
- **Own key prefix** instead of #1249's `club_core_slug_lookup`: the budget of the web app identity is not spent by
  Chrome's asset links checks and the reverse.
- **404 over the limit** (not 429): the route's existing fail-closed answer; the issue allows either.

## Files changed

- `packages/app/src/app/.well-known/assetlinks.json/route.ts`
- `packages/app/src/modules/club_core/services/asset-links-host.ts` (new)
- `packages/app/src/modules/club_core/lib/store-app.ts`
- `packages/app/src/modules/club_core/lib/__tests__/store-app.test.ts`
- `packages/app/.ai/qa/tests/club_core/TEST-GP01-asset-links.spec.ts`
- `.ai/runs/2026-12-06-issue-1261-asset-links-host-cache-limit.md`

## Commands and results

- `npx jest src/modules/club_core/lib/__tests__/store-app.test.ts` — 18 passed.
- `yarn generate`, `yarn typecheck` — clean (the first typecheck before `yarn generate` failed only on missing
  `.mercato/generated` files of the fresh worktree).
- `yarn test:integration:vereino --filter TEST-GP01` — 2 passed (1.8 min), including the new limit case.
- `yarn verify` — all 26 steps passed.
- `yarn guard` — no blocking findings.

## Open problems and next steps

- `requestClub()` (`club_core/services/request-club.ts`) remains uncached and unlimited (out of scope here and in #1249).
