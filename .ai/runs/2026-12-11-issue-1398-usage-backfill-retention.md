# Run: #1398 — operator usage statistics, phase 3 (E45-S04): backfill and retention

- **Trigger:** cezar `vereino-issue` run `8026a692-7f6a-468b-9171-bc385d7c911c`, 2026-12-11, skill `om-auto-fix-issue` (label `cezar` on #1398).
- **Spec:** `.ai/specs/2026-12-09-vereino-operator-usage-statistics.md` (Ready), *Implementation Phases → Phase 3*. No new table, column, migration, dependency or system-scope read: the backfill reuses the DD-M07 club list (`clubsWithJobState`) that the `AGENTS.md` wording of #1396 already names for `usage-backfill`.
- **Branch:** `feat/issue-1398-usage-backfill-retention`.
- **Duplicate guard:** the only other run for #1398 (`a80a83ee…`, 2026-12-10) had failed; it had stopped because #1396 was not merged yet. #1396 is merged (a77053416), so the dependency is met.

## Steps

1. Claimed the issue (assignee, `in-progress`, 🤖 comment naming this run).
2. Pure rules in `pilot_register/lib/usage-metrics.ts`: `parseBackfillDays` (1–365, default 90), `usageBackfillDays` (the N club days before today, event metrics only, only modules with a missing row), `absentEventMetrics`; `usageRunDays` now shares the event-day helper. Unit tests keep 100 %.
3. System command `pilot_register.usage.backfill` (`commands/usage.ts`), run with a job context in one club's scope: plan, ask the contributors, insert or no-op on the unique key, log in the operator scope (`usage_backfill`, label en/pl).
4. `services/operator-cli.ts` `backfillUsage` and CLI `pilot_register usage-backfill [--days N]`: one JSON line per club (`club`, `pilotId`, `skipped`, `days`, `from`, `to`, `written`, `absent`, `failed`, `dropped`, `problem`) and a summary; a failing club is reported and the command exits non-zero after the other clubs.
5. Retention (REQ-US10): no code prunes usage rows; comments on the `club_core.club.deleted` subscriber and the `club_deleted` command; behaviour unchanged.
6. `docs/ops/clubs.md` section "Usage statistics (backfill, staging pilots, retention)".
7. Integration test TEST-US07.

## Decisions

- **Rolling metrics are never backfilled** (DD-US06): sign-ins cannot be rebuilt for a past day; the backfill plans event metrics only and `sanitizeUsageCounts(…, rolling=false)` drops any rolling value.
- **Phase 2 parts of TEST-US07** (the usage detail page showing the club under "Ended", `usage-status`) are not on `main` (#1397). The test proves the deleted club's rows stay readable through `GET /api/pilot_register/usage/clubs`; the detail page assertion belongs with phase 2.
- **"Clock 25 months later"**: the app clock cannot move, so the test moves club A's rows back 760 days and runs its daily job; no row is removed.
- **No `--tenant/--org` narrowing** of the CLI: the spec defines only `--days`; the test calls the CLI directly with a 10-minute timeout because the first run visits every club in the runner's database.

## Commands and results

- `npx jest src/modules/pilot_register` — 19 suites, 138 tests passed; `pilot_register/lib` 100 % lines/branches/functions.
- `yarn typecheck`, `npx tsc -p .ai/qa/tests --noEmit` — clean.
- `yarn test:integration:vereino --filter TEST-US07` — 1 passed (2.0 min), first run.
- `yarn verify` — first run failed at `lint` (11 `no-non-null-assertion` errors in TEST-US07, one `restrict-template-expressions` in `cli.ts`), then at `i18n:check-hardcoded` (`cli.ts` "club(s) failed" in a thrown message); fixed, then a full run passed all 27 steps.
- `yarn guard` — no blocking findings.
- `yarn test:integration:vereino --filter TEST-US07` after the lint fixes — 1 passed (2.1 min).

## Files changed

`packages/app/src/modules/pilot_register/` (`cli.ts`, `commands/usage.ts`, `commands/pilots.ts` comment, `data/validators.ts`, `lib/usage-metrics.ts` + test, `services/usage.ts`, `services/operator-cli.ts`, `subscribers/club-deleted.ts` comment, `i18n/en.json`, `i18n/pl.json`); `packages/app/.ai/qa/tests/pilot_register/TEST-US07-usage-backfill-retention.spec.ts`; `docs/ops/clubs.md`; spec changelog file; this log.

## Open problems / next steps

- After the deploy: `yarn mercato pilot_register usage-backfill --days 90` once per instance (spec *Rollout*).
- Phase 2 (#1397) adds the detail page; its PR can extend TEST-US07 with the "Ended" detail assertion.
- The spec's status line is left as written (lifecycle only); the PR that lands the last phase sets `Implemented` and moves it.
