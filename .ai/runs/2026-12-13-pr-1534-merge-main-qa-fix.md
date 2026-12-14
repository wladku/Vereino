# Run: PR #1534 — merge `main`, fix the blocking QA finding

- **Goal and trigger:** cezar `vereino-pr` run `a1ae551f` (`om-auto-fix-pr 1534`). The PR (issue #1529, phase 1 of `.ai/specs/2026-12-13-vereino-club-access-state.md`) was DIRTY against `main` after later merges, including the spec PR #1530. The owner's manual QA (PR comment, 2026-12-13 15:28) failed on one blocking finding.
- **Branch:** `feat/issue-1529-club-access-state-core`, worked on a detached HEAD at its origin tip and pushed with `git push origin HEAD:feat/issue-1529-club-access-state-core` (no force-push, no history rewrite).
- **Ask First:** the PR carries a `club_core` migration and contract changes. The owner approved both on #1529 on 2026-12-13 (Q-AS01, Q-AS02). This run adds no new Ask First item.

## Steps

1. Duplicate guard: no other queued or running run for 1534. Claimed the PR (assignee, `in-progress`, 🤖 comment).
2. `git merge origin/main` had two conflicts:
   - `AGENTS.md`: the system-scope exception paragraph. The PR added the access-state callers, and `main` (#1537) added the club list sentence. Kept the PR's text and appended `main`'s club list sentence.
   - `packages/app/src/modules/club_core/di.ts`: the PR's `CLUB_CORE_ACCESS_STATE` export and `main`'s `CLUB_CORE_CLUB_LIST` token. Kept both.
   - No migration overlap: `main` changed only `payments` migrations.
3. Fixed the QA blocker (stored notifications rendered raw keys). Restored the six `pilot_register.notifications.pilotEnding.*` / `pilotLapse.*` keys (`title`, `titleWithClub`, `body`) in `en.json` and `pl.json` with their texts from `main`. Added `pilot_register/lib/__tests__/legacy-notification-keys.test.ts` and the lesson `stored-notifications-keep-their-catalog-keys`.

## Files changed (besides the merge)

- `packages/app/src/modules/pilot_register/i18n/en.json`, `pl.json`
- `packages/app/src/modules/pilot_register/lib/__tests__/legacy-notification-keys.test.ts` (new)
- `.ai/lessons/stored-notifications-keep-their-catalog-keys.md` (new)
- this run log

## Commands and results

- `npx jest src/modules/pilot_register/lib/__tests__/legacy-notification-keys.test.ts`: 2 passed.
- First `yarn verify` failed at `lint` on the new test (`'node:fs' import is restricted … (engineering standards S4.9)`, `Unsafe return of a value of type any`). Fixed by importing the catalogs as JSON (as `club_core/lib/__tests__/privacy-notice.test.ts` does). `yarn verify --from lint`: all 23 steps passed (generate, typecheck and typecheck:qa had passed in the first run).
- `yarn test:integration:vereino --filter <ID>`, one id per run: TEST-AS01 1 passed (2.4m), TEST-PR07 1 passed (2.2m), TEST-PR06 1 passed (2.6m), TEST-PR09 1 passed (3.2m).
- `yarn guard`: no blocking findings. One warning: `AGENTS.md` changed (the conflict resolution above).

## Open problems / next steps

- QA non-blocking note 1 (the rollout `access-state sync` is a manual post-deploy step) is filed as #1580. Note 2 (`mark-paid` answers 400 without a size tier) predates this PR and is #999's deliberate behaviour, so it gets no follow-up.
- The PR still needs the owner's re-test and the `qa` label before the merge train takes it.
