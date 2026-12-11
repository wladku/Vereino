# Run: restore dark scans of the club-host integration tests (#1395)

- **Trigger:** cezar task `vereino-issue` (om-auto-fix-issue), issue labelled `cezar` by the owner (decision comment 2026-12-10).
- **Issue / branch:** #1395 / `test/issue-1395-restore-dark-club-host-scans` (follow-up of #1392, #1393).

## Steps

1. Duplicate guard: no other queued or running run for 1395. Claimed the issue (assignee, `in-progress`, claim comment naming this run).
2. Confirmed the gap: after #1393 the app is light when no theme is stored; `playwright.config.ts` seeds `om-theme=system` only on its own origin, so the eight tests that run `scanInColorSchemes` on a club host or a second app process (`startClubDomainApp`) scanned light twice. Of the 118 specs that call `scanInColorSchemes` without `prepareForAccessibilityScan`, only these eight leave the config's origin (TEST-C06 and TEST-O09 stay on it).
3. Added `await prepareForAccessibilityScan(page)` as the first step of each scanning test: TEST-GA01, GA02, GA08, GA09, GA12, GP02, GP03, M03. The extra contexts in GA08 and GA12 run no scan and were left as they were.
4. Verified with a temporary, uncommitted assertion in `scanInColorSchemes` (`<html>` has `dark` exactly in the dark pass). With the call removed from M03, the test failed with `landing en dark dark class — Expected: true, Received: false` (the old silent behaviour); with the call, all eight pass.
5. Updated the lesson `dark-scheme-tests-need-a-stored-system-theme`.

## Decisions

- No permanent dark-class assertion in `scanInColorSchemes`: it would touch all 118 scanning specs, which this run cannot all run locally. Left as a suggestion in the PR.

## Files changed

- the eight specs above, `.ai/lessons/dark-scheme-tests-need-a-stored-system-theme.md`, this log.

## Commands and results

- `yarn test:integration:vereino --filter TEST-M03` (with build): 3 passed (2.2m), including TEST-M02 and TEST-M03-secrets, which match the filter.
- Negative check `--filter TEST-M03 --no-build` without the call: TEST-M03 failed on the dark-class assertion (expected).
- `--no-build` runs: TEST-GA01 1 passed, GA02 1 passed, GA08 1 passed, GA09 3 passed, GA12 2 passed, GP02 3 passed, GP03 1 passed. No dark-mode axe violation came up, so nothing to fix or file.
- `yarn verify`: all 27 steps passed.

## Open problems / next steps

- None for this issue. Possible hardening: assert the theme class in `scanInColorSchemes` once the full suite can be run.
