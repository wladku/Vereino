# Run: each club's part of "All clubs" checks the current grants (#1969)

- **Trigger:** cezar `quick-task` run, owner request of 2026-12-25 (approved fix for #1969).
- **Issue / branch:** #1969 / `fix/issue-1969-guardian-club-permissions` (from `origin/main` `7eee7848f`).

## Goal

When a guardian's role or guardianship in a linked club ends, that club's part of "All clubs" (`GET
/api/account_links/all/actions`, `all/calendar`) lists nothing that the role or the guardianship gave. The guardian's own
unread announcement may stay while they are still a member of that club.

## Steps

1. Duplicate guard: no other queued or running run for #1969 created before this one.
2. Added the integration test `packages/app/.ai/qa/tests/account_links/ISSUE-1969-limits-and-lost-role.spec.ts`
   (issue #1969's two scenarios: an ended guardianship in club B; the sessionless link limits and the merge limit).
3. Read the grant check of each club (`account_links/services/all-clubs.ts`, `subjectOf().holds`) and the platform
   `rbacService`: it used the cached `userHasAllFeatures`. Ran the test on the unchanged code to confirm the cause
   before changing it.
4. Fix: new pure helper `holdsCurrentGrant` in `account_links/lib/all-clubs.ts`, which calls the platform's uncached
   `userHasAllFeaturesWithEntityManager` on a forked entity manager; `subjectOf().holds` uses it. All five
   contributors (`people`, `activities`, `payments`, `communication`, `club_documents`) go through `holds`, so each
   reads the current grants of its club.
5. Unit tests for `holdsCurrentGrant`; spec changelog row; lesson `cross-club-grant-check-reads-current-grants`.

## Decisions

- The uncached check over wrapping the read in another cache namespace: it reads the role tables directly, so the
  answer does not depend on which cache entries a role change refreshes. Its cost is one ACL load per club and
  contributor check of the caller's own linked clubs (a handful per request).
- No migration, no new dependency, no contract change.

## Files changed

- `packages/app/src/modules/account_links/lib/all-clubs.ts`, `lib/__tests__/all-clubs.test.ts`
- `packages/app/src/modules/account_links/services/all-clubs.ts`
- `packages/app/.ai/qa/tests/account_links/ISSUE-1969-limits-and-lost-role.spec.ts` (new)
- `.ai/specs/changelog/2026-12-02-vereino-guardian-account-across-clubs/2026-12-25-issue-1969-current-grants.md`
- `.ai/lessons/cross-club-grant-check-reads-current-grants.md`

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1969` on the unchanged code: the ended-guardianship test failed
  (`charges_open` still listed for club B after 60 s); the limits test passed.
- Same command with the fix: `2 passed (3.5m)`.
- `yarn workspace @vereino/app jest src/modules/account_links/lib/__tests__/all-clubs.test.ts`: 14 passed.
- `yarn typecheck`: exit 0.
- `yarn lessons:check`: valid.
- `yarn verify`: the first run stopped at `lint` (`@typescript-eslint/require-await` on the unit test's fake
  methods); after the fix `yarn verify --from lint`: `[verify] all 23 step(s) passed` (the steps before `lint` had
  passed in the first run).
- `yarn guard` (compared with `7eee7848f`): no blocking findings.

## Open problems / next steps

- None in this PR.
