---
title: "A job command called from inside a transaction sees only committed rows: run it in a later step, and test coach reads through the coach calendar"
modules: ["club_core", "activities", "training"]
areas: ["module-data", "testing"]
topics: ["job-commands", "transactions", "pilot-seed", "acl", "integration-tests"]
---

# A job command called from inside a transaction sees only committed rows: run it in a later step, and test coach reads through the coach calendar

**Context**: Phase 2 of the pilot club seed (#968) writes the series of a club and then needs the session generator
(`activities.occurrences.generate`) to fill them, and writes a series outline and then needs
`training.outlines.sync_sessions` to copy it. TEST-PL04 then read the seeded calendar as the test coach through
`GET /api/activities/occurrences` and got 403 `activities.view`.

**Problem**: Job commands run through the command bus open their own transaction on a forked EntityManager. Called
inside a pilot seed step (one transaction per step), they cannot see the rows the step has written but not committed:
the generator finds no series and the copy finds no outline, silently, with no error. Separately, the club `coach`
role holds `activities.coach`, not the panel feature `activities.view` (`packages/core/src/roles.ts`), so the panel's
session list and session detail answer 403 to a coach.

**Rule**: Put a job command that needs records written in the same run into the next step (the pilot seed has
`activities.calendar` → `activities.sessions` and `training.outlines` → `training.outline_copies`), and adopt by
natural key what the job committed when the ledger misses it. In integration tests, read a coach's sessions through
`GET /api/activities/calendar?as=coach&from&to` (what Today and the coach calendar use) and the attendance list
`GET /api/activities/occurrences/{id}/attendance`; use the occurrences list only for a coordinator or administrator.

**Applies to**: `club_core seed-pilot` contributors (`*/services/pilot-seed-contributor.ts`), any service that calls a
job command after its own writes, integration tests signed in as a coach.
