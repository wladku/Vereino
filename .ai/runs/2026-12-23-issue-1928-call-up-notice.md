# Run — #1928 call-up notice (match call-up spec phase 2)

- **Goal / trigger:** cezar run `vereino-issue` on #1928 (label `cezar`), `om-auto-fix-issue`; build phase 2 of `.ai/specs/implemented/2026-12-22-vereino-match-call-up.md` (REQ-SQ05, TEST-SQ06).
- **Branch:** `feat/issue-1928-family-notice-child-called-up`; phase 1 (#1927) merged as 69069e739.
- **Ask First:** Q-SQ03 (in-app and push, no e-mail) approved by the owner on PR #1886 (2026-12-22). No migration, no new route, no dependency.

## Steps

1. Duplicate guard (no other run of #1928), claim (assignee, `in-progress`, 🤖 comment).
2. Read the spec's phase 2, the phase 1 command (`commands/squads.ts`, event `activities.squad.sent`), the absence-notice notice service as a pattern and the `web_push` registration seam (#1700).
3. `lib/squads.ts`: `squadNotices`, `squadNoticeKey`, `SQUAD_PUSH_ENTRIES`, `squadPushToken` + unit tests (entries validated with `web_push`'s `registeredEntryProblem`, token compared with `pushAllowListToken`).
4. `notifications.ts`: `activities.called_up`, `activities.call_up_withdrawn` (in_app). `services/squad-notices.ts` + `subscribers/squad-notices.ts` (persistent). `di.ts`: the two push entries as plain values. i18n en/pl (in-app title/titleWithClub/body, push title/body).
5. TEST-SQ06 (`packages/app/.ai/qa/tests/activities/TEST-SQ06-call-up-notices.spec.ts`).
6. Spec status Implemented, `git mv` to `implemented/`, links fixed; changelog file.

## Decisions

- Push entries registered with `asValue` (the seam's documented alternative) rather than `registerPushAllowListEntry`: `web_push` already reads `activities`, and no business module imports `web_push`; the unit test keeps the boot-time validity check.
- Guardians are those active on the session's date (the read rule of the squad status), not today.
- The acting coach is not excluded (REQ-SQ05 names guardians and the player); a coach who is also a guardian gets their child's notice.
- Pushes of one session share the topic `session`, so a withdrawal replaces the call-up on the lock screen.

## Results

See the PR body for the commands and their results.

## Open problems / next steps

- Exit gate's manual check "a push received on a test device in both languages" is for the owner on a real device; TEST-SQ06 covers both locales with the push stub.
