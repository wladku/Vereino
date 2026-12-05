---
title: "After merging main, port the branch's new code to every case main's widened model adds"
modules: ["duties"]
areas: ["module-data", "testing"]
topics: ["merge-main", "parallel-agents", "data-model", "phases"]
---

# After merging main, port the branch's new code to every case main's widened model adds

**Context**: PR #1165 (#1128, duties phase 3: swaps, reminders, unfilled view, help requests) and PR #1163 (#1130, duties phase 5) were built in parallel on the same module. Phase 5 widened `DutySlot`: a slot may now sit on a club event as a whole (`club_event_id`), `occurrence_id`, `group_id` and `section_id` became nullable, the audience gained `event`, and every command started reading the slot's target through `targetOfSlot`. After #1163 merged, `main` into #1165 had eight textual conflicts. The phase 3 files (`commands/swaps.ts`, `services/circle.ts`, `services/open.ts`, `services/reminders.ts`) merged cleanly but still assumed every slot has a session. The typecheck flagged only the nullable ids. Which grant manages an event slot, which day its coordinators are read on, and that the S-D2 page grouped rows by `occurrenceId` were found only by reading main's phase 5 call sites.

**Problem**: When `main` widens a model (a nullable foreign key, a new enum value, a second kind of parent), each branch file that reads the old shape still compiles once `?? ''` or a cast silences the types. But it handles the new case wrongly, and neither branch's tests cover the combination.

**Rule**: When merging `main` into a branch that adds code on a model `main` has since widened, list what `main` changed in the model and its shared helpers (`git diff <merge-base> origin/main -- '**/data/entities.ts' '**/commands/shared.ts' '**/services/*.ts'`). Then route every new read of the branch through `main`'s helper for the new case (here `targetOfSlot`, `isSlotCoordinator`, `clubEventParts`) instead of silencing the types. Prove the combination in `main`'s integration test for the new case (here TEST-VD16 now exercises swap, take-over, help, the unfilled view and the tick on an event slot), and run the branch's own tests again.

**Applies to**: every `merge main` step of `om-auto-fix-pr` and `om-auto-continue-pr`; parallel phase PRs of one spec on one module.
