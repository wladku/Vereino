# Run: fix the red CI of PR #1134 (web push phase 1, #1123)

- **Trigger:** cezar `vereino-pr` run `b1a574fa-d1f3-421b-8867-f765998597d3` (om-auto-fix-pr): required checks `gate` and `integration` shards 1/9 and 5/9 failed on `a61dd7c9`.
- **Issue / PR / branch:** #1123 / #1134 / `feat/issue-1123-push-subscriptions-phase-1` (worked on a detached HEAD at its `origin` tip, pushed with `git push origin HEAD:<branch>`).

## Steps

1. Duplicate guard: no other queued or running run for 1134/1123. Claimed the PR (assignee, `in-progress`, `🤖` comment).
2. Read the failed logs of CI run 47157693390:
   - `gate`: `yarn verify` passed all 25 steps; only `yarn guard` blocked on the new `web-push` dependency (`packages/app/package.json`, and `asn1.js`, `bn.js`, `http_ece`, `web-push` in `yarn.lock`). That is the approved Q-WP01 item (by default on #1081); only the owner adds `guard-approved`. Nothing to fix in code; already stated in the PR body.
   - shard 1/9: `ISSUE-1123-web-push-05 sends are paced per club` — `expect(busiest).toBeLessThanOrEqual(10)`, received 11 (twice, with the retry).
   - shard 5/9: `many-clubs TEST-M06 retire-club-schedules …` — `expect(await sweepScheduleCount()).toBe(SWEEP_SCHEDULES)`, expected 28, received 30.
3. Merged `origin/main` (56bc56f2) into the PR head: no conflicts.
4. TEST-M06 (test bug): the PR declares two club job types (`web_push:sweep`, `web_push:cleanup`), each with its sweep schedule; `SWEEP_SCHEDULES` 28 → 30 and the comment listing the job types. The lesson `new-module-schedule-updates-set-up-club-tests` already named this file; recorded the recurrence there.
5. web-push-05 (real defect): the club pacer stamped a slot at `acquire`, before the request. With the deliver worker's `concurrency: 5` the first sends of a burst are slower, so the eleventh send (started exactly 1000 ms after the first) reached the stub less than a second after the first one did — REQ-WP09 limits what the push service receives. `createClubPacer.acquire` now returns `done`; a slot in flight counts as "now" and its window opens when the send has finished; `deliverRow` calls `done` in `finally`. The pacer waits on in-flight slots by polling (`inFlightPollMs`, 50 ms). New lesson `send-pacing-counts-from-the-end-of-the-send`.

## Decisions

- Fixed the pacer rather than loosening the integration assertion: the test measures at the receiver, which is what REQ-WP09 promises; a tolerance would hide a real breach of the limit.
- Did not touch the guard or its label (AGENTS.md → Never).

## Files changed

- `packages/app/src/modules/web_push/lib/pacing.ts`, `lib/__tests__/pacing.test.ts`, `services/outbox.ts`
- `packages/app/.ai/qa/tests/foundation/ISSUE-629-retire-club-schedules.spec.ts`
- `.ai/lessons/new-module-schedule-updates-set-up-club-tests.md`, `.ai/lessons/send-pacing-counts-from-the-end-of-the-send.md`

## Commands and results

- `npx jest src/modules/web_push --coverage` (lib): 11 suites, 46 tests passed; 100 % lines, branches, functions on every `web_push/lib` file. (First run: my new test expected waits `[1000, 300]`; the clock was already at 300, so the right value is `[700, 300]` — the test arithmetic was wrong, not the code.)
- `yarn generate` + `yarn typecheck`: clean.
- `yarn lessons:check`: valid.
- `yarn test:integration:vereino --filter ISSUE-1123-web-push-delivery`: 4 passed (web-push-02…05). (A first try with `--filter ISSUE-1123-web-push-05` found no tests: the filter matches spec file names.)
- `yarn test:integration:vereino --filter ISSUE-629-retire-club-schedules`: 1 passed (TEST-M06).
- `yarn guard`: still blocks on the `web-push` dependency only (owner action).

## Open problems / next steps

- `gate` stays red until the owner adds `guard-approved` for `web-push` 4.0.0 (Q-WP01).
