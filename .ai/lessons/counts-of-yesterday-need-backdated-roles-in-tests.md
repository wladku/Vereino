---
title: "A count of yesterday's role holders sees nothing in a club made today: backdate grants and memberships in the test"
modules: ["pilot_register", "people", "groups"]
areas: ["testing"]
topics: ["integration-tests", "usage-statistics", "validity-periods", "fixtures"]
---

# A count of yesterday's role holders sees nothing in a club made today: backdate grants and memberships in the test

**Context**: #1400 (operator usage statistics, phase 1). `ISSUE-1400-usage-counts` creates its club with `club_core create-club` and runs the daily job, which stores the counts of the previous club day. Every metric matched except `accounts.club_admin` and `signins_*.club_admin`, which were 0: `create-club` grants `club_admin` from today, and `roleHolderIdsOn(…, yesterday)` correctly finds no holder on the day before.

**Problem**: The catalogue counts roles "held on the day" (`people_role_assignments.valid_from` / `groups_memberships.valid_from`), and a daily job records yesterday. Anything a test creates through the API or the CLI starts today, so the job of the same test run sees it only from tomorrow. The code is right; the fixture is not.

**Rule**: In an integration test of a job that records a past club day (`pilot_register:daily` usage step, monthly snapshots, any "on the day" count), move the role grants and memberships it should count back (`update people_role_assignments set valid_from = …`, memberships seeded with an earlier `valid_from`), and seed records with instants of that day in the club's zone (`(day::date + time '12:00') at time zone 'Europe/Warsaw'`). A fixture helper that seeds a day's records must not create extra records as a side effect (a payment fallback once created a charge and broke the other club's count).

**Applies to**: `packages/app/.ai/qa/tests/pilot_register/ISSUE-1400-usage-*.spec.ts`, `_fixtures/pilot-usage.ts`; any test of a job that counts the previous club day.
