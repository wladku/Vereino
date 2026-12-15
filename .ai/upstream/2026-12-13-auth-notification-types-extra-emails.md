---
title: "bug(auth): password-reset notifications send a second e-mail by default; account.locked and login.new_device are never emitted"
status: filed
channel: issue
upstream: "https://github.com/open-mercato/open-mercato/issues/12483"
found: 2026-12-13
open_mercato_version: 0.10.1
---

## Upstream evidence

Checked on upstream `main` at `f49ec5126` (2026-12-13).

- `packages/core/src/modules/auth/notifications.ts` declares six types, all with `channels: ['in_app', 'email']`:
  - `password_reset.requested` `:5-7`, `password_reset.completed` `:26-28`, `account.locked` `:38-40`, `login.new_device` `:60-62`, `role.assigned` `:83-85`, `role.revoked` `:104-106`;
  - their `linkHref`/actions point at `/backend/auth/profile`, `/backend/support` and `/backend/auth/sessions`.
- `auth/api/reset.ts:130` sends the dedicated reset e-mail (`ResetPasswordEmail`) and also creates `auth.password_reset.requested`. `auth/api/reset/confirm.ts:48` creates `auth.password_reset.completed`.
- The e-mail strategy is on by default (`notifications/lib/deliveryConfig.ts:64`, `NOTIFICATIONS_EMAIL_ENABLED` default `true`). It mails the notification with its panel link (`strategies/email-delivery-strategy.ts:26-58`).
- So one reset request sends two mails: the reset link, plus "Password reset requested" pointing at the back office. Confirming sends a third.
- `auth.account.locked` and `auth.login.new_device`: `git grep` over `packages/*/src` (tests and i18n excluded) finds them only in `notifications.ts`. No code creates them. They appear in the delivery-settings matrix, but nothing ever fires them.
- After 0.10.1, main gained per-type channel overrides (`notification_types.channels`, `notifications/lib/shouldDeliver.ts:36-42`), so an operator can switch e-mail off per type. The default still sends the duplicate.

Duplicate search (2026-12-13, `gh search issues --repo open-mercato/open-mercato --include-prs`): "password_reset.requested notification email", "duplicate email password reset notification", "account.locked", "new_device", "notification types never emitted", "password reset notification", "auth notifications backend link", "password reset". Related, not a duplicate: open #11923 ("let apps replace or suppress system e-mails by key"). It lists the reset/role notification e-mails among the things an app cannot replace, but it does not cover the default duplicate or the two types nothing emits. #5352 (merged) emits the declared logout/password lifecycle events, which are not these notification types.

## Vereino workaround

#1267 and #1307 (lesson `platform-notification-types-email-members`):
- `packages/app/src/modules/foundation/lib/platform-notification-channels.ts` lists all six `auth.*` types in `IN_APP_ONLY_PLATFORM_NOTIFICATION_TYPES`;
- `packages/app/src/bootstrap-common.ts` registers the catalogue through `withoutEmailChannel`;
- tests `ISSUE-1267`, `ISSUE-1307`.

Once upstream drops `email` from the reset types, remove those two ids. Keep the role ids, which are Vereino's choice. Once something emits `account.locked`/`login.new_device`, give them a member-facing channel (see the lesson).

## Text to file

**Title:** bug(auth): password-reset notifications send a second e-mail by default; account.locked and login.new_device are never emitted

## Summary

Two problems with the `auth` notification types in `packages/core/src/modules/auth/notifications.ts`:

1. `auth.password_reset.requested` and `auth.password_reset.completed` declare `channels: ['in_app', 'email']`. `POST /api/auth/reset` already sends the dedicated reset e-mail, so with the default `NOTIFICATIONS_EMAIL_ENABLED=true` one reset produces two e-mails: the reset link, and a generic "Password reset requested" notification linking to `/backend/auth/profile`. Confirming the reset sends one more. The user did not ask for the extra mails, and for a user who resets from the sign-in page, a back-office link is not useful.
2. `auth.account.locked` and `auth.login.new_device` are declared (with e-mail) and shown in the delivery-settings matrix, but nothing in the codebase creates them. Operators can configure alerts that never fire.

## Steps to reproduce

1. Default config, an e-mail transport configured.
2. Request a password reset for a staff user, then confirm it.
3. Count the e-mails: reset link, "Password reset requested", "Password successfully changed".
4. `git grep -n "auth.account.locked\|auth.login.new_device" -- 'packages/*/src'`: only the declarations.

## Expected result

One e-mail per reset request (the reset link). The lifecycle notifications stay in-app unless an operator opts in. Declared types are emitted by a feature, or are not offered.

## Environment

- Version or branch: `main` (`f49ec5126`), also 0.10.1
- Module or area: `core` / `auth`, `notifications`

## Suggested fix

- Declare `auth.password_reset.requested` and `.completed` with `channels: ['in_app']`, since the reset flow already mails the user. Operators who want them can re-enable e-mail through the per-type channel override.
- Either emit `auth.account.locked` and `auth.login.new_device` from the code paths they describe, or remove them from the catalogue until something emits them.
- Related: #11923 (per-key replacement of system e-mails).
