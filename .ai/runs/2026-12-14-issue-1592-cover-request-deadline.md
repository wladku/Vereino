# Run: issue #1592 — a cover request opens only until the 2-hour deadline

- **Goal and trigger:** cezar run `0dd83d3e` (`vereino-issue`, label `cezar` on #1592), `om-auto-fix-issue`. Implement the owner decision recorded on #1592 (2026-12-14): option (a) and the "still open" nit.
- **Spec:** `.ai/specs/implemented/2026-12-13-vereino-coach-substitutions-and-settlement.md` (BR-CS1, BR-CS5, TEST-CS09).
- **Branch:** `feat/issue-1592-cover-request-deadline-absence` (run `0dd83d3e`, on top of #1591), then `feat/issue-1592-cover-request-deadline-absence-v2` (run `bed3ab5e`, on `main`).

## Steps

1. Duplicate guard: no other run for #1592. Claimed the issue (assignee, `in-progress`, `🤖` comment naming the run).
2. The code this issue changes (`activities/lib/cover-requests.ts`, `commands/cover-requests.ts`) exists only in PR #1591 (#1581), still open when the run started. The run built the change on top of #1591's head and moved it onto `main` once #1591 merged, so the PR shows only this change.
3. `coverOpenProblem` returns `past_deadline` from the deadline (2 hours before the start) until the start; `started` after it. `canAskForCover` hides the button through it. Unit tests cover 2 h + 1 min (open), exactly 2 h and 2 h − 1 min (refused).
4. Job `activities:cover-requests`: the "still open" notice goes out only while the requester still coaches the planned session (`held`).
5. Route OpenAPI text, error-code comment and the `cover_not_allowed` message (en, pl) name the deadline; the spec's BR-CS1 and BR-CS5 record the rules, TEST-CS09 is added to the test table, and a changelog file records the change.
6. New integration test `TEST-CS09-cover-request-deadline.spec.ts`: two sessions at club-zone (Europe/Warsaw) wall times taken from the real clock, 2 h + 1…2 min and 2 h − 0…1 min ahead; the first opens, the second answers 422 `cover_not_allowed`, problem `past_deadline`, and no request is left behind.

7. Run `0dd83d3e` stopped with the branch pushed and no PR while #1591 was open; it ended as failed. After #1591 merged (2026-12-15) the owner released its claim and re-queued the issue. Cezar run `bed3ab5e` (2026-12-15) ran the duplicate guard (no other live run), claimed the issue again, and cherry-picked the 3 commits onto `main` on branch `feat/issue-1592-cover-request-deadline-absence-v2` without conflicts. It then reran the unit tests, TEST-CS09, TEST-CS03 and `yarn verify`, and opened the PR.

## Decisions

- `started` stays its own problem after the start, so existing clients keep their meaning; `past_deadline` is a new value of `details.problem` (additive).
- The route asks the real clock, so TEST-CS09 picks session times from the current minute. A one-off session ends on its start day, so run `0dd83d3e` let the test skip itself between 21:28 and 21:59 club time. Run `bed3ab5e` found that `yarn guard` blocks the `test.skip`. It replaced the skip: near midnight the session's end is cut to 23:59, and in the two minutes a day when a session would start at 23:59 (21:57 and 21:59 club time) the test waits for the next minute. The test now runs at any time of day.

## Commands and results

Run `bed3ab5e`, on `main` after the cherry-pick (2026-12-15):

- `npx jest src/modules/activities/lib/__tests__/cover-requests.test.ts`: 12 passed.
- `yarn test:integration:vereino --filter TEST-CS09`: 1 passed (1.8 min).
- `yarn test:integration:vereino --filter TEST-CS03`: 1 passed (1.9 min).
- `yarn verify`: all 27 steps passed.
- `yarn guard`: blocked on `test.skip` in TEST-CS09 (`[test-skip]`); fixed as above (no skip), then TEST-CS09, `yarn verify` and `yarn guard` were rerun (results in the PR body).

## Open problems / next steps

- None known.
