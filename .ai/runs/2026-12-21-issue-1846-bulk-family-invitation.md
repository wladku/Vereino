# Run: bulk family invitation, phase 1 (E53-S02 #1846)

- **Trigger:** cezar run `14ffa99d` (`/om-auto-fix-issue 1846`), the issue labelled `cezar` by the owner.
- **Spec:** `.ai/specs/2026-12-19-vereino-family-invitations-after-import.md`, phase 1 (status set to `In progress`).
- **Branch:** `feat/issue-1846-bulk-family-invitation`.
- **Approvals:** owner comment on #1756 (2026-12-21): Ask First items 1–4 (the bulk routes, the command), Q-FI02 and
  Q-FI03 with the recommended defaults. No migration in this phase.

## Goal

Phase 1 as the spec lists it: the administrator previews the whole club, a section or a group in six categories and
invites the "will be invited" guardians in chunks of 50, idempotently, under a club lock and a club limit, from the
new panel page `/backend/people/invitations` (menu item, import result link), with TEST-FI01…TEST-FI04 and the
ISSUE-628 probes of the new route.

## Steps

1. Duplicate guard: only this run was queued or running for #1846; docs PR #1842 is merged. Claimed the issue
   (assignee, `in-progress`, claim comment).
2. Pure logic `people/lib/bulk-invitations.ts` (categories in the spec's order, preview, send split, chunks, lock key,
   selection kind) with unit tests at 100 %; the club limit `bulkInvitationLimits` (600/h, one point per id) in
   `lib/account-limits.ts` with its test.
3. Foundation helpers `accountStates` (one query of the users' states) and `takenLogins` (logins already in the tenant,
   by e-mail hash, nothing decrypted), exported from `@/modules/foundation`.
4. `people/services/bulk-invitations.ts` (`bulkInvitationPlanFor`: participant groups → guardianships → persons
   decrypted in memory → account states → taken logins → plan; any reach but the club's reads an empty plan in phase 1).
5. `people/data/queries.ts` `withBulkInvitationLock`: a session-level `pg_try_advisory_lock` on one reserved pool
   connection (DD-FI04), released in `finally`; not acquired → 423 `bulk_invitation_running`.
6. Command `people.invitations.bulk_invite`: 50-id cap (400 `bulk_invitation_too_many_ids`), club administrator only,
   plan recomputed under the lock, each invitee through the existing `people.persons.create_account` on the command bus
   (input marked `bulk: true` so its own audit entry carries `bulk`; the person route clears that key); per-person
   failures reported, never the call's status; `buildLog` with counts and the selection kind only, `replayable: false`.
7. `createPersonAccount` gained the `allowedKinds` option (default `club_admin`), the deliverable phase 2 widens with the
   coordinator and the IL-D03 re-check.
8. Route `GET`/`POST /api/people/invitations/bulk` (metadata, openApi, club limit before the command).
9. Page `/backend/people/invitations` (`BulkInvitationsPage`: selection, tabs with counts inside `TabsContent`,
   `DataTable` per category, confirm dialog, progress in an `aria-live` region, result with focus, retry, 423/429
   messages, empty state), menu item People → Invitations (pageOrder 25), the import result link, i18n en/pl.
10. Isolation inventory: `read` probes of the new route with club B's group, section and guardian (`POST` reads by
    design, as the order-link request: every foreign id is skipped `not_in_plan`).
11. Tests: `people/TEST-FI01` … `TEST-FI04` (fixture `_fixtures/bulk-invitations.ts`), TEST-N01's People menu.

## Decisions

- **423 status.** The spec names 423 for `bulk_invitation_running`; `@vereino/core` `ErrorStatus` did not list it, so
  423 was added (additive type widening; `contracts:check` accepts any 4xx).
- **Per-person audit.** The invitations go through the command bus so each account keeps the existing
  `people.persons.create_account` audit entry (spec *API* row), marked `bulk: true` through an optional input key that
  only the bulk command sets.
- **Blocked or dangling account.** A guardian whose `user_id` points to no readable user is counted under `blocked`
  (cannot be invited, `create_account` would answer `account_exists`).
- **Rate limit.** One point per id sent, consumed by the route before the command (a refused call may spend points).

## Commands and results

- `jest people/lib/__tests__/bulk-invitations.test.ts` — 100 % lines, branches, functions of `lib/bulk-invitations.ts`.
- `yarn verify` (first run) — failed at `lint`: 15 errors (the `pg` pool type does not resolve in the app, so every
  call on `getNativeClient()` was unsafe; `@mikro-orm/*` imported in a route; a void arrow). Fixed with a local
  `LockPool` type, the fork moved into `services/bulk-invitations.ts`, braces. Resumed `--from lint`: failed at `test`
  (`people-rules.test.ts` lists every people error code); added the two codes. Resumed `--from test`: passed.
- `yarn test:integration:vereino --filter TEST-FI01` — failed twice on test assertions only: the bulk run's audit
  context also holds the platform's `actorSubject`, and the audit row names the actor by e-mail (lesson
  `audit-context-gains-actor-subject`); asserted with `toMatchObject` and on the context only. Then passed.
- `TEST-FI02` passed; `TEST-FI03` passed (60 invited in chunks of 50 + 10, the concurrent chunk got 423, 51 ids 400);
  `TEST-FI04` passed (pl, en, axe light and dark, 375 px, send, result, empty state, no console error or 403/404).
- `ISSUE-628` failed once: `PUT /api/people/persons/{id}/account` answered 400 `unrecognized_keys: bulk` — the edit
  that clears `bulk` on the account route had also hit the `PUT` handler. Reverted there (only `POST` clears it).
- `TEST-N01` passed (People → Invitations after Applications); `TEST-F04` passed (create account unchanged).
- Final: `yarn verify` — all 28 steps passed; then `ISSUE-628` and `TEST-FI04` passed again on that build.

## Open problems / next steps

- Phase 2 (summary, widget, phone surfaces, coordinator with Q-FI01) and phase 3 (reminder, migration) stay open.
