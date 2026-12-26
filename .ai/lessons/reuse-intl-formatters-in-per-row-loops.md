---
title: "Reuse an Intl.DateTimeFormat per time zone in any helper that runs once per row"
modules: ["core", "activities"]
areas: ["module-data", "debugging"]
topics: ["intl", "time-zone", "performance-budget", "test-st10"]
---

# Reuse an Intl.DateTimeFormat per time zone in any helper that runs once per row

**Context**: TEST-ST10 (attendance statistics, 500 ms p95 budget, DD-ST01 / Q-ST07) failed now and then on CI runners
with `GET overview` at about 530 ms (#2018). The overview turns every settled session of a coach's 15 seasons (about
1 800) into its club-zone day through `calendarDateInZone` (`packages/core/src/calendar-date.ts`), which built a new
`Intl.DateTimeFormat` on every call. Building a formatter costs about ten times one `formatToParts` call (1 800 calls:
about 115 ms built each time, 13 ms with one reused formatter, on the cezar machine; CI runners are slower).

**Problem**: A helper that looks cheap ("format one date") is called from a loop over sessions, marks or rows. The cost
sits in the constructor, which no query plan or profiler of the SQL shows, and it grows with the data, so a
performance test passes locally and lands just above its budget on a slower shared runner.

**Rule**: A date or number helper that may run once per row keeps its `Intl.*` formatter in a module-level `Map` keyed
by its options (for a day formatter: the time zone) instead of building one per call; an unknown zone still throws
because the constructor runs before anything is cached. Before raising or loosening a performance budget, measure the
read's JavaScript part with the data size of the test: with the cached formatter TEST-ST10's overview p95 fell from
260 ms to 172 ms on the same machine (staff list 221 → 180 ms).

**Applies to**: `@vereino/core` date helpers (`calendarDateInZone`, and any new helper of the same shape), the
attendance statistics service (`activities/services/attendance-stats.ts`), and every read that maps many rows through
a time-zone conversion.
