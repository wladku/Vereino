---
title: "A stored notification type override replaces the type's declared channels, so a Vereino notice sets its channel per send"
modules: ["foundation", "notifications", "platform"]
areas: ["umes", "architecture"]
topics: ["notifications", "email", "channels", "overrides"]
---

# A stored notification type override replaces the type's declared channels, so a Vereino notice sets its channel per send

**Context**: #1977 (2026-12-25), from the test coverage review #1960. Every Vereino notification type declares `channels: ['in_app']`, and only `dispatch` passed a per-send `channels: ['in_app']`. The notices created outside it (`createClubNotificationBatch`: moved, cancelled and squad sessions, cover, absence, facilities requests, open events and more) passed none.

**Problem**: In `@open-mercato/core` `notifications/lib/shouldDeliver.ts` the eligible channels are `channelsOverride ?? type.channels`: a row in `notification_type_overrides` (written by `PATCH /api/notifications/types`, feature `notifications.manage`, which a club administrator holds through the platform `admin` role) replaces the declared list. Without a per-send target nothing else limits it, and the platform's notification e-mail (on by default) mails the notice in its own layout, outside Vereino's templates, language and opt-out rules. The declared `channels` look like a guarantee and are not one; no unit test or typecheck shows it.

**Rule**: A Vereino notice always carries a per-send channel target: create it through `createClubNotificationBatch` (`foundation/services/club-title.ts`), which sends every part through `inAppOnly` (`foundation/lib/club-title.ts`, `NOTICE_CHANNELS`), or, for a direct `notificationService.create`/`createBatch`, pass `channels: ['in_app']` yourself. Vereino's own e-mail goes through `dispatch`. Prove it with an integration test that stores an `['in_app','email']` override and checks the notice's `channels` and the e-mail capture (`ISSUE-1977`, `TEST-M04`). The same holds for a platform type Vereino creates itself: the club password reset (`foundation/services/password-reset.ts`) wraps its `auth.password_reset.requested` notice in `inAppOnly` (#2030, `ISSUE-2030`), or an override mails it next to Vereino's own reset e-mail.

**Applies to**: every Vereino in-app notice; `foundation/services/club-title.ts`, `foundation/services/dispatch-worker.ts`; platform types created by Vereino code without a target (see lesson `platform-notification-types-email-members`).
