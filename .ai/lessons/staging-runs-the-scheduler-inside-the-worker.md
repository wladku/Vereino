---
title: "Staging and production run the platform scheduler inside the async worker; a system job needs only a schedule row"
modules: ["scheduler", "foundation", "club_core", "platform"]
areas: ["architecture", "module-data"]
topics: ["scheduler", "queue-workers", "bullmq", "deploy", "system-scope"]
---

# Staging and production run the platform scheduler inside the async worker; a system job needs only a schedule row

**Context**: #1608 phase 3 (2026-12-15). The issue said "staging has no scheduler service", and the spec left open
whether the nightly pilot refresh needed a new service. Checked in the code: `scripts/vereino-worker.sh` (Railway's
worker and the VPS `worker` service) sets `QUEUE_STRATEGY=async`; with it the scheduler module's `di.ts` registers
`BullMQSchedulerService`, syncs every enabled `scheduled_jobs` row into BullMQ repeatable jobs once per process when
the container is created, and `SchedulerService.register`/`unregister` keep BullMQ in step. The worker
(`queue worker --all`) then processes `scheduler-execution` and the target queues. That is how the 06:00 and 09:00 club
jobs already run there. `@open-mercato/queue` itself has no repeatable-job API.

**Problem**: "No scheduler service" reads as "nothing runs on a timer", which leads to a host cron, an extra service or
a hand-rolled `setInterval` in a worker — none of which is needed. Only the local strategy (`yarn dev`, the integration
runner) needs `mercato scheduler start` to poll.

**Rule**: For a timed job that is not per club (a club job belongs in the many-clubs sweep), register one system-scope
row through `schedulerService.register` (`scopeType: 'system'`, a stable id from `stableScheduleUuid(<key>)`,
`sourceType: 'module'`, `sourceModule` = the worker's module, `targetQueue` = the worker's queue), and make the handler
read nothing from the payload's scope. Register it from a shell command (the worker start script for an
environment-gated job, as `club_core pilot-refresh-nightly schedule`), and let a run that finds the job switched off
remove its own schedule.

**Applies to**: `packages/app/src/modules/*/workers/**`, `foundation/services/register-module-schedule.ts`,
`club_core/services/pilot-refresh-nightly.ts`, `scripts/vereino-worker.sh`, `docs/ops/deploy.md`.
