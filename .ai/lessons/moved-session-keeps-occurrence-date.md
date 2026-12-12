---
title: "A moved session keeps its slot date: report by the club-zone date of start_at"
modules: ["activities"]
areas: ["module-data", "testing"]
topics: ["occurrence-date", "reports", "time-zone"]
---

# A moved session keeps its slot date: report by the club-zone date of start_at

**Context**: The PZPN exports (#684) first filtered sessions by `occurrence_date` and printed it as the session's date.
TEST-O08 moves a session with `PATCH /api/activities/occurrences/{id}` (and `startNow` in `_fixtures/attendance.ts`
does the same); the move changes `start_at` / `end_at` but leaves `occurrence_date` at the series slot, so the file
would have shown a day the session did not run. Again on #1420 (absence notices): the first draft selected a notice's
covered sessions by `occurrence_date`, so a session moved out of a notice's range kept the child excused and one moved
into it was never covered; TEST-AN03 moves sessions in and out to pin it. A third time on #1423: the declaration
share (`services/declaration-share.ts`) still filtered on `occurrence_date`, so TEST-AN07 had to ask for a period
around the slot date; it now filters on `start_at` and the test asks for the day the session ran. The same run found
the coach units report (`services/coach-units.ts`) and the pilot's leading indicators (`services/pilot-indicators.ts`)
with the same filter; #1453 moved both to `start_at` (E06-S14 moves a session across the month's edge, E27-S03 asks
for the days the sessions ran and for their slot days).

**Problem**: `occurrence_date` is the slot key of the series (generation, idempotency, rosters by slot), not the day
the session happens. A report or export that reads it misplaces every moved session, and a test that moves sessions
with `startNow` hides it only when the move stays on the same day.

**Rule**: For anything a person reads as "when it happened" (reports, exports, calendars), filter the period on
`start_at` between `zonedInstant(from, '00:00', tz)` and `zonedInstant(to + 1 day, '00:00', tz)` and print
`calendarDateInZone(start_at, tz)`. In tests, compute expected dates and times from the session's `startAt`
(`zoneDate`, `wallTime` in `_fixtures/activities.ts`), never from the day it was created on.

**Applies to**: `packages/app/src/modules/activities/services/*` reads of `Occurrence` (reports, exports, the declaration share, the absence
notices' covered sessions in `services/absence-notices.ts`, the coach units report and the pilot indicators; the roster check stays on the slot date), integration
tests that call `moveOccurrence` or `startNow`.
