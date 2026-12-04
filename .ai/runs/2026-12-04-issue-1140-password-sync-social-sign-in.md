# Run: issue #1140 (E39-S03 Phase 2) — one password kept in sync, social sign-in across linked clubs

- **Goal and trigger:** cezar `vereino-issue` run `26fc2019` (label `cezar` on #1140, 2026-12-04T17:43Z): build Phase 2 of `.ai/specs/2026-12-02-vereino-guardian-account-across-clubs.md` (REQ-GA03, AC-GA03; TEST-GA06, TEST-GA03 re-run).
- **Spec / issue / branch:** spec phase 2; #1140 (epic #1077, story #1082); branch `feat/issue-1140-password-sync-social-sign-in` (the earlier run's local branch `feat/issue-1140-one-password-linked-clubs` held only its "blocked" log, carried over here by cherry-pick).
- **Approvals:** Q-GA04 (copy the person's own hash; never a staff reset) default applied on #1082; the new `foundation` event is additive (Q-GA08); one additive migration of the module (`password_fingerprint`, see Decisions; pre-approved on #1077: "one new module for this epic and its additive migrations"); no new dependency.

## Steps

1. Duplicate guard: no other queued or running run for #1140. Phase 1 (#1139) merged on `main` (`5a5bb18d`), so the earlier blocker is gone. Claimed #1140 (assignee, `in-progress`, `🤖` comment).
2. Foundation: event `foundation.password.self_changed` (`events.ts`); `announceOwnPasswordChange` (`services/own-password.ts`) called by `src/app/api/auth/profile/route.ts` after a successful own change and the session renewal; `findLinkForSignIn(…, clubTenantId?)` asks the optional DI mapping `account_links.socialSignIn` when the link sits in another club than the address of the sign-in, and `issueSession` neither writes nor names another club's identity link.
3. `account_links`: pure rules `lib/password-sync.ts` (+ unit tests); command `account_links.password.copy` (`commands/password.ts`); `services/password-sync.ts` (subscriber entry and the club job's retry); subscriber `password-self-changed.ts` (inline); `services/social-sign-in.ts` registered in `di.ts`; `me` gains `passwordSynced`, `passwordSyncedAt`; profile section widget `profile-clubs` on `vereino:club:profile:sections`; `account_links cleanup` prints `passwords`.
4. `AGENTS.md`: the DD-GA03 entry lists the two new callers (password sync, social sign-in mapping).
5. TEST-GA06 written (`packages/app/.ai/qa/tests/account_links/TEST-GA06-one-password-and-social-sign-in.spec.ts`); `at` fixture accepts `PUT`.

## Decisions

- **Retry without delegation.** `password_synced_at` holds the time of the own change a club's user carries; the source club's row gets it first, with `password_fingerprint` (SHA-256 of the hash the person set; new nullable column, additive migration `Migration20261204175743_account_links`, covered by the owner's pre-approval on #1077 of the module's additive migrations). A copy (first or retried) is made only while the source user's hash still has that fingerprint: a staff reset or e-mail reset at the source afterwards is never copied (DD-GA06, review finding C1). The source is marked only while `users.updated_at` is not later than the event's `changedAt` (taken after the change and the session renewal answered).
- **First attempt failed (TEST-GA06 step 2):** the retry used `users.updated_at <= password_synced_at` as the witness and copied nothing: `Expected: 1, Received: 0` at `expect(cleanupClub(clubB).passwords).toBe(1)`. Cause: a sign-in moves `updated_at` (`updateLastLoginAt` changes the managed user and `createSession` flushes it). Replaced by the fingerprint; lesson `copied-credential-only-while-source-unchanged`.
- **Inline subscriber.** Not persistent: the queue workers may not run in the request's process, and the spec's retry is the daily club job. A failed club stays pending and is retried there.
- **Sessions.** A copy ends the target user's sessions, as the platform does for the club where the person changed it.
- **`passwordSynced`** compares the two users' hashes on the server (only the boolean leaves): after a staff reset in a linked club it shows "not changed yet" until the next own change.
- **Switch.** Sync and the sign-in mapping run only while `VEREINO_ACCOUNT_LINKS` is on.

## Commands and results

- `yarn generate` — ok. `yarn typecheck` — ok. `npx jest src/modules/account_links/lib` — 25 passed.
- `yarn test:integration:vereino --filter TEST-GA06` — run 1 failed (step 2, see Decisions); after the fingerprint fix: `1 passed (1.7m)`.
- `yarn test:integration:vereino --filter TEST-GA03` (re-run, AC) — `1 passed (1.6m)`.
- `yarn verify` — `all 25 step(s) passed`. `yarn guard` — no blocking findings (warning: `AGENTS.md` changed, the DD-GA03 callers entry).

## Files changed

`foundation`: `events.ts`, `services/own-password.ts`, `services/identity.ts`, `api/identity/round-trip.ts`, `index.ts`; `src/app/api/auth/profile/route.ts`. `account_links`: `commands/password.ts`, `lib/password-sync.ts` (+ test), `services/password-sync.ts`, `services/social-sign-in.ts`, `subscribers/password-self-changed.ts`, `data/entities.ts`, `data/queries.ts`, migration `Migration20261204175743_account_links.ts` (+ snapshot), `services/links.ts`, `api/me/route.ts`, `services/cleanup.ts`, `cli.ts`, `di.ts`, `lib/club-jobs.ts`, profile widget and component, client types, i18n. Tests: `TEST-GA06`, fixture `at` (PUT). Docs: `AGENTS.md`, spec changelog entry, lesson `copied-credential-only-while-source-unchanged`.

## Open problems and next steps

- The migration (one nullable column) is generated and reviewed, never applied to a dev or real database.
- Phase 2 exit gate on staging (a guardian changes the password at one club and signs in with it at the other; Google at both) is for the owner after merge.
- Phases 3–5 of the spec stay open (#1141 onwards).

## Re-merge of main (2026-12-05, PR #1167 was CONFLICTING after #1141)

- Merged `origin/main` (phase 3 "All clubs", #1168). Conflicts: `services/links.ts` (main split `clubsOfAccount` out of `linkedClubs`; kept main's `clubsOfAccount` and moved the phase 2 password state — `passwordSynced`, `passwordSyncedAt` — into `linkedClubs`, which reads each other club's user in that club's scope), `widgets/injection-table.ts` (both spots kept), `i18n/en.json` + `pl.json` (both key sets, sorted), `AGENTS.md` (DD-GA03 callers: main's "All clubs" routes plus this PR's password sync and social sign-in mapping).
- `yarn generate`, `yarn typecheck` — ok. `yarn verify` — `all 25 step(s) passed`.
- `yarn test:integration:vereino --filter` TEST-GA06 `1 passed (1.8m)`, TEST-GA07 `1 passed (1.6m)`, TEST-GA08 `1 passed (1.8m)`, TEST-GA05 `1 passed (1.6m)`.
