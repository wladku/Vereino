---
title: "A bulk date shift on a table with a non-deferrable unique index moves the rows in two steps"
modules: ["activities", "club_core"]
areas: ["testing", "module-data", "debugging"]
topics: ["unique-index", "integration-fixtures", "date-shift"]
---

# A bulk date shift on a table with a non-deferrable unique index moves the rows in two steps

**Context**: PR #1610 (#1608) added `moveClubBack` to `packages/app/.ai/qa/tests/_fixtures/pilot-seed.ts`, which moved every session of a pilot club 28 days back with one `update activities_occurrences set occurrence_date = occurrence_date - interval '28 days'`. TEST-PF01, PF02 and PF03 all failed in CI on both attempts with `duplicate key value violates unique constraint "activities_occurrences_slot_unique"`.

**Problem**: Postgres checks a unique index that is not `DEFERRABLE` (and a partial unique index never is) row by row during the statement, not at its end. A weekly series has a session on every date of the shift's multiple, so a row moved back lands on the date of a later session of the same activity that the same statement has not moved yet. The single update is correct as a set and still fails, depending on the physical row order.

**Rule**: To shift the dated rows of one key by N days, park them outside every live date first and then bring them to the target: `set d = d - N - PARK` followed by `set d = d + PARK` (PARK far beyond the data, for example 36 500 days). Neither step can collide with an unmoved row. The same applies to any `(key, position)` unique index (sort orders, slot numbers).

**Applies to**: integration fixtures and operator commands that shift `activities_occurrences.occurrence_date` (`activities_occurrences_slot_unique`) or any other column under a partial or non-deferrable unique index.
