# Run: cache the club-host lookup of `requestClub()` (#1297)

- **Trigger:** cezar `vereino-issue` run `a4a24691-3267-43b8-88d0-1a5043626ec7` on the `cezar` label of issue #1297 (owner-filed follow-up of PR #1249).
- **Skill:** `om-auto-fix-issue` with the repo-local override.
- **Branch:** `fix/issue-1297-cache-club-host-lookup`
- **Spec:** none (bug fix, `direct` route).

## Goal

`requestClub()` (`club_core/services/request-club.ts`) ran `clubForHost(slug)` (container bootstrap plus an indexed lookup) on every server render of `/`, `/login`, the frontend catch-all and the backend layout on a club address. Keep its result per slug in the short-lived cache of `lib/slug-cache.ts`, as `requestThemeColor()` already does (#1060), with the same answers and the same fail-closed rule.

## Steps and decisions

1. Duplicate guard: no other queued or running run for #1297. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. `lib/slug-cache.ts`: new `processSlugCache(key, options, holder = globalThis)`, the one cache of the process under a `Symbol.for` key (moved out of `services/web-app-club.ts`, which now uses it).
3. `services/request-club.ts`: `requestClub()` reads the host's club through `hostClubs()`, a store of its own (`vereino.club_core.hostClubs.v1`) with the web app identity's limits (`WEB_APP_CLUB_TTL_MS` 15 s, 500 known, 100 unknown slugs).
   - **Own store, not the `webAppClub` one:** the web app identity keeps only public values of a *publishing* club; `requestClub()` needs unpublished clubs and their tenant and organisation. Merging the two would either leak tenant ids into the public store or change the manifest's rule.
   - **No per-client limit:** out of scope per the issue; a refusal would name no club and so change the session redirects (#1249).
   - A failed lookup is not kept (the cache drops rejected loads) and still answers `hostClub: null`. A missing `clubCorePublicSite` registration answers null and is kept for the window, as in `webAppClub`.
4. Checked the integration tests that use club addresses (TEST-M03, TEST-S05, TEST-M04, E31-S01, GA02, GA06): each publishes its club before the first page visit on its address, so no test sees a stale cached answer.

## Files changed

- `packages/app/src/modules/club_core/lib/slug-cache.ts`
- `packages/app/src/modules/club_core/lib/__tests__/slug-cache.test.ts`
- `packages/app/src/modules/club_core/services/web-app-club.ts`
- `packages/app/src/modules/club_core/services/request-club.ts`

## Commands and results

- `npx jest src/modules/club_core/lib/__tests__/slug-cache.test.ts --coverage` — 17 passed; `slug-cache.ts` 100 % statements, branches, functions, lines.
- `yarn verify` — first run failed at `lint`: `slug-cache.test.ts 187:52 error Do not delete dynamically computed property keys @typescript-eslint/no-dynamic-delete` (my new test). Replaced with `Reflect.deleteProperty`; `yarn verify --from lint` — all 23 steps passed (generate, typecheck, typecheck:packages and typecheck:qa had passed in the first run).
- `yarn test:integration:vereino --filter TEST-M03` — 3 passed (host routing: club address, unknown label 404, sign-in targets the host's club, foreign session redirect).

## Open problems / next steps

- None. No per-client limit on `requestClub()` (out of scope, see #1249); the assetlinks route is #1261.
