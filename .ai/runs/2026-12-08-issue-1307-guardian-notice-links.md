# Run: issue #1307 — keep account-locked and new-device notices off members' e-mail

- **Trigger:** cezar `vereino-issue` run `94816d4f-e449-44ca-886f-179cc38c1e06` (label `cezar` on #1307), skill `om-auto-fix-issue`.
- **Issue:** #1307 (follow-up of #1267 / PR #1289). **Branch:** `fix/issue-1307-guardian-notice-links`. **Spec:** none (bug fix, `direct`).

## Steps

1. Duplicate guard: no other queued/running run for 1307. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read PR #1289: `foundation/lib/platform-notification-channels.ts` lists platform types kept in-app only; `bootstrap-common.ts` registers the catalogue through `withoutEmailChannel`.
3. Checked the installed platform (Open Mercato 0.10.1): `auth.account.locked` and `auth.login.new_device` are declared in `auth/notifications.js` (`channels: in_app, email`, `nonOptOut`, links to `/backend/support` and `/backend/auth/sessions`), but no code in any `@open-mercato/*` dist creates them. Staff auth has no lockout (only `customer_accounts`, not enabled, has one) and no new-device check; the only sign-in "lock" is the rate limiter's 429.
4. Added both ids to `IN_APP_ONLY_PLATFORM_NOTIFICATION_TYPES` (the issue's preferred mechanism), unit test updated.
5. New integration test `ISSUE-1307` next to `ISSUE-1267`: an activated guardian sends wrong passwords until the sign-in answers 429, waits out the block, signs in with the right password from another user agent, and the e-mail capture holds no alert title and no `/backend` link. Added the two titles to `NOTIFICATION_SUBJECTS` in `ISSUE-1267`.
6. Lesson `platform-notification-types-email-members` updated.

## Decisions

- **Same mechanism as #1289, not a localized member text.** The issue asks to stop if this would silence a security alert with no other channel. It silences nothing today: no code creates either alert. Recorded on the issue. When a platform upgrade starts creating them, a guardian (no `/backend` bell) needs a member-facing channel — written into the lesson.

## Files changed

- `packages/app/src/modules/foundation/lib/platform-notification-channels.ts`
- `packages/app/src/modules/foundation/lib/__tests__/platform-notification-channels.test.ts`
- `packages/app/.ai/qa/tests/foundation/ISSUE-1307-lock-and-new-device-send-no-platform-mail.spec.ts` (new)
- `packages/app/.ai/qa/tests/foundation/ISSUE-1267-password-reset-sends-no-platform-notification-mail.spec.ts`
- `.ai/lessons/platform-notification-types-email-members.md`

## Commands and results

- `yarn workspace @vereino/app jest src/modules/foundation/lib/__tests__/platform-notification-channels.test.ts` — 5 passed.
- `yarn test:integration:vereino --filter ISSUE-1307` — first run failed: `Error: [401,401,401,401,401,401,401,401]` / `Expected: 429` (the integration server runs with the sign-in limiter off); test changed to accept 401 or 429 and wait out a block only when one comes; rerun: 1 passed (1.8m).
- `yarn test:integration:vereino --filter ISSUE-1267` — 1 passed (1.8m).
- `yarn verify` — first run failed at `format:check` (new spec unformatted); `yarn format`, `yarn verify --from format:check`: all 21 steps passed. `yarn guard`: no blocking findings.

## Open problems / next steps

- None for this issue. A platform upgrade that starts creating these alerts needs a member-facing channel (lesson).
