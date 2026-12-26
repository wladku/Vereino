# Run: the password reset notice stays in the app under an e-mail override of its type (#2030)

- **Trigger:** cezar `vereino-issue` run (issue labelled `cezar`); issue by the owner, risk low, "no owner decision needed (same approach as #1977)".
- **Issue / branch:** #2030 / `fix/issue-2030-password-reset-duplicate-email`.
- **Spec:** none (bug fix; follow-up noted in PR #2016 for #1977).

## Steps

1. Duplicate guard: no other queued or running run for #2030. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Root cause: `resetOne` in `foundation/services/password-reset.ts` created the platform notice `auth.password_reset.requested` with `buildNotificationFromType` and no per-send `channels`; a stored type override replaces the declared channels (lesson `type-override-replaces-declared-channels`), so the platform e-mailed the notice next to Vereino's reset e-mail.
3. Fix: the notice goes through the existing `inAppOnly` (`foundation/lib/club-title.ts`), so it carries `channels: ['in_app']`. No new or changed `lib/` function (the existing `inAppOnly` unit tests cover it).
4. Integration test `ISSUE-2030-reset-notice-override-stays-in-app` (modelled on `ISSUE-1977`): the administrator stores an `['in_app','email']` override of the type, the staff member requests a reset; the notice carries `['in_app']` and the only e-mail is the reset e-mail (a `/reset/` link, no `/backend` link).
5. Lesson `type-override-replaces-declared-channels` extended with the platform-type case.

## Decisions

- Reused `inAppOnly` rather than a literal `channels: ['in_app']`, so `NOTICE_CHANNELS` stays the single source.
- `password-reset.ts` was the last direct `notificationService.create` call in Vereino modules (grep); nothing else left.
- No upstream note: the override replacing declared channels is documented platform behaviour.

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-2030` with the fix: `1 passed (2.6m)`.
- Same without the service change: failed, `expect(...channels).toEqual(['in_app'])` received `['in_app','email']`.
- `yarn verify`: first run passed `generate` … `typecheck:qa`, then failed at `lint` on the Playwright HTML report the negative-control run left in `packages/app/.ai/qa/test-results` (minified trace viewer); removed it, `yarn verify --from lint`: `[verify] all 23 step(s) passed`.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- None.
