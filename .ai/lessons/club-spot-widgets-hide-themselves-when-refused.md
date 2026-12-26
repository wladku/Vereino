---
title: "A widget on a /club injection spot hides itself when its API refuses the caller"
modules: ["payments", "people", "communication", "activities", "enrolment", "lifts"]
areas: ["backend-ui", "umes", "testing"]
topics: ["injection-widgets", "member-pages", "acl", "feature-gating"]
---

# A widget on a /club injection spot hides itself when its API refuses the caller

**Context**: PR #238 (#117, E07-S10) added the coach's "My groups' payments" tile on `vereino:club:today:sections` with `metadata.features: ['payments.groups.view']`. CI failed `E02-S03-member-accounts.spec.ts` ("no payments tile, screen or API"): a ward without that feature still got the tile, whose title and sr-only heading ("My groups' payments" / "Płatności moich grup") matched `/Payments|Płatności/`. The app log showed `Forbidden - missing required features … /api/payments/group-charges` for the ward.

**Problem**: `InjectionSpot` on the member `/club` pages mounts every widget of the spot regardless of `metadata.features` (the messages tile mounts for wards too and gets a 403 from its count). A tile that renders its chrome while loading or on any failed read therefore shows up for every member, including ones the API refuses.

**Update (Open Mercato 0.11.0, #1930)**: `InjectionSpot` now drops a widget with `metadata.features` when the page has no ACL source (no `BackendChromeProvider` payload, no portal session). `/club` has none, so a feature-gated widget there never renders; the 39 member widgets lost their `metadata.features` in #1930 and rely on their own checks below.

**Rule**: A widget on a `/club` spot declares no `metadata.features` (0.11.0 would hide it). It renders nothing while its first read is pending and nothing when the read answers 401 or 403 (keep the HTTP status on the thrown error); only other failures fall back to the plain link or "Try again". When the tile's text can match another test's negative assertion (e.g. "Payments"), run that test too.

**Applies to**: `packages/app/src/modules/*/widgets/injection/club-*/widget.client.tsx`, the spots `vereino:club:today:sections` and `vereino:club:today:payments` of `people`'s `ClubTodayPage`.

**Repeated (PR #830, #799)**: the enrolment "Applications" Today tile declared `features: ['enrolment.applications.view']` but read `GET /api/enrolment/applications` for every member; `ISSUE-483` failed in CI shard 5/6 with two 403s for the guardian. It now calls `POST /api/auth/feature-check` first (like `payments`' `club-today-cash-handovers`) and a caller without the feature makes no read. A new `/club` spot widget whose API needs a feature runs the feature check before its first read — hiding on 403 is not enough, because `ISSUE-483` fails on the refused call itself.

**Repeated (PR #926, #922)**: the parent lifts Today tile and session section read `GET /api/lifts/my?summary=today` and `GET /api/lifts/occurrences/{id}` for every member, and those routes answer 404 `lifts_disabled` while the club switch is off (the default); `ISSUE-483` failed in CI shard 7/8 with `GET /api/lifts/my?summary=today 404` for the guardian. Both widgets now read the switch from the member profile (`club.liftsEnabled` of `/api/people/me`: the Today spot's `profile` context, and `liftsEnabled` added to the session page's member spot context) and make no call while it is off. A widget whose API answers 404 behind a club switch gates on that switch before its first read, exactly as a feature-gated one runs the feature check. Promoted to a rule in `AGENTS.md`.

**Repeated (#1801)**: the coach's guardian contacts on `groups`' page `/club/groups/[id]` answer only a coach of that group, but the administrator also holds `activities.coach`, so a feature check alone would show the administrator a section whose read answers 403. The host page passes its own read's acting role in the spot context (`vereino:club:group:actions` gets `actingRole` from `GET /api/groups/groups/{id}`, whose kinds list `coach` first), and the widget renders only for `coach`. When a route's grant rule is narrower than its feature, gate the widget on the grant the host page already knows, not on the feature.

**Repeated (#1908)**: the lifts session section gated only on the club switch, so a section coordinator (who holds `lifts.use` and reads the session as coordinator, but is neither a guardian, a participant nor staff of it) fired `GET /api/lifts/occurrences/{id}` and got the route's by-design 404 plus a console error. The session page now passes `memberSession` (its member read found the session) in the member spot context, and `lifts/lib/session-section.ts` reads only for a member read or the session's coach (`staffAs: 'coach'`). A route that answers 404 for a caller outside the record's circle needs the same gate as a feature or a switch: decide from what the host page already read, before the first call.

**Repeated (PR #1937, #1930)**: the 0.11.0 sweep removed `metadata.features` from the widgets on `vereino:club:*` spots only. `club_core`'s "Add place" widget sits on `vereino:activities:club-event-form:add-place`, a spot the panel form and the phone form `/club/club-events/*` share, so it kept `features: ['club_core.places.add_external']` and the phone sheet never opened (`TEST-T12` failed in CI shard 1/12: `add-external-place-sheet` not found). A spot counts as a `/club` spot when any `/club` page renders it, whatever its name: search the `InjectionSpot` callers under `components/club/` and `frontend/club/` for the spot id before keeping `metadata.features` on its widgets.
