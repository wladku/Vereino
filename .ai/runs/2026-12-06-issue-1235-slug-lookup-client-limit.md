# Run log — #1235 per-client limit for distinct club-slug lookups outside /api

- **Trigger**: cezar run `3de73395-2dd2-43af-bd9b-9e13f2c84d6d` (workflow `vereino-issue`), skill `om-auto-fix-issue`, 2026-12-06.
- **Issue**: #1235 (finding M-5 of the security report #1208, listed in #1223; owner decision of 2026-12-06 on #1223: fix it).
- **Branch**: `fix/issue-1235-slug-lookup-client-limit`.
- **Route**: `debugging` + `module-data` (club_core), direct fix (no spec: a security fix inside one module, no contract change).

## Goal

The web app identity cache of #1060 (`club_core/lib/slug-cache.ts`) absorbed repeated requests for one slug only. A stream of
distinct slugs on club addresses still ran one public slug lookup each and, since unknown slugs were kept in the same
500-entry oldest-first cache, pushed every real club out. Add a per-client limit before the lookup and stop the eviction.

## Steps

1. Duplicate guard: no other queued or running run for #1235. Claimed the issue (assignee, `in-progress`, claim comment).
2. Read the finding (report branch `docs/issue-1208-security-report-merges`, unit #1087), the cache, its service
   (`services/web-app-club.ts`) and its callers (`services/web-app.ts` for the manifest and icons, `services/request-club.ts`
   for the theme colour), and the sessionless limiter of `foundation` (`services/sessionless-limits.ts`,
   `services/public-route-load.ts`, which already counts a per-client limit on a page render).
3. `lib/slug-cache.ts`: two buckets. A load enters the bucket of unknown slugs (`maxUnknownEntries`, 100 for the web app)
   and moves to the bucket of known clubs (`maxEntries`, 500) once it answers with a known value (`isKnown`, default
   non-null). Each bucket evicts only its own oldest slug. New `peek` (fresh value, never loads) and `knownSize`.
   New constants `WEB_APP_CLUB_MAX_UNKNOWN_ENTRIES` and `WEB_APP_CLUB_LOOKUP_LIMIT` (60 misses per minute and client).
4. `services/web-app-club.ts`: a cache hit returns at once (not counted); a miss first counts against
   `WEB_APP_CLUB_LOOKUP_LIMIT` through `sessionlessRateLimiter` with the client address as the API dispatcher reads it
   (`getClientIp`, `noteClientAddress`). Over the limit: no lookup, nothing kept, the caller answers with Vereino's
   identity (manifest, icons, theme colour). The limiter fails open like every other sessionless limit.
5. Tests: unit tests for the flood case (real clubs stay after 50 unknown slugs into a 3-slot unknown bucket), `peek`,
   promotion of a load pushed out while loading, an old load never replacing a newer one, a custom `isKnown`; 100 %
   coverage of `slug-cache.ts`. Integration: new case in `E31-S01` — with the opt-in test limiter, 61 distinct unknown
   slugs spend the client's limit, the kept club is still served to that client, after the window that client's next
   miss answers Vereino while another (uncounted) client still gets the club.
6. Lesson `sessionless-reads-outside-api-cache-the-slug-lookup` extended with the flood rule.

## Decisions

- **Limit in the service, not in `src/proxy.ts`**: the proxy has no limiter store; the platform limiter (Redis in
  production) is reachable from the server components and route handlers that call `webAppClub`, as
  `public-route-load.ts` already does for public pages. Only misses are counted, so a visitor costs nothing per page.
- **Fallback key**: a request whose client address cannot be read counts under the platform's fallback key, as the
  API dispatcher does; `noteClientAddress` logs a misconfigured proxy depth.
- **Store symbol** renamed to `vereino.club_core.webAppClubs.v2`: the cached object's shape changed, so a dev server's
  hot reload never reuses the old one.
- **Out of scope**: `requestClub()` (`services/request-club.ts`, the host's club for `/`, `/login`, the frontend
  catch-all and the backend layout) still runs `clubForHost` per render without a cache or limit. Refusing there would
  change session redirects and page answers; it was not part of finding M-5. Suggested as a follow-up in the PR.

## Files changed

- `packages/app/src/modules/club_core/lib/slug-cache.ts`
- `packages/app/src/modules/club_core/lib/__tests__/slug-cache.test.ts`
- `packages/app/src/modules/club_core/services/web-app-club.ts`
- `packages/app/.ai/qa/tests/club_core/E31-S01-installable-web-app.spec.ts`
- `.ai/lessons/sessionless-reads-outside-api-cache-the-slug-lookup.md`
- `.ai/runs/2026-12-06-issue-1235-slug-lookup-client-limit.md`

## Commands and results

- `npx jest src/modules/club_core/lib/__tests__/slug-cache.test.ts --coverage` — 15 passed; `slug-cache.ts` 100 % lines,
  branches, functions (first run: one test wrong — a `peek` without a clock read an entry loaded at time 0; fixed the test).
- `yarn generate`, `yarn typecheck` — clean.
- `yarn lessons:check` — valid.
- `yarn test:integration:vereino --filter E31-S01` — 5 passed (2.3 min), including the new flood case.
- `yarn verify` — first run failed at `lint` with three errors in this change:
  `Invalid type "number" of template literal expression` (E31-S01 spec line 358, `slug-cache.test.ts` line 104) and
  `Type parameter T is used only once in the function signature` (`slug-cache.ts` `isPresent`). Fixed (`String(i)`,
  `isPresent(value: unknown)`); `yarn verify --from lint` — all 22 steps passed (generate, typecheck, typecheck:packages
  and typecheck:qa passed in the first run).
- `yarn guard` — no blocking findings.
- `yarn test:integration:vereino --filter E31-S01` rerun on the final code (after the lint fixes) — 5 passed (2.7 min).

## Open problems and next steps

- Follow-up suggestion: `requestClub()` in `club_core/services/request-club.ts` still runs `clubForHost` on every page
  render of a club address with no cache and no per-client limit.
- The limiter key of a request whose client address is unknown is the platform's shared fallback key; with a wrong
  `RATE_LIMIT_TRUST_PROXY_DEPTH` all clients would share one budget of 60 misses per minute (logged by
  `noteClientAddress`); `docs/ops/deploy.md` describes how to set the depth.
