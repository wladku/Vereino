# Run: #1262 — a lapsed club reachable through account_links

- **Trigger**: cezar `vereino-issue` run `7c6d82f0-2210-4d18-8b4b-7c4fe1f452aa`, issue labelled `cezar` on 2026-12-07.
- **Issue**: #1262 (security report finding F-1; owner decision 2026-12-07: option 1, AGENTS.md exception widening approved).
- **Branch**: `fix/issue-1262-lapsed-club-account-links`.

## Goal

With `VEREINO_PILOT_LAPSE_RULE=on` and `VEREINO_ACCOUNT_LINKS`, a club restricted by its lapsed pilot must not be read
through "All clubs" by a person without `club_admin` there, and must take no link, merge or unlink write.

## Steps and decisions

1. Duplicate guard: no other queued/running run for 1262. Claimed (assignee, `in-progress`, 🤖 comment).
2. Root cause confirmed: the lapse guards key on `auth.tenantId`; `account_links` reads other clubs in their own scope
   and writes with `jobCommandContext` (no user), which `readOnlyRefusal` lets through.
3. Optional DI hook `account_links.clubLapse` (pattern of `account_links.allClubs.<module>`): `account_links` defines the
   token and type (`services/club-lapse.ts`) and never imports `pilot_register`; `pilot_register` registers
   `services/account-links-lapse.ts` (scoped, every container), inert while `lapseGuardsActive()` is false.
   - `readRefused(club, userId)`: restricted and the club's user lacks `club_admin` → "All clubs" answers the club
     `unavailable` before any contributor runs (asked from the club's own subject container).
   - `assertWritable(club)`: restricted → 403 `club_read_only` (pilot_register's error), whoever asks — the same as the
     command interceptor treats a club user.
4. Writes refused in the commands (authoritative): link (invited + origin club), merge (receiving + joining, before a
   code attempt is counted), unlink (every removed row's club, checked after `removeRows` inside the transaction so a
   refusal rolls back). Early refusals before anything is spent or e-mailed: `confirmLink`, `startMerge`,
   `openMergeRequest`. Decision: a link or merge with a restricted club on either side is refused (both sides' account
   rows change).
5. OpenAPI: 403 `club_read_only` documented on the five write routes; the `state` description of the All clubs club.
6. `AGENTS.md` pilot register exception names the new caller (owner-approved on the issue).
7. Spec changelog file for the pilot register spec; lesson
   `club-guards-keyed-on-session-tenant-miss-cross-club-paths`.
8. Integration test `account_links/ISSUE-1262-lapsed-club-from-linked-club.spec.ts`.

## Commands and results

- `yarn typecheck` — exit 0.
- `yarn test:integration:vereino --filter ISSUE-1262` — first two runs failed on the test's own setup (creating a
  person, and the sessionless link request, in B after it went read-only were refused by the existing guards:
  `POST /api/people/persons {"code":"club_read_only"}`, then `{"code":"club_access_lapsed"}` at line 161); moved that
  setup before the lapse; third run: `1 passed (1.8m)`.
- `yarn test:integration:vereino --filter TEST-GA07` / `TEST-GA09` / `TEST-GA01` — each exit 0.
- `yarn verify` — `all 26 step(s) passed`.

## Open problems / next steps

- Out of scope (named in the issue): GDPR and sessionless intake during a lapse (#1233). The password sync
  (`account_links.password.copy`) still writes a password hash into a restricted club's user from a linked club's
  password change; not in the acceptance criteria, noted in the PR.
