# Run: Vereino notices outside dispatch follow an e-mail override of their type (#1977)

- **Trigger:** cezar `vereino-issue` run (issue labelled `cezar`); owner decision on #1977 (2026-12-25) approves the fix in the shared helper, no migration, no dependency.
- **Issue / branch:** #1977 / `fix/issue-1977-notice-email-override-dispatch`.
- **Spec:** `.ai/specs/implemented/2026-10-27-vereino-foundation-messaging-primitives.md` (AC-M04).

## Steps

1. Duplicate guard: no other queued or running run for #1977. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Root cause confirmed in the installed platform: `notificationService.createBatch` resolves channels per recipient with `channelsOverride ?? type.channels` (`notifications/lib/shouldDeliver.js`) and only a per-send `channels` narrows it; `deliver-notification` sends on every persisted channel, and the e-mail strategy is on by default (`NOTIFICATIONS_EMAIL_ENABLED`). `createClubNotificationBatch` passed no `channels`, so a stored `['in_app','email']` override of a Vereino type made the platform mail the notice.
3. Fix: `inAppOnly` and `NOTICE_CHANNELS` in `foundation/lib/club-title.ts`; `createClubNotificationBatch` sends every part through `inAppOnly`, so all 18 calling modules are covered. `dispatch` already passed `['in_app']`; its behaviour is unchanged.
4. Unit tests for `inAppOnly` in `foundation/lib/__tests__/club-title.test.ts`.
5. Integration test `ISSUE-1977-override-keeps-notices-in-app`: the club administrator stores the override through `PATCH /api/notifications/types`, the coordinator moves a session, the guardian's `activities.occurrence_moved` notice carries `['in_app']`, and the only e-mail to the guardian is Vereino's (links to the session thread).
6. Lesson `type-override-replaces-declared-channels`.

## Decisions

- Fix in the helper, not a feature deny of `notifications.manage` (the issue's alternative, a wider owner decision).
- The fixture's club administrator has a narrow test role; a real club's administrator holds the platform `admin` role (`CLUB_ADMIN_PLATFORM_ROLE`) with `notifications.*`. The test grants the fixture role `notifications.*` to match (first run: 403 `notifications.manage`).
- Not changed: `foundation/services/password-reset.ts` creates the platform type `auth.password_reset.requested` without a per-send target; an override on that type could also turn its e-mail on. It is a platform type outside AC-M04's "Vereino type"; named in the PR as a follow-up.
- No upstream note: the override replacing declared channels is the platform's documented behaviour, not a defect.

## Commands and results

- `npx jest src/modules/foundation/lib/__tests__/club-title.test.ts`: 9 passed.
- `yarn test:integration:vereino --filter ISSUE-1977` without the service change: failed, `expect(...channels).toEqual(['in_app'])` received `['in_app','email']` (first attempt failed earlier with 403 before the role grant was added).
- Same with the fix: `1 passed (3.7m)`.
- `yarn verify`: `[verify] all 28 step(s) passed`. `yarn guard`: no blocking findings.

## Open problems / next steps

- Possible follow-up: per-send `channels: ['in_app']` for `auth.password_reset.requested` in `password-reset.ts`.
