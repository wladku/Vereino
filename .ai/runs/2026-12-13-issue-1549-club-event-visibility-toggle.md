# Run: #1549 — M-25 club event, one tap shows or hides it on the public Events page

- **Trigger:** cezar `vereino-issue` run `0538207e-3ea6-422b-8ba4-44fcc684d250` (issue labelled `cezar`), skill `om-auto-fix-issue`.
- **Issue:** #1549 (feature, priority-medium, risk-low; owner-filed from the gap analysis of #1541). No spec needed (existing route; mockup M-25 under D-031).
- **Branch:** `feat/issue-1549-one-tap-show-hide`.

## Steps

1. Duplicate guard: no other run of #1549 queued or running. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run).
2. Read `ClubEventDetailPage.tsx`, the update schema (`clubEventUpdateSchema` accepts `{ id, isPublic }`) and the update command (only the fields sent are changed), the mockup strings `m.cev.public|internal|publish|unpublish`.
3. Added to the M-25 header a block `club-event-member-visibility` (`data-public`): a `StatusTag` "On the website" (success) / "Club only" (neutral) for every reader and, while the event is editable (`mayManage` and planned, the same rule as **Edit club event**), the button "Show on the Events page" / "Hide from the Events page". It sends `PUT /api/activities/club-events` `{ id, isPublic }` with the optimistic-lock header, flashes the result, refreshes the event; a 409 goes to `surfaceRecordConflict` (the conflict banner), any other error to a flash. The public link stays as it was (the read returns `publicUrl` only while public).
4. en + pl keys `activities.clubEvents.club.event.{onWebsite,clubOnly,show,hide,shown,hidden,visibilityError}` (mockup wording).
5. Integration test `activities/ISSUE-1549-club-event-visibility-toggle.spec.ts`; `ClubEventRecord` in `_fixtures/club-events.ts` gains `isPublic` (the read already returns it).

## Decisions

- The button follows `editable` (manager and planned): a cancelled event keeps its state; the issue asks for "a caller who may edit the event".
- "A coach without edit rights" is exercised with the pool coordinator: the club event read answers only coordinators and the club administrator (Q-T18), so a plain coach never reaches M-25; the pool coordinator reads the academy's event with `mayManage: false`.
- P-06 is checked through its data route `GET /api/club_core/public/{slug}/events`, as TEST-T10 does.

## Files changed

- `packages/app/src/modules/activities/components/club/ClubEventDetailPage.tsx`
- `packages/app/src/modules/activities/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/activities/ISSUE-1549-club-event-visibility-toggle.spec.ts`
- `packages/app/.ai/qa/tests/_fixtures/club-events.ts`

## Commands and results

- `yarn typecheck:qa` — first run failed: `ISSUE-1549-club-event-visibility-toggle.spec.ts(80,65): error TS2339: Property 'isPublic' does not exist on type 'ClubEventRecord'.` Fixed by adding `isPublic` to the fixture type; rerun clean.
- `yarn test:integration:vereino --filter ISSUE-1549` — `1 passed (2.0m)`.
- `yarn verify` — `[verify] all 27 step(s) passed`.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- None. PR review and the merge train take it from here.
