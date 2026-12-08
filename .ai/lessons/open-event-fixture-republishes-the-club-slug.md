---
title: "A second openEventWithSignup republishes the club: send each event's public entries before creating the next"
modules: ["open_events"]
areas: ["testing"]
topics: ["integration-fixtures", "public-slug"]
---

# A second openEventWithSignup republishes the club: send each event's public entries before creating the next

**Context**: TEST-OE09 (#1218) created two open events in one club with `openEventWithSignup` and then sent public
entries to the first one; every submit answered 422 `signup_closed`.

**Problem**: `openEventWithSignup` (`packages/app/.ai/qa/tests/_fixtures/open-events.ts`) publishes the club's events
block under a fresh slug `<slugPrefix>-<tag>` on every call. The club has one public slug, so the second call makes the
first fixture's `clubSlug` stale, and the public routes answer as if sign-up were closed — which reads like a product
bug, not a fixture one.

**Rule**: In a test with several open events of one club, send (and confirm) each event's public entries before the
next `openEventWithSignup`, or use the latest fixture's `clubSlug` for every public call. Back-office calls (list,
accept, detail) take ids and are unaffected.

**Applies to**: `packages/app/.ai/qa/tests/open_events/**`, `_fixtures/open-events.ts`, any fixture that calls
`publish` per call.
