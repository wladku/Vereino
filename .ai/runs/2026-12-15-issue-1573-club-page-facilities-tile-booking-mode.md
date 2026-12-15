# Run: P-01 club page — the Facilities tile names the booking mode (#1573)

- **Trigger:** cezar run `7bba79ec-bd52-4014-bcb0-1746732f9c8c` (workflow `vereino-issue`, label `cezar`), skill `om-auto-fix-issue`.
- **Issue:** #1573 (owner wladku; owner decision 2026-12-15 "build now", additive field approved as decision item 6 on #1541).
- **Branch:** `feat/issue-1573-club-page-facilities-tile-booking-mode`.
- **Spec:** none needed (mockup under D-031; P-03 booking mode from the facilities parity spec, #289).

## Goal

The Facilities tile of the public club page (P-01) names the club's booking mode, as the mockup does
(`p.screenClubPage.checkFree`, `checkFreeOnline`): "Check free slots and request a booking online." when the club
publishes `online_requests`, else "Check free slots.".

## Steps

1. Duplicate guard (`/api/v1/runs`): no other run for #1573. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. `facilities/services/public-schedule.ts` `createPublicPlacesBlock`: the `places` block becomes
   `{ count, path, onlineRequests }` (additive), reusing `publicPlacesView`'s `onlineRequests`
   (`frame.publishedBlocks.includes('online_requests')`, the P-03 intro flag).
3. `club_core/components/public/public-client.ts`: `places.onlineRequests?: boolean`.
   `PublicClubView.tsx`: the hint shows `club_core.public.places.checkFreeOnline` or `club_core.public.places.checkFree`.
   New keys in `club_core/i18n/en.json` and `pl.json` (texts from the mockup catalog); the old
   `club_core.public.places.hint` is removed (no other user).
4. `club_core/api/public/[clubSlug]/route.ts`: the `blocks` description names `places: { count, path, onlineRequests }`.
5. `TEST-028-public-schedule`: P-01 tile shows the online text (pl and en, 375 px, no overflow); after republishing
   without `online_requests` it shows "Check free slots." only.

## Decisions

- `onlineRequests` is a plain boolean, optional on the client type so an older response still renders ("Check free slots.").
- No `lib/` function changed, so no new unit tests are needed; the route and page are covered by TEST-028.

## Files changed

- `packages/app/src/modules/facilities/services/public-schedule.ts`
- `packages/app/src/modules/club_core/components/public/public-client.ts`
- `packages/app/src/modules/club_core/components/public/PublicClubView.tsx`
- `packages/app/src/modules/club_core/api/public/[clubSlug]/route.ts`
- `packages/app/src/modules/club_core/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/facilities/TEST-028-public-schedule.spec.ts`

## Commands and results

- `yarn generate`: done.
- `yarn typecheck`: clean.
- `yarn test:integration:vereino --filter TEST-028`: `1 passed (2.0m)`.
- `yarn verify`: `[verify] all 27 step(s) passed`.
- `yarn guard`: `No blocking findings.`

## Open problems / next steps

None.
