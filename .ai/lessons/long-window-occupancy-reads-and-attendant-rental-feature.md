---
title: "A season-long occupancy read must be chunked, and `facilities.rentals.manage` does not mean club administrator"
modules: ["facilities", "activities"]
areas: ["module-data", "backend-ui"]
topics: ["occupancy", "row-limits", "season-series", "permissions", "facility-attendant"]
---

# A season-long occupancy read must be chunked, and `facilities.rentals.manage` does not mean club administrator

**Context**: Issue #1243 (season rental series, 2026-12-07) judged up to 150 dates over 300 days with one window read; an independent review found two traps before the PR.

**Problem**: (1) `activities.placeSessions.plannedSessions` returns at most 2000 planned sessions, earliest first. A window of a whole season on a busy place family passes that, and every later session is silently dropped, so late dates look free. Single-rental reads never noticed because their window is 90 minutes. (2) The facility attendant (`vereino_facility_operator`) holds `facilities.rentals.manage` for one-off rentals on their place, so a route or UI gated only by that feature is open to the attendant. A feature an attendant must not have needs the `club_admin` grant on the server; the UI hides it behind the admin-only `facilities.manage`, or its reads hit 403 and raise the platform toast.

**Rule**: Read occupancy for long windows in parts (`windowChunks` + `distinctEntries` in `facilities/lib/rental-slot-judge.ts`, 28 days each). For an administrator-only facilities capability, check `managesSeries`-style grants (`club_admin`) in the route and `MANAGE_KINDS` in the command, and gate the UI on `useFacilitiesManage()`.

**Applies to**: `facilities/services/rental-slot.ts`, any new caller of `occupancyEntries` / `plannedSessions` with a window longer than a few weeks; facilities routes and pages meant for the administrator only.
