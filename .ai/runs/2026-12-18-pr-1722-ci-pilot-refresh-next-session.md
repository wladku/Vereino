# Run: PR #1722 — required check `integration (shard 6/10)` red (TEST-PL08)

- **Trigger:** cezar `vereino-pr` run (om-auto-fix-pr) for PR #1722 (issue #1699): the required check `integration
  (shard 6/10)` failed on head `6d587cc40` (run 50170905533).
- **Branch:** `feat/issue-1699-sign-up-form-documents`, worked on a detached HEAD at its origin tip, pushed with
  `git push origin HEAD:feat/issue-1699-sign-up-form-documents`.
- **Spec:** `.ai/specs/implemented/2026-12-14-vereino-pilot-club-refresh.md` (PF-REQ-06).

## Steps

1. Duplicate guard: no other queued or running run for #1722/#1699.
2. Read the shard-6 log: one failure, `TEST-PL08` (both attempts), at `TEST-PL08-pilot-seed-lifts.spec.ts:178`: the
   second refresh of the day printed `status: "refreshed"` with `counts.Attendance.created = 2` instead of
   `unchanged`. The test and the pilot refresh are not in this PR's diff; the CI failure ledger (#410) lists it once,
   on this PR only.
3. Merged `origin/main` (one commit, `aeb278a1c`), no conflicts.
4. Reproduced locally with `yarn test:integration:vereino --filter TEST-PL08` at 01:03 Europe/Warsaw on Friday
   2026-12-18: failed the same way on both attempts.
5. Root cause: the example profile trains group 1 (Żaki) Monday/Wednesday and group 2 (Orliki) Tuesday/Thursday. On a
   Friday (or Saturday) anchor neither group trains today or tomorrow, so the first refresh adds the one-off training
   tomorrow (Saturday 2026-12-19) for group 1. `nextSessionOf` took the first planned, not-away session after the
   anchor; on the second run that was the new one-off, so the plan declared two absences on it. Date-dependent: it
   fails only on the anchors where the refresh writes the one-off, so it will fail on `main` and every PR on those days.
6. Fix: `nextSessionOf` (`club_core/lib/pilot-seed/refresh.ts`) takes the first planned **series** session after the
   anchor (series sessions are written by the fill in the facts step, before any choice), never a one-off. Spec
   PF-REQ-06 says so now (changelog file `2026-12-18-pr-1722-next-session-series-only.md`).
7. Unit tests: a helper case (one-off and away sessions are never the next session) and a two-run plan test (the second
   plan, fed the first plan's absences and the one-off tomorrow, plans no absence); the summary fixture that used
   matches as the groups' only upcoming sessions now has series sessions.
8. Lesson `pilot-refresh-choices-ignore-rows-the-refresh-writes`.

## Decisions

- Fixed in this PR rather than a separate one: the required check blocks this PR, the cause is a real date-dependent
  bug (not a flake), and the change is one filter in pure planner code with its unit tests; no contract, route,
  migration or dependency changes (no Ask First item).
- Kept `!session.away` next to the new `session.series` filter, so an away series (none today) still never counts.

## Commands and results

- `npx jest src/modules/club_core/lib/__tests__/pilot-seed --coverage=false` (before the fixture update): 1 failed
  (`summarises what the club already had when the plan adds nothing`, the matches-only fixture), after: 11 suites, 106
  tests passed.
- `yarn lessons:check`, `yarn spec-changelogs:check`: valid.
- Before the fix, `yarn test:integration:vereino --filter TEST-PL08` (local, 2026-12-18 01:03 Europe/Warsaw): 1
  failed, both attempts: `Expected status "unchanged"`, received `"refreshed"` with `"counts":{"Attendance":{"created":2,"existing":0}}`.
- `yarn typecheck`: exit 0. `jest src/modules/club_core/lib --coverage` on `refresh.ts`: 514 tests passed, 100 % lines,
  branches, functions.
- `yarn guard`: no blocking findings (one warning: `AGENTS.md` changed — the PR's own earlier change, not this run's).

## Results

Local integration runs after the fix (same Friday anchor that failed before), one id per run:

| Test | Result |
|---|---|
| TEST-PL08 | 1 passed (2.2m) |
| TEST-PF01 | 1 passed (2.0m) |
| TEST-PF02 | 1 passed (2.0m) |
| TEST-PL04 | 1 passed (2.0m) |

## Open problems / next steps

- None beyond CI on the pushed head.
