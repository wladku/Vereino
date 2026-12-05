# Run — #1142 guardian account phase 4: merge an existing second account, and unlink

- **Trigger:** cezar `vereino-issue` run `a9c2dea1` (2026-12-04), skill `om-auto-fix-issue` with the repo-local override.
- **Issue:** #1142 (E39-S05, epic #1077). **Spec:** `.ai/specs/2026-12-02-vereino-guardian-account-across-clubs.md`,
  Phase 4 (J-GA05, J-GA06, BR-GA3, BR-GA4, BR-GA10, DD-GA10, REQ-GA05, TEST-GA09).
- **Branch:** `feat/issue-1142-merge-and-unlink-accounts`.

## Goal

A person who already holds accounts in two clubs merges them after proving both e-mail addresses with one-time codes
(locked after 5 wrong codes); the joining club account takes the receiving account's password hash (Q-GA04). Anyone can
unlink a club; unlinking removes only the link (BR-GA10) and the last remaining row (BR-GA4).

## Plan

1. Entity `account_links_merge_requests` (receiving club's scope) + additive migration (pre-approved on #1077), the
   table in `ACCOUNT_LINKS_CLUB_TABLES`, purge in `account_links.cleanup` (24 h after the request ends).
2. Pure rules in `lib/rules.ts` (merge request lifetime and lock, code check outcome, cleanup cut-off) with unit tests.
3. Routes: `POST merges` (joining club, issues a `merge` handoff for the receiving club), `POST merges/start` (receiving
   club, signed in: spends the handoff, opens the request and e-mails both codes), `POST merges/confirm`,
   `DELETE memberships/{id}` (version `updatedAt`); `me` gains `updatedAt` per club. Commands
   `account_links.memberships.merge` and `account_links.memberships.unlink`; events `.merged`, `.unlinked`.
4. UI: `merge` purpose on `/club/link/[code]` (confirm, then two code fields), profile section "Accounts in other
   clubs" on `vereino:club:profile:sections` (list, unlink with confirmation, start a merge). i18n en/pl.
5. Isolation inventory, `AGENTS.md` callers, spec changelog, TEST-GA09.

## Steps and decisions

1. **Duplicate guard and claim.** `GET /api/v1/runs`: the only other run of #1142 (`468de20a`, 2026-12-03) was done; it
   had stopped because phase 1 (#1139) had not merged. #1139 merged as #1146, so the blocker is gone. Claimed with
   assignee, `in-progress` and the `🤖` comment naming this run, worktree and branch.
2. **Entity and migration.** `MergeRequest` (`account_links_merge_requests`, `ScopedEntityBase` in the receiving club's
   scope) with `joining_organization_id` (the spec listed only the tenant; every read of the joining club needs both)
   and `ended_at` (when the request was merged, locked or replaced; the 24 h cleanup and the 15-minute lock count from
   it). `yarn db:generate` ran offline from the module snapshot: one new table and two indexes, nothing else changed.
   Header comment and `down()` added by hand. Joined `ACCOUNT_LINKS_CLUB_TABLES`; `account_links.cleanup` purges it.
3. **Rules (`lib/rules.ts`).** Merge lifetime (15 min), five attempts, 15-minute lock, `mergeRequestStanding`,
   `mergeAttempt`, `versionOf` / `versionMatches`, and the `merge` handoff now lives 15 minutes like a `link-request`
   (the person may have to sign in at the receiving club first). Unit tests keep 100 %.
4. **Flow.** `POST merges` on the joining club (signed in; the receiving club from the typed address through the D-024
   lookup; 409 `already_linked` when the joining user is linked; 3 per user per day through the fail-closed limiter)
   issues a `merge` handoff. **Decision:** the spec named only `merges` and `merges/confirm`, but the codes must be sent
   once the receiving user is signed in, before the confirmation; a new route `POST merges/requests` spends the handoff
   on the receiving club's address, opens the request for the session user (closing an older open one) and e-mails a
   code to each account. `merges/confirm` takes the session user's newest request, never an id from the client.
   Codes reuse the second factor's helpers (CSPRNG, HMAC keyed with the request id, constant-time check), exported from
   `@/modules/foundation` (additive).
5. **Status of the lock.** The spec said 423; `ErrorStatus` of `@vereino/core` (S6.7) has no 423, so `merge_locked`
   answers 429 (too many attempts, retry later) rather than widening the engineering standard. Recorded in the spec's API
   table and changelog.
6. **Commands.** `account_links.memberships.merge` returns an outcome instead of throwing for a wrong entry, so the
   counted attempt commits; under the account's advisory lock it re-plans (BR-GA1…BR-GA3), copies the receiving user's
   password hash into the joining user in the joining club's scope (Q-GA04; a social-only receiving account copies
   nothing) and writes the rows (`origin` for a first link, `merge` for the joining row).
   `account_links.memberships.unlink` checks the row's `updatedAt` under the lock and reuses `removeRows` (BR-GA4).
7. **E-mails.** Codes are sent synchronously (10 s timeout, subject ends with the code like the second factor);
   merge and unlink confirmations are sent best effort right after the commit, each in its own club's scope, rather
   than by a subscriber (no retries that could duplicate a message; nothing on club deletion or departure).
8. **UI.** `/club/link/[code]` handles `merge` (confirm → two code fields with masked addresses → done / locked).
   Profile section "Accounts in other clubs" (`vereino:club:profile:sections`): feature check first, hidden while the
   module is off; unlink with a destructive confirmation and the row's version; the merge start for an unlinked account.
   `me` answers `updatedAt` per club (additive).
9. **Contracts and docs.** Isolation inventory for the four routes; `AGENTS.md` lists the new callers of the approved
   system-scope reads (Q-GA01 named merge and unlink); spec API table and caller list; changelog
   `2026-12-04-issue-1142-phase-4.md`.
10. **TEST-GA09.** First run: the merge, the code checks and the rows all passed; the locale loop failed because the
    member shell speaks the club's default locale, not the `/api/auth/locale` cookie alone
    (`Expected substring: "Accounts in other clubs"`, received the Polish title). Fixed with the TEST-LF02 pattern
    (club `defaultLocale` + cookie, `html[lang]` asserted). Lint (`no-confusing-void-expression`, deprecated
    `FormEvent`, `<a>` to an internal page) and formatting fixed in the new components.

## Files changed

- `packages/app/src/modules/account_links/`: `data/entities.ts` (MergeRequest), `data/queries.ts`
  (`membershipUpdatedAt`), `lib/rules.ts`, `lib/error-codes.ts`, `lib/club-tables.ts`, `events.ts` (`.merged`),
  `commands/memberships.ts` (merge, unlink, cleanup purge), `services/merges.ts`, `services/merge-requests.ts`,
  `services/mails.ts`, `services/links.ts` (peek `merge`, `me.updatedAt`), routes `merges`, `merges/requests`,
  `merges/confirm`, `memberships/[id]`, `handoffs/peek`, `me`; `components/club/` (`LinkPage`, `MergeCodes`,
  `ProfileAccountsSection`, client); widget `profile-accounts`; i18n en/pl; migration `Migration20261204175539`.
- `packages/app/src/modules/foundation/index.ts` (code helpers and `emailSender` exported, additive).
- `packages/app/.ai/qa/tests/account_links/TEST-GA09-merge-and-unlink.spec.ts`, isolation inventory.
- `AGENTS.md` (callers), spec API table and changelog file, this run log.

## Commands and results

- `npx jest src/modules/account_links --coverage` → 24 passed; `lib/**` 100 % lines, branches, functions.
- `yarn db:generate` → only `account_links`: one table, two indexes.
- `yarn test:integration:vereino --filter TEST-GA09` → 2 passed (after the locale fix; the first run failed as above).
- `yarn test:integration:vereino --filter ISSUE-628` → 1 passed (inventory changed).
- `yarn test:integration:vereino --filter TEST-GA02` → 1 passed (peek and `me` changed).
- `yarn verify` → all 25 steps passed (a first run failed at `format:check` after an `eslint --fix`; formatted).
- `yarn guard` → no blocking findings; warning: `AGENTS.md` changed (the callers of the approved system-scope reads).

## Open problems and next steps

- A merge can make the strictest role stricter (BR-GA7) for the joining club's existing sessions; they get the rule at
  the next sign-in or switch, not at once. Worth a follow-up if the owner wants sessions ended at merge.
- Phase 2 (password sync, #1140) should also offer the `merge` copy path the same retry state as a self-service change.
- The exit gate's staging check (two pre-existing accounts with different e-mails) is the owner's, after deploy.
