---
title: "A re-runnable plan that picks the next row counts the rows it adds itself"
modules: ["club_core", "activities"]
areas: ["module-data", "testing"]
topics: ["idempotency", "pilot-seed", "date-dependent-tests"]
---

# A re-runnable plan that picks the next row counts the rows it adds itself

**Context**: `seed-pilot --refresh` (#1608) builds one plan from facts read before any write and must print `unchanged` on a second run the same day. It declared two absences on each group's "next session" (first planned session after the anchor) and, in the same plan, added a one-off training tomorrow when groups 1 and 2 had no session today or tomorrow. The first run declared the absences on a later series session; the second run saw the new one-off as the next session and declared two more (#1724). TEST-PL08 passed on its own PR and failed on other weekdays, because only some anchors plan the one-off.

**Problem**: Natural keys that embed the chosen row (`absence:<occurrenceId>:<person>`) make every write idempotent on its own, but not the choice: when the plan itself creates a better candidate, the next run's choice moves and the keys are new. Tests anchored on the real date hide it on the day they were written.

**Rule**: When a plan chooses a target by a rule over existing rows ("next", "latest", "first free") and the same plan creates rows of that kind, evaluate the rule over existing plus planned rows; address a planned target by its natural key and resolve its id from the ledger after the write (as `liftsDeclarations` with `matchKey`, and `absences[].sessionKey`). Cover it with a unit test that runs the plan twice: once on the facts, once on the facts plus what the first plan wrote, and assert the second plan writes nothing. For a CLI test anchored on "today", ask which weekdays change the plan.

**Applies to**: `club_core/lib/pilot-seed/refresh.ts` (`nextRefreshSession`), `activities/services/pilot-refresh.ts`, any seed or refresh plan with natural-key ledger writes.
