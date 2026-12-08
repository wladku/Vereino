# Google Play phase 2: "Usuń konto" self-service account deletion (#1192)

- **Date:** 2026-12-06
- **Agent / tool:** Claude Code (Opus 5.5) through cezar, `om-auto-fix-issue` (feature route, spec already merged)
- **Trigger:** issue #1192 labelled `cezar` (cezar run `90e2eb53-25a2-46ca-9771-b210d2aa6b88`)
- **Spec / issue / branch:** `.ai/specs/2026-12-03-vereino-google-play-android-app.md` phase 2 (E40-S03), issue #1192,
  epic #1118, branch `feat/issue-1192-delete-account`
- **Status:** completed

## Goal

Build phase 2 of the Google Play spec: a member deletes their own login in this club (`GET`/`DELETE
/api/people/me/account`, command `people.accounts.self_delete`, event and notices, `/club/profile/delete-account`, the
profile entry, the `/account-deletion` button switched), with TEST-GP05…GP07.

## Steps

1. Duplicate guard: the only other run for #1192 (`162e193f`) was `done` (it stopped because phase 1 had not merged).
   Phase 1 (#1191) is now on `main` (6466f2ec). Claimed the issue (assignee, `in-progress`, `🤖` comment). The
   earlier run's branch name `feat/issue-1192-self-service-account-deletion` was still held by its worktree, so this
   run uses `feat/issue-1192-delete-account`.
2. Ask First: self-service deletion approved as designed by the owner (Q-GP03, 2026-12-05 on #1119); no migration, no
   dependency, no new module.
3. Pure rules `people/lib/account-deletion.ts` (phrase, blockers, view, erasure only for adults) and the 3-per-hour
   limit in `lib/account-limits.ts`, unit tests at 100 %.
4. `services/account-guards.ts`: `isLastClubAdmin` extracted (the assert keeps its behaviour);
   `services/account-deletion.ts` reads the blockers (last administrator, the `payments` notice `cash_held` through the
   existing departure contributor) and the page state; `foundation` exports `userLinkCount` and `clearSessionCookies`.
5. Command `people.accounts.self_delete` in `commands/accounts.ts`, sharing `deleteLoginAndUnlink` with
   `close_account`; route `api/me/account/route.ts` (cookies cleared, 429 via `limitAccountDeletion`); error codes
   `account_delete_blocked` (409) and `account_delete_confirm` (400); event `people.account.self_deleted`; subscriber
   `notify-account-self-deleted` with two e-mail templates and in-app types (administrators; the person or a minor's
   guardians).
6. UI: `ClubDeleteAccountPage` on `/club/profile/delete-account`, "Delete account" section on the profile, the
   signed-out `club_core` page `/account-deleted`; `/account-deletion` now leads to "Delete account"; Facebook deletion
   page text points to it; en/pl texts.
7. Isolation inventory: `GET` read probe, `DELETE` exempt (it takes no id and would delete the probing user).
8. Integration tests TEST-GP05 (API), TEST-GP06 (club A token on club B's address, club-domain app), TEST-GP07 (phone
   page); TEST-GP03 updated for the new `next` path; `requestWithHost` added to `_fixtures/host-request.ts`.
9. People README, spec changelog file, lesson `audit-actions-list-needs-view-tenant` extended.

## Decisions

- **Transactions.** DD-GP06 says the request is filed and the login deleted "in the same transaction". The platform's
  `auth.users.delete` could join ours (`ctx.transactionalEm`), but its `auth.user.deleted` subscribers (identity links,
  web push) are persistent and delivered inline on their own connections, which could wait on our uncommitted user
  delete. So the command follows `close_account`: blockers checked first, then the login deleted, then one transaction
  clears `user_id` and files the request. A refused deletion still files nothing; an open request of the person is
  marked for erasure instead of inserting a second one, so the last step cannot fail on the one-open-request index.
  Recorded in the spec changelog file.
- **Status codes.** The sole administrator gets the existing 422 `last_club_admin` (the API table and BR-GP2); GP-AC-07
  says 409 loosely. Cash held answers 409 `account_delete_blocked` with `blockers`.
- **Minor and the tick.** A minor's `requestErasure` is ignored (not refused): the page never offers it.
- **Confirmation e-mail.** Sent through the audience to the person's contact e-mail, which the person record keeps
  (account creation copies the login there when empty); a minor's guardians get it instead. Keyed by a fresh deletion
  id carried as the event `id`, so a person invited again and deleting again is told again.
- **Success page.** `/account-deleted` lives in `club_core` (public pages); the finder link uses `APP_URL`.

## Commands and results

- `yarn generate` — ok; `yarn typecheck` — ok.
- Unit: `yarn test` — first run 1 failure (`people error codes` table test needed the two new codes), fixed; the new
  lib files at 100 % line/branch/function coverage.
- Static: `route-isolation:check`, `contracts:check`, `i18n:check-hardcoded --strict`, `qa-texts:check`,
  `glossary:check`, `di-commands:check`, `spec-changelogs:check`, `lessons:check`, `secrets:check`, `typecheck:qa`,
  `ds:check` — all ok; `yarn format` and eslint on the changed files clean.
- Integration (`yarn test:integration:vereino --filter <ID>`, local Testcontainers):
  - TEST-GP05 first run failed at the audit assertion
    (`expect(audit.some((entry) => entry.commandId === 'people.accounts.self_delete')).toBe(true)`): the audit API shows
    the administrator only their own entries (known lesson); now counted by unencrypted `action_logs` columns. Rerun:
    passed.
  - TEST-GP06 passed, TEST-GP07 passed, TEST-GP03 passed.
- `yarn verify` and `yarn guard`: see the PR.

## Open problems / next steps

- Q-GP11/Q-GP12 (lawyer) still review the deletion and retention wording; they block the store release only.
- Manual check at 375 px en/pl light/dark is covered by TEST-GP07's axe scans in both schemes and locales; the owner may
  still look at it on a phone.
