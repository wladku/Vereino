---
title: "Public-form fixtures republish the club: restore one slug and every block before the public calls"
modules: ["open_events", "facilities", "enrolment", "pilot_register"]
areas: ["testing"]
topics: ["integration-tests", "fixtures", "publication"]
---

# Public-form fixtures republish the club: restore one slug and every block before the public calls

**Context**: #1255 (review of #1233) extended TEST-PR09 so one club exercises three sessionless intakes: a section application (`openApplications`), an open event entry (`openEventWithSignup`) and a rental request. Each fixture calls `publish(request, token, slug, blocks)`, which replaces the club's public slug and its whole block list; `openEventWithSignup` even invents its own slug (`<prefix>-<tag>`). The person erasure step also failed first with `anonymize_blocked` (`not_left`, `request_missing`).

**Problem**: After the second fixture the first form answers 404 (another slug or its block switched off), which looks like a guard result in a test that expects a refusal. Separately, `anonymize` needs the person to have left (a departure on or before today) and an erasure request (`requesterKind: 'self'`, `erasure: true`), not a plain club departure request.

**Rule**: When one test uses several public-form fixtures on the same club, call `publish` once more after the last of them with the test's own slug and the union of the blocks (`description_schedule`, `conditions`, `contact`, `events`, `places_calendar`, `online_requests`), and use that slug for every public call. To erase a person in a test: depart them with `lastDay` today, record a `self` erasure request, then call `anonymize` (as TEST-O03 does).

**Applies to**: `packages/app/.ai/qa/tests/_fixtures/{enrolment,open-events,public-places,publication}.ts`, `pilot_register/TEST-PR09-lapse-rule.spec.ts`, any test that combines public sign-up, entry or request forms.
