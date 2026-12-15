# Run: pilot club refresh — phase 2, fees and messages (#1608)

- **Date:** 2026-12-15
- **Agent / tool:** Claude Code (claude-opus-5-5), cezar run `4a3c558a` (`vereino-issue`), `om-auto-fix-issue` with the repo-local override
- **Trigger:** issue #1608 queued again after phase 1 (#1610) merged
- **Spec / issue / branch:** `.ai/specs/2026-12-14-vereino-pilot-club-refresh.md` phase 2; #1608; `feat/issue-1608-pilot-refresh-fees-messages`
- **Status:** see *Results*

## Goal

Phase 2 of the refresh spec: steps 7 (fees) and 8 (messages) of `seed-pilot --refresh`, their output counts, docs, and
TEST-PF04.

## Steps

1. Duplicate guard: no other queued or running run of #1608. Claimed the issue (`in-progress`, `🤖` comment naming this run, worktree and branch). The spec (#1609) and phase 1 (#1610) are merged; phase 3 waits for phase 2 (owner's order).
2. Read the phase 1 orchestrator, planner and contributors and the seed's payments and communication contributors.
3. `foundation`: refresh facts gain `guardiansOf` (people), `hasFees`, `generatedPeriods`, `previousMonth` (payments), `lastThreadDateOf` (communication); the plan gains `fees` and `threads`; `PILOT_REFRESH_STEPS` adds `payments.refresh_fees` and `communication.refresh_messages`, `PILOT_REFRESH_FACT_MODULES` adds `payments` and `communication`.
4. `club_core`: a pure planner `lib/pilot-seed/refresh-fees-messages.ts` (fees: generate the anchor's month unless it has a month's generation — an undone one counts, as for the daily job — or the club has no fee; pay a fully open previous month except three persons drawn from the anchor's month, never the test parent's wards; messages: one thread per found group without a thread from the last 7 days), refresh thread texts in `messages.ts`, wired into `buildRefreshPlan`, `refreshPlanKeys`, `refreshPlanCounts`.
5. `payments`: `refreshFacts` and step `payments.refresh_fees` (generation through `writeGeneration` with `automatic` under the generation lock, re-checked under the lock; payments through the seed's payment path, refactored to `payCharge`); `communication`: `refreshFacts` and step `communication.refresh_messages` (the seed's thread writer refactored to `insertThread`); `people`: every guardian per participant.
6. Docs `docs/ops/clubs.md` (what a refresh writes, output counts, what the coach sees); spec 4.9 wording; changelog entry.
7. Integration: TEST-PF04 (fees "a month later" and threads); the fixture's `moveClubBack` now also moves threads (as the spec's TEST-PF01 lists), so TEST-PF01 and TEST-PF02 rerun.

## Decisions

- A refresh thread is dated 09:00 on the anchor day, or at the run's instant when the run is earlier: the nightly run (phase 3, 04:00) must not date a thread in the future.
- The refresh thread texts are a new fixed list rotated by the anchor date: the seed's own threads name a season start and a match "in two weeks", which are stale on a later day.
- The transfer title of a refresh payment is `Składka <YYYY-MM>` without the child's name: names are the people module's (encrypted) data and the plan carries ids only.
- "A thread from the last 7 days" compares the club-zone date of the group thread's creation with the anchor minus 7 days, so the choice depends on the date only.

## Files changed

See the PR diff: `foundation/lib/pilot-seed.ts`, `foundation/index.ts`, `club_core/lib/pilot-seed/{refresh,refresh-fees-messages,messages}.ts` + tests, `payments/services/pilot-seed-contributor.ts`, `communication/services/pilot-seed-contributor.ts`, `people/services/pilot-seed-contributor.ts`, `_fixtures/pilot-seed.ts`, `TEST-PF04`, `docs/ops/clubs.md`, the spec and its changelog.

## Results

- Unit: `npx jest src/modules/club_core/lib/__tests__ src/modules/foundation/lib/__tests__/pilot-seed.test.ts` — 470 passed; `refresh-fees-messages.ts`, `messages.ts`, `refresh.ts`, `foundation/lib/pilot-seed.ts` at 100 % lines, branches, functions.
- Integration (local, one id per run): `yarn test:integration:vereino --filter TEST-PF04` — 1 passed (2.0m); `TEST-PF01` — 1 passed (2.2m); `TEST-PF02` — 1 passed (2.1m); `TEST-PF03` — 1 passed (2.2m).
- `yarn verify` — all 27 steps passed (after one fix: the new unit test first imported `@/modules/foundation/lib/pilot-seed`, which the module boundary rule refuses, and `@/modules/foundation` cannot load in jest; the test now builds its facts literally). `yarn guard` — no blocking findings.

## Open problems / next steps

- Phase 3 (the nightly worker job for `VEREINO_PILOT_REFRESH_SLUGS`, Q-PF07 approved) after this PR merges.
