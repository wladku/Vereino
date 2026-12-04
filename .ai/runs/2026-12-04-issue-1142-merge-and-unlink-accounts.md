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

(filled in below as the run proceeds)
