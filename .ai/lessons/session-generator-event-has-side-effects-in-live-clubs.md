---
title: "Writes into a live club never run the session generator for its sessions: its event notifies and e-mails"
modules: ["activities", "club_core", "facilities"]
areas: ["architecture"]
topics: ["pilot-seed", "events", "notifications", "session-generator"]
---

# Writes into a live club never run the session generator for its sessions: its event notifies and e-mails

**Context**: The pilot club seed (#968) fills a fresh club's calendar by running the job command
`activities.occurrences.generate`. The first design of the pilot club refresh (#1608) reused it on clubs that coaches
already use. A review against the code found that the generator emits `activities.occurrence.generated` after
commit, and three subscribers react to it. `facilities/subscribers/supersede-requests.ts` moves an external rental
request to `superseded`, which e-mails the renter. `activities/subscribers/apply-absence-notices-on-generated.ts`
re-applies open absence notices, which notify. `training/subscribers/session-copies.ts` copies outlines.

**Problem**: On a fresh club these subscribers find nothing, so "the seed announces nothing" held by accident. On a
live club the same call sends mail and notifications that a silent maintenance command promised not to send. No
unit test or typecheck shows it; only a club with rental requests or absence notices does.

**Rule**: A maintenance or seed path that must stay silent and runs on a club with real data writes the missing
sessions directly. It writes them the way `extendSeries` in `activities/commands/jobs.ts` does: date, instants from the
series' times in the club zone, place, coach, gathering and deadline minutes, the unique slot of live attached
sessions. It emits nothing. Before you reuse any job command in such a path, grep `subscribers/` for the events it
emits.

**Applies to**: `activities/services/pilot-refresh.ts` (the fill), any future backfill or repair command that creates
sessions, `activities.occurrence.generated` subscribers.
