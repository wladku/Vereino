# Run: issue #978 — Transport tab refreshes after a lifts write

- **Trigger:** cezar run `6f11e77d-f9f1-4405-bd90-67a66ff0292f` (label `cezar` on #978), skill `om-auto-fix-issue`.
- **Issue:** #978 (epic #918), bug, owner-authored.
- **Branch:** `fix/issue-978-transport-tab-refresh`.

## Goal

Any lifts write on the session page (M-P1, `SessionLifts`) refreshes the staff Transport tab (M-P5, `SessionTransport`) and the session-list "without a lift" badge without a reload.

## Steps

1. Duplicate guard: no other queued/running run for 978. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Root cause: `SessionLifts.refresh()` invalidated only `lifts-session` and `lifts-my`. The Transport tab reads `lifts-transport` and the row badge reads `lifts-transport-counts`, so nothing marked them stale. `SessionTransport` itself has no writes.
3. Fix: `refresh()` also invalidates `[TRANSPORT_QUERY_KEY]` and `[TRANSPORT_COUNTS_QUERY_KEY]` (prefix match: every occurrence and batch). Every write in M-P1 goes through `run()` or the notice dialog, and both call `refresh()`. This covers offer create/edit/withdraw and request create/accept/decline/propose/withdraw/end/confirm.
4. Test: extended TEST-LF14. Jan Nowak asks the coach's return car for Max. The coach accepts in "To decide", and without a reload Max is in the car, out of "without a lift (4)" and out of the open requests. The coach withdraws the offer, the car disappears and Max returns ("without a lift (5)").
5. Lesson `write-invalidates-every-query-key-of-the-same-records`.

## Decisions

- Invalidation instead of a shared query key: the two widgets read different endpoints with different shapes (member view and staff view), so one key cannot serve both.
- Live updates from other users stay out of scope, as the issue says.

## Commands and results

- `yarn test:integration:vereino --filter TEST-LF14` with the fix: `1 passed (1.7m)`.
- Same test with the fix reverted: failed at the new assertion `expect(back.getByTestId('lifts-transport-passengers')).toContainText('Max N.')` with `element(s) not found`. The test covers the bug.
- The test harness left an empty temp file `activities/data/entities.ts.mercato-db-generate-4157622-0.mjs` in the index. It was removed and not committed.
- `yarn verify`: all steps green (first run passed generate and typecheck. Lint then failed only on the gitignored Playwright HTML report from the red-path run. After deleting it, `yarn verify --from lint` passed all 21 steps). `yarn guard`: no blocking findings.

## Files changed

- `packages/app/src/modules/lifts/components/SessionLifts.tsx`
- `packages/app/.ai/qa/tests/lifts/TEST-LF14-transport-tab.spec.ts`
- `.ai/lessons/write-invalidates-every-query-key-of-the-same-records.md`
- `.ai/runs/2026-11-30-issue-978-transport-tab-refresh.md`

## Open problems / next steps

None.
