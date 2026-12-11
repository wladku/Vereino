# Run: #1397 — operator usage statistics, phase 2 (E45-S03)

- **Trigger:** cezar `vereino-issue` run `66323d74-3ac2-479d-9cf1-4c9ada1d25bf`, 2026-12-11, skill `om-auto-fix-issue` (label `cezar` on #1397). The earlier run `6c6fa8a3` stopped because phase 1 (#1396) had not merged; it merged as #1399.
- **Spec:** `.ai/specs/2026-12-09-vereino-operator-usage-statistics.md` (Ready), *Implementation Phases → Phase 2*. Ask First items (the new columns and their migration in the operator scope, the AGENTS.md wording Q-US03, platform charts Q-US13) are approved in the spec's *Resolved Questions*.
- **Branch:** `feat/issue-1397-usage-detail-quiet-weekly`.
- **Duplicate guard:** no other queued or running run for #1397 (the earlier run `6c6fa8a3` is done).

## Steps

1. Claimed the issue (assignee, `in-progress`, 🤖 comment naming this run).
2. `quiet_since`, `quiet_last_notice` on `PilotRecord`; migration generated offline with `yarn db:generate` (additive `alter table … add`), header comment added.
3. Pure libraries with 100 % unit coverage: `usage-quiet.ts` (threshold `VEREINO_USAGE_QUIET_DAYS`, watched rows, quiet on the recorded day, the spell's move, e-mail keys, who is e-mailed), `usage-weekly.ts` (ISO week, the week a run covers, the lines and their order), `usage-summary.ts` (periods, headline values, medians per group), `usage-detail.ts` (range, periods by day/week/month, series); `usage-list.ts` gained `quietSince`, the `quiet` filter and the `quiet` sort.
4. The command `pilot_register.usage.update_quiet`, run after `record_day` in the daily job (its failure joins `usage.problem`); the e-mails `usage_quiet_started|reminder|back` through the foundation dispatch in the club's scope (as the register's other operator e-mails); events `pilot_register.usage.quiet_started|quiet_ended`; removing a staging pilot mark clears the quiet state without an e-mail.
5. The worker `pilot_register:weekly-summary` (scheduled-job scope guard + operator scope equality), its schedule upserted by `init-operator-scope`, the e-mail `usage_weekly` enqueued in the operator scope; `pilot_register usage-status`.
6. Routes `GET /api/pilot_register/usage/summary`, `GET /api/pilot_register/usage/clubs/{id}` (error code `usage_range_too_long`); pages `/backend/operator/usage/summary` and `/backend/operator/usage/[pilotId]` with the platform `LineChart`/`BarChart` and a table toggle per chart; the list's quiet column, "Gone quiet" toggle and "Compare" link; a list row now opens the club's usage page, which links to the register row; the register row links to its usage. i18n en/pl; isolation inventory entries; AGENTS.md wording for the weekly job.
7. Integration tests: TEST-US03 extended to the new routes and pages; TEST-US04 gained the comparison and club detail (its helpers moved to `_fixtures/pilot-register.ts`); new TEST-US05 (quiet e-mails) and TEST-US09 (weekly summary, with the probe `_fixtures/usage-weekly-probe/probe.mjs`).

## Decisions

- **"Production" for the e-mails** is the register's own `registerMayAct` (production, or the integration runner's allow flag that the boot check refuses on deployed hosts), so the tests can exercise the counted path; a counted row where the register does not act moves its flag but sends nothing (`operator: not_allowed`).
- **Quiet on the recorded day:** the latest stored `staff_days_since_signin` is carried forward to the recorded day (a missed day does not reset the count); without any staff value the watch start rule of the spec applies.
- **The spell's day** is the club's "today" at the run (the mockup's "Gone quiet since"); reminders are due on the first run on or after `quietSince + 7·n`.
- **Weekly summary:** the 7 club days ending the day before the run, keyed by that week's ISO week (on a Monday run: the week just ended); in Polish (`init-operator-scope` defaults to pl; the operator tenant stores no language); counted clubs of deleted clubs are left out.
- **Comparison:** sums scaled to 7 days for "per week" values; the attendance share in percent; every group listed, also with no club.
- **Charts:** the platform `BarChart` for the usage metrics (gaps stay gaps and a lone value stays visible), the platform `LineChart` for the monthly active players; the legend shows the translated metric names (the chart keys are the labels, since the platform legend prints the keys).
- **A list row opens the club's usage page** (J-US01 step 3), which links to the register row; TEST-US04 updated accordingly.
- **Default sort of the usage list** is now `quiet` (quiet first, then club name), as the spec's UI contract says; the route shipped yesterday in #1399 and only the operator's own page reads it.
- **Testing time without a clock:** TEST-US05 moves the club instead of the clock (spell start and staging mark set back in the row; the club's time zone switched from UTC−12 to UTC+14 for a second spell on a later club day). TEST-US09 runs the worker in a probe process with a private queue and reads the decrypted e-mail params through the platform's `findWithDecryption`; "next week with the flag off" is the same week run again after removing that week's dispatch.

## Commands and results

- `yarn generate`, `yarn db:generate` (pilot_register: one migration; no other module changed).
- `npx jest src/modules/pilot_register/lib --coverage` — 154 tests passed; every `usage-*` file 100 % statements/branches/functions/lines.
- `npx jest src/modules/pilot_register --coverage=false` — 23 suites, 163 tests passed.
- `yarn typecheck`, `npx tsc --noEmit -p .ai/qa/tests` — clean.
- `npx eslint <changed files>` — first run: 1 error (`no-unnecessary-type-assertion` in `commands/usage.ts`), fixed.
- `yarn test:integration:vereino --filter <id>`, one id per run: TEST-US05 1 passed; TEST-US09 first failed (`[internal] the probe failed: Error: [internal] foundation_dispatches has no entity`: the probe read the MikroORM metadata listing as a plain object, it is a `Map`), fixed, then 1 passed; TEST-US04 2 passed; TEST-US03 1 passed; ISSUE-628 (cross-club isolation, the inventory changed) 1 passed. The TEST-US04 screenshots showed the sign-in line chart empty: a line with gaps draws nothing for a value between two gaps, so the usage charts became bar charts (the monthly active players stay a joined line); at 375 px the quiet column was cut off by the table, so the quiet tag moved into the group cell (TEST-US04 asserts it at 375 px); TEST-US04 rerun: 2 passed.
- `yarn verify` — first run failed at `glossary:check` (3 Polish texts used the retired "zajęcia"; now "Terminy", as phase 1); `yarn verify --from glossary:check` passed the remaining 15 steps; then one full `yarn verify`: all 27 steps passed. `yarn guard`: no blocking findings (warning: `AGENTS.md` changed, the approved Q-US03 wording).

## Files changed

`packages/app/src/modules/pilot_register/**` (entity, migration + snapshot, libs + tests, commands `usage.ts`, `pilots.ts`, services `usage.ts`, `usage-weekly.ts`, `daily.ts`, `operator-cli.ts`, `operator-scope-init.ts`, worker `weekly-summary.ts`, routes, pages, components, e-mail templates, notifications, events, di, cli, i18n, validators, error codes); `AGENTS.md`; QA tests and fixtures under `packages/app/.ai/qa/tests` (`pilot_register/TEST-US03`, `US04`, `US05`, `US09`, `_fixtures/pilot-register.ts`, `_fixtures/usage-weekly-probe/probe.mjs`, `_fixtures/isolation/inventory/pilot_register.json`); the spec changelog file; this log.

## Next steps

- After the deploy: rerun `yarn mercato pilot_register init-operator-scope` on each instance to register the weekly schedule.
- Phase 3 (E45-S04): `usage-backfill` and the retention proof.
