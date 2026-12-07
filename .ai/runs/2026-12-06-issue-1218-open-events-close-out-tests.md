# Run: issue #1218 — integration tests for the back-office entries table and `organiser_invalid`

- **Trigger:** cezar `vereino-issue` run (issue labelled `cezar`), task `a90c055e-3460-4ca3-928f-d4dd348e570b`.
- **Issue:** #1218 (E37-S06, epic #1075), filed by the owner from the E37 close-out audit (#1209).
- **Spec:** `.ai/specs/implemented/2026-12-02-vereino-open-tournaments-external-sign-up.md` (B-OE1, REQ-OE07, TEST-OE04).
- **Branch:** `test/issue-1218-integration-tests-back-office-entries`.

## Goal

Cover the two `open_events` paths that had no integration test: the back-office entries table
`/backend/open_events/entries` (B-OE1, `EntriesTable.tsx`) and the 422 `organiser_invalid` refusal of
`commands/events.ts`. Tests only, unless a test finds a bug.

## Steps

1. Duplicate guard: no other queued or running run for #1218. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read `EntriesTable.tsx`, `EntryView.tsx`, the `open-events` fixtures, TEST-OE01/04/05 and TEST-N01 (locale switch).
3. TEST-OE04: before naming Piotr, Rafał names Piotr and the treasurer Beata → 422 `organiser_invalid`; the refused
   save changes nothing, so the same version then names Piotr (200, `organizerPersonIds` checked).
4. New TEST-OE09 (`packages/app/.ai/qa/tests/open_events/TEST-OE09-backend-entries-table.spec.ts`): two open events of
   the club (a team tournament with standard and partner fees, a children's camp with a member fee); "Alfa" accepted
   (standard), "Beta" new (partner), Zosia new (member). As the administrator in the browser at 1280 px, en and pl,
   light and dark with axe: all three rows; the event filter (and the category filter it reveals), the state filter,
   an empty state (filtered empty sentence), the fee tier filter with and without an event; a click on a row cell
   (not the link) opens the detail; "Back to entries" returns. No console errors.
5. Lesson `open-event-fixture-republishes-the-club-slug` (the slug pitfall below).
6. Spec: TEST-OE09 row in the test table, REQ-OE07 traceability now `TEST-OE04, TEST-OE09`; changelog file
   `2026-12-06-issue-1218-close-out-tests.md`.

## Decisions

- New id TEST-OE09: TEST-OE08 is the cross-club isolation run.
- Viewport 1280 px only: the issue says 375 px is not needed for the back office.
- The table's row order is not asserted (sorted titles), only membership per filter.

## Commands and results

- `yarn test:integration:vereino --filter TEST-OE09`, first run: failed —
  `Error: {"error":"Sign-up for this event is closed.","code":"signup_closed"}`. Cause: the second
  `openEventWithSignup` republishes the club under a new public slug, so the first event's `clubSlug` no longer
  resolves. Fix: the tournament's entries are sent before the camp is created.
- `yarn test:integration:vereino --filter TEST-OE09`: 1 passed (25.4 s).
- `yarn test:integration:vereino --filter TEST-OE04`: first attempt did not compile (`Identifier 'refused' has already
  been declared`, the test already had a `refused`); renamed to `treasurer`; then 1 passed (29.5 s).
- `yarn verify`: all 26 steps passed. `yarn format:check`: 0 unformatted. `yarn guard`: no blocking findings.

## Open problems / next steps

- Observation, not changed (out of scope, no test fails on it): the fee tier filter's `onChange` in `EntriesTable.tsx`
  does not reset `page` to 1, unlike the other filters; on page 2+ a tier filter could show an empty page.
