---
title: "A pilot refresh choice never picks a kind of row the refresh itself writes, or the second run of the day writes again"
modules: ["club_core", "activities"]
areas: ["module-data", "debugging"]
topics: ["pilot-seed", "idempotency", "date-dependent-test"]
---

# A pilot refresh choice never picks a kind of row the refresh itself writes, or the second run of the day writes again

**Context**: PR #1722 (2026-12-18): `TEST-PL08` failed on CI shard 6 and locally, on a Friday anchor only. The second
`seed-pilot --refresh` of the day answered `refreshed` with two new `Attendance` rows instead of `unchanged`. With the
example profile (group 1 trains Monday and Wednesday, group 2 Tuesday and Thursday) neither group trains on Friday or
Saturday, so the first run added the one-off training tomorrow for group 1. The planner's `nextSessionOf` took "the
first planned session after the anchor" — on the second run that was the new one-off, which then got the two declared
absences meant for the next session. The run's own keys (`refresh:<anchor>:absence:<occurrence>:<person>`) did not
help: the occurrence id was new.

**Problem**: The refresh plans from facts read before it writes. Any choice made from the facts ("the next session",
"the latest match", "a free day") that can match a row the same plan writes later in the run is stable only until that
row exists: the next run picks the new row and plans writes the first run did not. The fault shows only on the days
the refresh adds that row (here the anchor weekdays without a session today or tomorrow), so a test passes for days and
then fails on CI and on every PR at once.

**Rule**: A refresh (or seed) choice filters to rows the refresh never writes in the same step order — for the next
session, a planned *series* session (`series: true`; the fill writes series sessions in the facts step, before any
choice), never a one-off (training tomorrow, matches, the lifts demo's near away match). When a new kind of one-off is
added to the plan, check every `nextSessionOf`-like choice against it, and cover it with a unit test that plans twice:
the second plan, fed the first plan's writes as facts, plans nothing.

**Applies to**: `packages/app/src/modules/club_core/lib/pilot-seed/refresh.ts` (`nextSessionOf`, `oneOff`, matches,
lifts demo), the activities refresh steps, `TEST-PL08`, `TEST-PF01`, `TEST-PF02`.
