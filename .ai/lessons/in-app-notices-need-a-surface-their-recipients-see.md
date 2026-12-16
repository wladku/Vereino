---
title: "An in-app notice needs a surface its recipients open: the member header bell, and notifications.view on vereino_member"
modules: ["communication", "people", "ui", "notifications", "activities", "facilities", "payments"]
areas: ["module-data", "backend-ui"]
topics: ["notifications", "in-app", "member-shell", "member-header", "acl", "role-catalogue"]
---

# An in-app notice needs a surface its recipients open: the member header bell, and notifications.view on vereino_member

**Context**: #1665. Many modules created in-app notifications (`channels: ['in_app']`, delivered by the foundation
`dispatch` or `buildBatchNotificationFromType`), the delivery rows read `sent` and the notification rows existed, yet no
club user ever saw one. The only place that showed them was the admin panel's bell, which `BackendHeaderChrome` renders
only for `notifications.view`, and no `vereino_*` role held that feature. The platform's read routes
(`GET /api/notifications`, `…/unread-count`, `PUT …/{id}/read`, `…/mark-all-read`) need only a signed-in user, so every
API-level integration test that read notices with a member's token passed: nothing tested that a person could see them.

**Problem**: "the notice was created" and "the API returns it" are not "the person sees it". Members, coaches and
coordinators work on `/club` on the phone, never in the panel, and the member header had no notification entry. The
member header spot `vereino:club:shell:header` was also rendered by only two of the eleven member frames, so a header
widget showed on Today and the profile and vanished on every other member page.

**Rule**: In-app notices for club users are shown by `communication`'s bell (`communication.injection.club-notifications`
on `vereino:club:shell:header`) and `/club/notifications`; `notifications.view` is granted on `vereino_member`, which
every assignable role implies. A new member frame (any component that renders `MemberShell`) passes
`headerAction={profile ? <InjectionSpot spotId="vereino:club:shell:header" context={{}} /> : null}` like the others. A
test of a new in-app notice for a person who works on `/club` checks it on `/club/notifications` (or the bell's
`data-count`), not only through `GET /api/notifications`.

**Applies to**: every module's `notifications.ts`, `packages/core/src/roles.ts` (`roleCatalogue.member.features`), the
member frames `*/components/club/*Frame.tsx`, `communication/components/club/ClubNotificationsPage.tsx`, the test
`packages/app/.ai/qa/tests/communication/ISSUE-1665-club-notifications.spec.ts`.
