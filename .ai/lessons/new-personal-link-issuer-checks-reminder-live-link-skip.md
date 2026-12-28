---
title: "A new place that issues a personal invitation link checks the reminder's live-link skip"
modules: ["people"]
areas: ["module-data", "testing"]
topics: ["invitation-links", "invitation-reminders", "integration-tests"]
---

# A new place that issues a personal invitation link checks the reminder's live-link skip

**Context**: #2049 made the first invitation e-mail carry a 7-day personal invitation link. The E53 reminder (`people:invitation-reminders`, default day 5) skips every guardian who holds a live link, so every family would have been reminded on day 7 instead of day 5. No unit test or typecheck noticed; only `TEST-FI07` would have, and only because it counts `skippedLiveLink`. The same change broke every integration spec that read the first invitation's `/reset/` link from the captured e-mail.

**Problem**: `people_invitation_links` is read by more than the link page: the reminder's skip (`liveLinkHoldsReminder`), the club milestones (`first_family`, `first_coach_invited`) and the specs that count `/club/i/` links in captured mail. A new issuer silently changes all of them.

**Rule**: When code starts issuing personal invitation links in a new place, grep `InvitationLink` in `people/services` and `/club/i/` and `/reset/` in `packages/app/.ai/qa/tests`, decide for each reader whether the new link should count (the reminder ignores the unstarted first-invitation link, issued within `FIRST_INVITATION_LINK_WINDOW_MS` of the account), and update the specs that tell e-mails apart by link (tell them apart by subject instead). A spec that needs to activate an invited account from its e-mail uses `passwordSetupUrlOf` / `acceptInvitation` in `_fixtures/members.ts`.

**Applies to**: `people/services/invitation-links.ts` (`issueInvitationLink`), `people/services/invitation-reminders.ts`, `people/lib/invitation-reminders.ts`, `people/services/milestones-contributor.ts`, `packages/app/.ai/qa/tests/**`.
