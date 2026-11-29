---
title: "A widget on a /club injection spot hides itself when its API refuses the caller"
modules: ["payments", "people", "communication", "activities", "enrolment", "lifts"]
areas: ["backend-ui", "umes", "testing"]
topics: ["injection-widgets", "member-pages", "acl", "feature-gating"]
---

# A widget on a /club injection spot hides itself when its API refuses the caller

**Context**: PR #238 (#117, E07-S10) added the coach's "My groups' payments" tile on `vereino:club:today:sections` with `metadata.features: ['payments.groups.view']`. CI failed `E02-S03-member-accounts.spec.ts` ("no payments tile, screen or API"): a ward without that feature still got the tile, whose title and sr-only heading ("My groups' payments" / "Płatności moich grup") matched `/Payments|Płatności/`. The app log showed `Forbidden - missing required features … /api/payments/group-charges` for the ward.

**Problem**: `InjectionSpot` on the member `/club` pages mounts every widget of the spot regardless of `metadata.features` (the messages tile mounts for wards too and gets a 403 from its count). A tile that renders its chrome while loading or on any failed read therefore shows up for every member, including ones the API refuses.

**Rule**: A widget on a `/club` spot treats `metadata.features` as documentation only. It renders nothing while its first read is pending and nothing when the read answers 401 or 403 (keep the HTTP status on the thrown error); only other failures fall back to the plain link or "Try again". When the tile's text can match another test's negative assertion (e.g. "Payments"), run that test too.

**Applies to**: `packages/app/src/modules/*/widgets/injection/club-*/widget.client.tsx`, the spots `vereino:club:today:sections` and `vereino:club:today:payments` of `people`'s `ClubTodayPage`.

**Repeated (PR #830, #799)**: the enrolment "Applications" Today tile declared `features: ['enrolment.applications.view']` but read `GET /api/enrolment/applications` for every member; `ISSUE-483` failed in CI shard 5/6 with two 403s for the guardian. It now calls `POST /api/auth/feature-check` first (like `payments`' `club-today-cash-handovers`) and a caller without the feature makes no read. A new `/club` spot widget whose API needs a feature runs the feature check before its first read — hiding on 403 is not enough, because `ISSUE-483` fails on the refused call itself.

**Repeated (PR #926, #922)**: the parent lifts Today tile and session section read `GET /api/lifts/my?summary=today` and `GET /api/lifts/occurrences/{id}` for every member, and those routes answer 404 `lifts_disabled` while the club switch is off (the default); `ISSUE-483` failed in CI shard 7/8 with `GET /api/lifts/my?summary=today 404` for the guardian. Both widgets now read the switch from the member profile (`club.liftsEnabled` of `/api/people/me`: the Today spot's `profile` context, and `liftsEnabled` added to the session page's member spot context) and make no call while it is off. A widget whose API answers 404 behind a club switch gates on that switch before its first read, exactly as a feature-gated one runs the feature check. Promoted to a rule in `AGENTS.md`.
