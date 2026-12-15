# Run: pilot club refresh — phase 3, the nightly worker job (#1608)

- **Date:** 2026-12-15
- **Agent / tool:** Claude Code (claude-opus-5-5), cezar run `2e32f398` (`vereino-issue`), `om-auto-fix-issue` with the repo-local override
- **Trigger:** issue #1608 queued again after phase 2 (#1616) merged; the owner approved Q-PF07 on #1608 (2026-12-14)
- **Spec / issue / branch:** `.ai/specs/implemented/2026-12-14-vereino-pilot-club-refresh.md` phase 3; #1608; `feat/issue-1608-nightly-worker-job`
- **Status:** see *Results*

## Goal

Phase 3 of the refresh spec: a nightly job at 04:00 Europe/Warsaw that runs `seed-pilot --refresh` for the clubs in
`VEREINO_PILOT_REFRESH_SLUGS` on staging, off when the variable is empty, refused on production; TEST-PF05; docs.

## Steps

1. Duplicate guard: no other queued or running run of #1608 (`/api/v1/runs`). Claimed the issue (`in-progress`, `🤖` comment naming this run, worktree and branch). Owner approval of Q-PF07 (Ask First: worker caller of the shell-only slug lookup, new variable) is recorded on #1608.
2. Checked whether staging runs the scheduler: `scripts/vereino-worker.sh` sets `QUEUE_STRATEGY=async`; the scheduler's `di.ts` then syncs `scheduled_jobs` into BullMQ repeatable jobs at container start and the worker processes them (the 06:00/09:00 club jobs run this way). `@open-mercato/queue` has no repeat API. So no extra service is needed; the job is a system-scope schedule row.
3. `club_core/lib/pilot-seed/nightly.ts` (pure): names, cron, time zone, `pilotRefreshNightly(env)` → `off` / `refused` (the seed's staging allow-list) / `invalid` (more than 20 slugs) / `on` with slugs; unit tests at 100 %.
4. `club_core/services/pilot-refresh-nightly.ts`: `syncPilotRefreshSchedule` (register the system-scope cron schedule, or remove it when not on) and `runNightlyPilotRefresh` (each slug through `runPilotRefresh`, a failure logged and the next club run; when off/refused/invalid, refresh nothing and remove the schedule). `foundation/index.ts` exports `stableScheduleUuid` and `SchedulerServiceLike`.
5. Worker `club_core/workers/pilot-refresh.ts` (`club_core:pilot-refresh`, queue `club_core-pilot-refresh`), CLI `club_core pilot-refresh-nightly schedule|run`; `scripts/vereino-worker.sh` runs `schedule` while the variable is set (a failure never stops the worker).
6. Boot check: `VEREINO_PILOT_REFRESH_SLUGS` refused on any host whose marker is not `staging` (`notStagingHost`), tests.
7. Docs: `docs/ops/clubs.md` (the nightly refresh on staging), `docs/ops/deploy.md` variable row, `.env.example`, `AGENTS.md` caller line, `BACKWARD_COMPATIBILITY.md` (the new CLI, variable, worker and schedule). Spec: phase 3 as built, staging scheduler finding, TEST-PF05 row, acceptance ticked, status `Implemented`, moved to `implemented/` (links fixed); changelog file; lesson `staging-runs-the-scheduler-inside-the-worker`.
8. TEST-PF05 integration test (CLI): schedule off/on, the row's shape, production refused and schedule removed, run refreshed then unchanged, emptied variable removes the schedule.

## Decisions

- Registration from the worker start script, not from module DI: DI runs in every process (app, CLI); the start script is the one place that is "the worker at start". Removal happens in the run itself, so emptying the variable needs no extra boot work on production.
- `run` CLI subcommand calls the same function as the handler, so TEST-PF05 exercises the handler's code without waiting for 04:00.
- Spec moved to `implemented/` with this last phase; the staging exit-gate check (the 04:00 log) can only happen after deploy and is noted on the PR.

## Results

See the PR body for the command results (unit tests, typecheck, boot-check tests, TEST-PF05, `yarn verify`, `yarn guard`).

## Open problems / next steps

- After merge: set `VEREINO_PILOT_REFRESH_SLUGS` on the staging worker and check the 04:00 log lines (`Nightly pilot refresh`).
