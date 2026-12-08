# Run: stop the platform's English notification e-mails on password reset (#1267)

- **Trigger:** cezar `vereino-issue` run (issue labeled `cezar`), 2026-12-07; skill `om-auto-fix-issue`.
- **Spec / issue / branch:** no spec (bug fix, `direct`); #1267, owner decision "Option 2" (comment by `wladku`, OWNER, 2026-12-07); branch `fix/issue-1267-password-reset-duplicate-emails`.

## Goal

A member who resets a password or activates an account gets only the localized Vereino e-mails, none linking to `/backend`. Keep the platform notification e-mail channel on (`NOTIFICATIONS_EMAIL_ENABLED` unchanged); stop the password notifications from going out by e-mail.

## Steps

1. Duplicate guard (no other run for #1267), claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Root cause: the platform `auth` routes `/api/auth/reset` and `/api/auth/reset/confirm` create `auth.password_reset.requested` / `.completed` with `buildNotificationFromType`, which sets no channel target. Delivery eligibility therefore comes from the type's `channels` (`['in_app', 'email']`) in the notification type registry, which `packages/app/src/bootstrap-common.ts` fills from the generated catalogue.
3. Added `foundation/lib/platform-notification-channels.ts` (`withoutEmailChannel`, `IN_APP_ONLY_PLATFORM_NOTIFICATION_TYPES`) with unit tests (100 % coverage), and registered the catalogue through it in `bootstrap-common.ts`.
4. Wrote `ISSUE-1267` (`packages/app/.ai/qa/tests/foundation/ISSUE-1267-password-reset-sends-no-platform-notification-mail.spec.ts`): invited guardian activates the account, requests a reset, sets a new password through the reset link; after a 10 s grace the capture holds no notification-titled mail and no `/backend` link for the guardian.
5. Negative proof: ran `ISSUE-1267` with the fix disabled. It failed, and the capture showed "Password successfully changed" (twice), "Password reset requested" and also "New role assigned" (`auth.role.assigned`) with `/backend` links.
6. Added `auth.role.assigned` and `auth.role.revoked` to the in-app-only list so the issue's acceptance criterion (no `/backend` link for the guardian) holds; reran with the fix: passed.
7. Lesson `platform-notification-types-email-members`; `yarn verify`.

## Decisions

- Override in the app's own bootstrap (`bootstrap-common.ts`) instead of per-tenant `notification_type_overrides` rows: no data, no migration, no backfill, every club at once; operators can still re-enable e-mail per type in the panel's notification settings.
- Role notices included beyond the owner's literal "two password notifications": the owner asked for the PR to meet the acceptance criterion "no `/backend` link for the guardian", and the negative run showed `auth.role.assigned` breaks it. Flagged in the PR for the owner; reverting it is one line.
- No ops docs change: no setting changed.

## Files changed

- `packages/app/src/bootstrap-common.ts`
- `packages/app/src/modules/foundation/lib/platform-notification-channels.ts`
- `packages/app/src/modules/foundation/lib/__tests__/platform-notification-channels.test.ts`
- `packages/app/.ai/qa/tests/foundation/ISSUE-1267-password-reset-sends-no-platform-notification-mail.spec.ts`
- `.ai/lessons/platform-notification-types-email-members.md`
- `.ai/runs/2026-12-07-issue-1267-password-reset-duplicate-emails.md`

## Commands and results

- `yarn workspace @vereino/app jest …/platform-notification-channels.test.ts --coverage`: 4 passed, 100 % lines/branches/functions.
- `yarn test:integration:vereino --filter ISSUE-1267` with the fix disabled: 1 failed (the four English mails above), as expected.
- `yarn test:integration:vereino --filter ISSUE-1267` with the fix: 1 passed (1.8 m).
- `yarn lessons:check`: valid.
- `yarn verify`: first run failed at `lint` (`no-restricted-imports`: `lib/` imported the platform type `NotificationTypeDefinition`; replaced by a local structural generic), then at `format:check` (two new files; `yarn format`); then all steps passed, and one full run passed.

## Open problems / next steps

- Other platform `auth` types (`auth.account.locked`, `auth.login.new_device`) are `nonOptOut` security alerts that also e-mail in English with `/backend` links; out of this issue's scope; a follow-up can decide whether members should get them.
