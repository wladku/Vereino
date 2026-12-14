# Run: issue #1592 — a cover request opens only until the 2-hour deadline

- **Goal and trigger:** cezar run `0dd83d3e` (`vereino-issue`, label `cezar` on #1592), `om-auto-fix-issue`. Implement the owner decision recorded on #1592 (2026-12-14): option (a) and the "still open" nit.
- **Spec:** `.ai/specs/2026-12-13-vereino-coach-substitutions-and-settlement.md` (BR-CS1, BR-CS5, TEST-CS09).
- **Branch:** `feat/issue-1592-cover-request-deadline-absence`.

## Steps

1. Duplicate guard: no other run for #1592. Claimed the issue (assignee, `in-progress`, `🤖` comment naming the run).
2. The code this issue changes (`activities/lib/cover-requests.ts`, `commands/cover-requests.ts`) exists only in PR #1591 (#1581), still open when the run started. The run built the change on top of #1591's head and moved it onto `main` once #1591 merged, so the PR shows only this change.
3. `coverOpenProblem` returns `past_deadline` from the deadline (2 hours before the start) until the start; `started` after it. `canAskForCover` hides the button through it. Unit tests cover 2 h + 1 min (open), exactly 2 h and 2 h − 1 min (refused).
4. Job `activities:cover-requests`: the "still open" notice goes out only while the requester still coaches the planned session (`held`).
5. Route OpenAPI text, error-code comment and the `cover_not_allowed` message (en, pl) name the deadline; the spec's BR-CS1 and BR-CS5 record the rules, TEST-CS09 is added to the test table, and a changelog file records the change.
6. New integration test `TEST-CS09-cover-request-deadline.spec.ts`: two sessions at club-zone (Europe/Warsaw) wall times taken from the real clock, 2 h + 1…2 min and 2 h − 0…1 min ahead; the first opens, the second answers 422 `cover_not_allowed`, problem `past_deadline`, and no request is left behind.

## Decisions

- `started` stays its own problem after the start, so existing clients keep their meaning; `past_deadline` is a new value of `details.problem` (additive).
- The route asks the real clock, so TEST-CS09 picks session times from the current minute. Between 21:28 and 21:59 club time one session would cross midnight; the test skips itself then with a stated reason.

## Commands and results

See the PR body for the final list (unit tests, `yarn verify`, integration tests).

## Open problems / next steps

- None known.
