# Run — issue #1951: adoption totals in the usage metric catalogue

- **Trigger:** cezar run `f4c36347-be72-4d59-99e7-781c17e5141e` (`vereino-issue`, label `cezar` on #1951), skill `om-auto-fix-issue` with the repo override.
- **Issue:** #1951 (feature, owner-filed; Ask First "additive change to a public contract" approved by the owner on 2026-12-25, recorded in the issue body).
- **Branch:** `feat/issue-1951-adoption-totals-usage-metric-catalogue`.
- **Spec:** none extended. The operator usage statistics spec (`.ai/specs/2026-12-09-vereino-operator-usage-statistics.md`) moved to Enterprise (D-063) and is not extended here; the public side is the `clubUsageCounts.<module>` seams, recorded in `BACKWARD_COMPATIBILITY.md`.

## Steps

1. Duplicate guard: no other queued or running run for #1951. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. `@vereino/core` `usage-metrics.ts`: 9 `adoption.*.total` keys in `ROLLING_USAGE_METRICS`, 6 `adoption.*.added` keys in `EVENT_USAGE_METRICS`, `groups` and `facilities` appended to `USAGE_CONTRIBUTOR_MODULES`, explicit owner lists in `USAGE_MODULE_METRICS`, helpers `countDistinct` and `countNewcomers` (used by `people` and `groups`).
3. Contributors:
   - `people`: `adoption.staff.*` (valid `club_admin` grant or `coach`/`assistant` membership through `groups.directory`; `.added` = staff of the day not staff the day before) and `adoption.guardians_with_account.*` (`lib/usage-adoption.ts`; account created through the new foundation helper `accountIdsCreatedBetween`). The `.added` keys are now counted on non-rolling days too; the sign-in keys still only when rolling.
   - `groups` (new `clubUsageCounts.groups`): participants (first live `participant` membership starting on the day) and groups.
   - `facilities` (new `clubUsageCounts.facilities`): places through the new `clubCorePlaces.placeCounts` (places are `club_core` rows; no cross-module table read), bookings = rentals in `BOOKED_RENTAL_STATUSES` (`requested`, `confirmed`, `done`, `no_show`) plus internal bookings `confirmed`.
   - `activities`: `adoption.sessions.total` (planned or done, starting before the end of the day).
   - `payments`: `adoption.charges.total`, `adoption.payments.total` (same rules as `charges.issued` / `payments.recorded`, up to the end of the day).
4. Tests: core unit tests (catalogue sizes, owners, rolling vs event, helpers), `people/lib/__tests__/usage-adoption.test.ts`; integration test `ISSUE-1951-adoption-usage-counts` with the new probe `_fixtures/usage-counts-probe/probe.mjs`, which calls every registered contributor as the daily club job would, for two clubs, today, yesterday, a future session day, and a non-rolling run.

## Decisions

- **Totals bounded by the day's end** (`created_at < to`, not deleted) so a total on a club day does not include later records; rolling keys are computed only when `request.rolling`, like the existing sign-in keys.
- **"Became staff that day"** = in the staff set of the day and not of the day before (two reads of the same helpers), so no history table is needed.
- **Bookings** leave out requests not accepted (`pending_*`), never booked (`rejected`, `expired`), replaced by a move (`superseded`) and cancelled ones, so a moved rental is counted once.
- **Places via DI**: `facilities` reads `clubCorePlaces.placeCounts` with `hasRegistration`, matching how it already reads opening hours, instead of SQL on `club_core_places`.
- Unit tests stay on pure logic; the DB-reading contributors are covered by the integration test (S13.1), which covers each key, day bounds and a second club as the issue asks.

## Commands and results

- `yarn workspace @vereino/core test` — pass, 100 % coverage.
- `npx jest src/modules/people/lib/__tests__/usage-adoption.test.ts …usage-signins.test.ts` — 8 passed.
- `yarn typecheck` — exit 0.
- `yarn test:integration:vereino --filter ISSUE-1951` — first run failed (`chargesTotal` expected 1, received 2: the staff phone rental also creates a charge through `payments.chargeService`); the test now expects every charge of the club not cancelled, as `GET /api/payments/charges` lists them. Second run: `1 passed (3.4m)`. Rerun after the probe's lint fix: `1 passed (3.1m)`. `yarn guard`: no blocking findings.
- `yarn verify` — first run: every step up to `typecheck:qa` passed, `lint` failed (`@next/next/no-assign-module-variable` in the probe's loop variable `module`); renamed to `moduleId`, `yarn verify --from lint`: `all 23 step(s) passed`.

## Open problems / next steps

- The Enterprise `usage_statistics` module (private) stores and shows the counts; it needs to accept the new keys.

## Follow-up run: main merged in again (om-auto-fix-pr, cezar run bd291daf)

- Trigger: PR #1980 conflicted with `main` after #1950 (club milestones) landed.
- `git merge origin/main` on a detached head at the PR branch: one conflict, the `@vereino/core` import line of `groups/di.ts` (this PR adds `clubUsageCountsToken`, #1950 added `clubMilestonesToken`); resolved by importing both. No other overlap.
- `yarn verify` — `all 28 step(s) passed`.
- `yarn test:integration:vereino --filter ISSUE-1951` — `1 passed (2.4m)`; `--filter ISSUE-1950` (the other side of the conflict) — `1 passed (2.5m)`.
- No open review findings on the PR.
