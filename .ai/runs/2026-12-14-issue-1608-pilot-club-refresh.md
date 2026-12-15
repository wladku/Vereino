# Run: pilot club refresh — spec and phase 1 (#1608)

- **Date:** 2026-12-14
- **Agent / tool:** Claude Code (claude-opus-5-5), cezar run `518ff61c` (`vereino-issue`), `om-auto-fix-issue` feature route with the repo-local override
- **Trigger:** issue #1608 opened and labelled `cezar` by the owner
- **Spec / issue / branch:** `.ai/specs/2026-12-14-vereino-pilot-club-refresh.md`; #1608; spec branch `docs/issue-1608-pilot-club-refresh-spec`, implementation branch `feat/issue-1608-pilot-club-refresh-seed`
- **Status:** completed (spec PR #1609, phase 1 implementation PR stacked on it)

## Goal

The issue asks for a spec first (design-only, owner choices as Open Questions with defaults), then the build of
`club_core seed-pilot --refresh`, which rolls a pilot club's living history forward to today.

## Steps

1. Duplicate guard: no other queued or running run of #1608. Claimed the issue (assignee, `in-progress`, `🤖` comment naming this run, worktree and branches).
2. FR triage: `seed-pilot` (#968) exists and anchors the history at the first run (Q-PL06, non-goal "re-anchoring"); no refresh exists in code, specs or open PRs. A real, unbuilt feature that extends the implemented pilot seed spec; a new spec is written because the refresh reverses a non-goal of the implemented one.
3. Read the seed: orchestrator, ledger, CLI, the seven contributors, the plan library, the integration fixtures, the generator window and the unsettled reminder query (no lower bound on age).
4. Wrote the spec (three phases: calendar and outlines; fees and messages; nightly job) with Open Questions Q-PF01…Q-PF08 and autonomous defaults; Q-PF07 (the worker as a caller of the shell-only slug lookup, a new environment variable) is Ask First and blocks phase 3 only.
5. A fresh-context subagent reviewed the draft against the code (2 critical, 4 high, 5 medium, 4 low). Applied:
   - the refresh does not run the session generator: its `activities.occurrence.generated` event supersedes external rental requests (e-mail to the renter) and re-applies absence notices (notifications) in a live club; missing sessions are written directly (PF-D08);
   - "touched" is a person's check-off (`actual` set, not in the ledger); declarations stay as declared and the close fills only `actual`, so a ledger-less club still ends with one reminder and the unique (session, person) row is respected;
   - the held sessions and the next session are chosen by date only, so a second refresh of the same day writes nothing;
   - the past match goes to the oldest team group (matches are refused on class groups, Q-PF08);
   - TEST-PF01 lists every shifted column (DST-safe local shift, `generated_until`) and picks a profile whose group 1 does not train the day before;
   - the staging scheduler premise is restated as the issue's report, the club-job alternative is offered in Q-PF07, the `--slugs` multi-line output goes to the BC row, the `item_key` constraint claim was dropped.
6. Opened the design-only spec PR #1609 (`Refs #1608`) with the assumptions comment on the PR and the issue.
7. Phase 1 on `feat/issue-1608-pilot-club-refresh-seed` (stacked on the spec branch):
   - `foundation`: refresh types, `PILOT_REFRESH_STEPS`, `PILOT_REFRESH_FACT_MODULES`, optional `refreshFacts` / `refreshSteps` on the contributor, `seededIds` on the ledger;
   - `club_core`: the pure planner `lib/pilot-seed/refresh.ts` (100 % unit coverage), `services/pilot-refresh.ts`, the CLI mode `--refresh` with `--slug`/`--slugs`;
   - contributors: `groups` (groups, memberships, opponent; adds `Rywal (test)` when needed), `people` (test coaches after decryption, guardians, test parent's wards), `activities` (`services/pilot-refresh.ts`: the direct fill, facts, `refresh_history`, `refresh_upcoming`), `training` (outline facts, session outline, series outline copies);
   - integration tests TEST-PF01 (seeded club moved back 28 days), TEST-PF02 (no ledger), TEST-PF03 (guards, `--slugs`); fixtures `moveClubBack`, `refreshPilot`, `writeRefreshProfile`;
   - docs: `docs/ops/clubs.md` "Refreshing a pilot club", `BACKWARD_COMPATIBILITY.md` row of `seed-pilot`, lesson `session-generator-event-has-side-effects-in-live-clubs`.

## Decisions

- One spec for the refresh, separate from the implemented seed spec: it reverses the seed's non-goal "re-anchoring the history to a later day" and has its own phases; the seed spec gets a changelog row pointing to it.
- The refresh is a mode of `seed-pilot` (PF-D01), so the shell-only slug lookup keeps one caller and the owner's approvals Q-PL01…Q-PL09 cover phases 1–2.
- "Exactly one reminder" needs more than the issue's 28-day close: the reminder query has no lower bound, so an earlier held session or a past one-off would stay a reminder. Untouched planned sessions of any age are closed; missing sessions are created only in the 28 days (Q-PF01).

- TEST-PF01 picks the profile's weekdays so that group 1 never trains the day before the test day: the reminder count then does not depend on the hour the test runs. The "person's" check-off in TEST-PF01 closes the session, because a partially checked-off session is by design another reminder.
- The opponent name a refresh adds lives in `club_core`'s planner and travels in the plan: a value import from `@/modules/foundation` in a `lib/` file loads the services barrel and breaks the pure unit tests.

## Files changed

- `.ai/specs/2026-12-14-vereino-pilot-club-refresh.md` (new)
- `.ai/specs/changelog/2026-12-14-vereino-pilot-club-refresh/2026-12-14-initial-draft.md` (new)
- `.ai/specs/changelog/2026-11-30-vereino-pilot-club-seed/2026-12-14-issue-1608-refresh-spec.md` (new)
- `.ai/runs/2026-12-14-issue-1608-pilot-club-refresh.md` (this log)
- Phase 1: `packages/app/src/modules/foundation/{lib,services}/pilot-seed.ts`, `foundation/index.ts`, `club_core/lib/pilot-seed/{refresh,calendar}.ts`, `club_core/services/{pilot-refresh,pilot-seed}.ts`, `club_core/cli.ts`, `activities/services/{pilot-refresh,pilot-seed-contributor}.ts`, `groups|people|training/services/pilot-seed-contributor.ts`, unit tests, `packages/app/.ai/qa/tests/_fixtures/pilot-seed.ts`, `club_core/TEST-PF01…PF03`, `docs/ops/clubs.md`, `BACKWARD_COMPATIBILITY.md`, `.ai/lessons/session-generator-event-has-side-effects-in-live-clubs.md`, `.ai/specs/changelog/2026-12-14-vereino-pilot-club-refresh/2026-12-14-issue-1608-phase-1.md`

## Commands and results

- `yarn spec-questions:check`, `yarn spec-changelogs:check`: valid.
- Unit: `jest pilot-seed-refresh.test.ts pilot-seed.test.ts` — 24 tests pass; `club_core/lib/pilot-seed/refresh.ts` and `foundation/lib/pilot-seed.ts` at 100 % lines, branches, functions.
- Integration, local (Testcontainers): `yarn test:integration:vereino --filter TEST-PF01` — 1 passed (1.8 m); `--filter TEST-PF02` — 1 passed (1.7 m); `--filter TEST-PF03` — 1 passed (1.8 m).
- `yarn verify`: first run failed at `lint` with two `no-unnecessary-type-assertion` errors in `refresh.ts` (`facts.anchorDate as CalendarDate`); fixed; then `format:check` failed on unformatted new files; `yarn format`; `yarn verify --from format:check` — all steps passed (generate and typecheck passed in the first run; later changes were lint and format only).
- `yarn guard`: no blocking findings.

## Open problems / next steps

- Phase 2 (fees and messages) needs no answer; it waits for phase 1 to merge.
- Q-PF07 (Ask First) was approved by the owner on #1608 on 2026-12-14 (recorded in the spec by #1609); phase 3, the nightly job, follows phase 2.

## CI fix run (PR #1610, 2026-12-14)

- Trigger: `om-auto-fix-pr 1610`; required checks `integration (shard 3/9)`, `(5/9)` and `(9/9)` failed (run 49271567039), each on one of TEST-PF01, PF02, PF03, both attempts, with `error: duplicate key value violates unique constraint "activities_occurrences_slot_unique"` at `_fixtures/pilot-seed.ts:234` (`moveClubBack`).
- Cause: a test-fixture bug, not a product bug. `moveClubBack` moved every session 28 days back in one `update`; Postgres checks the partial unique index `(activity_id, occurrence_date)` row by row, so a weekly session moved onto the date of a later, not yet moved session of the same series. Whether it fails depends on the heap order, which is why the same tests passed locally in the first run. The refresh itself never shifts a session (it creates sessions only on free dates), so the product code is unaffected.
- Fix: `moveClubBack` parks the dates 36 500 days in the past and then brings them forward to the target. Reproduced on a scratch PostgreSQL 17 (11 weekly rows inserted newest first): the single update fails with the same error, the two-step update moves all 11 rows.
- Lesson: `.ai/lessons/bulk-date-shift-meets-a-row-by-row-unique-index.md`.
- Main was not merged: the PR has no conflict with its base `docs/issue-1608-pilot-club-refresh-spec`.
- Local after the fix: `yarn test:integration:vereino --filter TEST-PF01` — 1 passed (1.8 m); `--filter TEST-PF02` — 1 passed (1.8 m); `--filter TEST-PF03` — 1 passed (1.8 m). `yarn typecheck:qa`, `yarn lint`, `yarn format:check`, `yarn qa-texts:check`, `yarn lessons:check` pass; `yarn guard`: no blocking findings.
