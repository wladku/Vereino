---
title: "A leave read only from memberships overlapping a window can never be before that window"
modules: ["payments", "groups"]
areas: ["module-data"]
topics: ["course-fees", "memberships", "dead-code", "manual-qa"]
---

# A leave read only from memberships overlapping a window can never be before that window

**Context**: The course leave settlement of PR #1519 (#1492) read a participant's memberships through `membershipsOf(…, { from: term.validFrom, to: term.validTo })`. A membership that ended before the term start does not overlap the term, so the leave day was null and the "leave before the term" branch (`leftOn < fee.validFrom`) of `settleCourseLeave` and `courseLeaveApplies` was dead code. The unit tests passed because they called the pure functions with `beforeTerm: true` directly; the owner's manual QA found that no child who left before the term ever got a proposal.

**Problem**: A pure function tested with a hand-made input proves nothing about a branch the service can never reach. A read narrowed to a window silently decides which cases exist.

**Rule**: When a branch depends on a date lying outside a window (before the term, after the season), read the data from before the window too (`COURSE_LEAVE_HISTORY_FROM` in `payments/lib/course-leave.ts`) and keep values that must stay window-bound (the join day) on the in-window subset (`courseJoinDay`). Prove such a branch with an integration test that drives it through the real read, not only with a unit test that sets the flag.

**Applies to**: `payments/services/course-leaves.ts` (`leaveOf`), `payments/services/course-overview.ts`, any service that derives a state from memberships or periods read through a date window.
