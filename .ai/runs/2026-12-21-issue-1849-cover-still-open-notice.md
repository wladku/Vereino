# Run: issue #1849 — integration test for the 24-hour cover_still_open notice

- **Trigger:** cezar `vereino-issue` run `35ba5cb9`, 2026-12-21 (label `cezar` on #1849, opened by the owner).
- **Issue:** #1849, the AC-CS03 gap named in PR #1788: only the unit test of `coverStillOpenDue` covered the 24-hour `activities.cover_still_open` notice of the job `activities:cover-requests`.
- **Branch:** `test/issue-1849-cover-still-open-notice`.

## Steps

1. Duplicate guard: no other queued or running run for #1849. Claimed the issue (assignee, `in-progress`, claim comment).
2. Read the job (`settleCommand` / `settleOne` in `activities/commands/cover-requests.ts`) and `notifyCoverStillOpen` in `activities/services/cover-notice.ts`: the notice goes to the session section's coordinators (administrators when it has none), with `sourceEntityId` = the session and the link `/backend/activities/occurrences/<id>`; the job marks `coordinator_notified_at` so it is sent once.
3. Added `packages/app/.ai/qa/tests/activities/TEST-CS10-cover-still-open-notice.spec.ts` (next free id of the coach substitutions family, fictional club `test-cs10`, the existing `cover-requests` fixture). Marek's open request on tomorrow's 19:00 Żaki training and Irena's request on the 19:00 pool class, accepted by Bartek. The job runs with `--now`: 24.5 h before sends nothing; 11 h before sends one notice to Krystyna (academy coordinator) only, for the open request only, and leaves it open; a run at 10 h before sends nothing more (`stillOpenNotices: 0`) and she still has one notice.
4. No production code changed: the test passed on the first run, so it found no defect. No spec touched, nothing new ticked.

## Results

- `yarn test:integration:vereino --filter TEST-CS10`: 1 passed (22.5 s).
- `yarn verify`: all 28 steps passed. `yarn guard`: no blocking findings.

## Open / next

- None.
