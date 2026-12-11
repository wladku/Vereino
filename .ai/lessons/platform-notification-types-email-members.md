---
title: "A platform notification type e-mails every recipient in English with panel links unless its e-mail channel is removed in bootstrap-common"
modules: ["foundation", "notifications", "auth", "platform"]
areas: ["umes", "architecture"]
topics: ["notifications", "email", "password-reset", "channels", "bootstrap"]
---

# A platform notification type e-mails every recipient in English with panel links unless its e-mail channel is removed in bootstrap-common

**Context**: #1267 (2026-12-07). A guardian who reset a password got the localized reset e-mail and two more: "Password reset requested" and "Password successfully changed", in English, branded "Open Mercato", linking to `/backend/auth/profile` and `/backend/notifications`; an invited guardian also got "New role assigned" (`auth.role.assigned`) the same way. The platform `auth` module creates `auth.password_reset.requested` and `.completed` from `/api/auth/reset` and `/api/auth/reset/confirm` with the channels `in_app` and `email`, and the platform notification e-mail channel is on by default (`NOTIFICATIONS_EMAIL_ENABLED`, default `true`).

**Problem**: Every platform notification type that declares `email` reaches members as an English platform mail with panel links; nothing in Vereino shows it, only the e-mail capture does. Turning the whole channel off would also stop the types Vereino wants e-mailed. The type's `channels` are its delivery eligibility (`shouldDeliver`), read from the registry that `packages/app/src/bootstrap-common.ts` fills from the generated catalogue at boot; the route builds the notification without a channel target, so the registry decides.

**Rule**: To keep a platform notification type off e-mail, add its id to `IN_APP_ONLY_PLATFORM_NOTIFICATION_TYPES` in `foundation/lib/platform-notification-channels.ts`; `bootstrap-common.ts` registers the catalogue through `withoutEmailChannel`. Do not edit the platform's `notifications.ts` or flip `NOTIFICATIONS_EMAIL_ENABLED`. Prove it with an integration test that reads the e-mail capture after a grace period and finds no mail with the type's title or a `/backend` link (`ISSUE-1267`). #1307 added the security alerts `auth.account.locked` and `auth.login.new_device` (`ISSUE-1307`): Open Mercato 0.10.1 declares them but no code creates them (no staff lockout, no new-device check), so removing their e-mail silenced nothing. After a platform upgrade, grep `node_modules/@open-mercato/*/dist` for these ids: once something creates them, a guardian has no in-app bell, so give the alert a member-facing localized channel instead of leaving it in-app only.

**Applies to**: platform notification types reaching members (`auth.*` and others with `channels` containing `email`), `packages/app/src/bootstrap-common.ts`, `foundation/lib/platform-notification-channels.ts`.
