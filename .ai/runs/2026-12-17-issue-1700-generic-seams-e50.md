# Run: issue #1700 — E50 generic seams (D-067): PC-0 to PC-3, PC-4 verified

- **Goal and trigger:** cezar run (`vereino-issue` workflow, label `cezar`) for #1700. Build the generic seams the owner
  approved on 2026-12-17 for an Enterprise module (D-067, epic #1651). Each seam is documented without naming the
  Enterprise feature.
- **Issue / branch:** #1700, `feat/issue-1700-generic-seams-e50`, cezar worktree `e0bd1fb2-…`.
- **Spec:** no feature spec in this repository (D-067: the feature spec is private). The seams are documented in the
  contracts table of `.ai/specs/2026-11-23-vereino-enterprise-package.md` and, for PC-3, in the web push spec. Each spec
  has a changelog file.

## Steps

1. Duplicate guard (`/api/v1/runs`): only this run for #1700. Claimed #1700 (assignee, `in-progress`, `🤖` claim
   comment naming the run).
2. **PC-0:** `src/modules.ts` registers `host_venue` from `@vereino/enterprise` inside the `enterprise-switch` block.
   The public fixture gets a stub module `host_venue` (`index.ts` with `metadata`, empty catalogs). It is also listed
   in `ENTERPRISE_MODULE_IDS`, the README and the package description. This follows the same pattern as #1600.
3. **PC-1:** `activities.placeSessions.plannedSessions(scope, placeIds, window, em?, options?)`. Setting
   `options.include` to `['cancelled', 'done']` (or either one) adds those sessions. The status rule lives in
   `lib/place-sessions.ts`. Every `PlaceSessionEntry` now also carries `date` (`occurrence_date`) and `status`, next
   to id, start, end, place, activity, group, section and coach. The default stays `planned` only, and every facilities
   caller maps fields explicitly, so its output does not change. No route.
4. **PC-2:** `groups.activeParticipantCounts` (scoped DI service,
   `services/active-participant-counts.ts`): `activeParticipantCounts(scope, groupIds, onDate) → Record<groupId,
   number>`. The rule lives in `lib/participant-counts.ts`: distinct people per group, live `participant` memberships
   active on the date, live groups only. A group that is deleted, unknown or from another club counts 0. It returns no
   person ids.
5. **PC-3:** the web push allow-list registration seam. `lib/categories.ts` adds `RegisteredAllowListEntry`,
   `pushAllowListToken(type)` (`web_push.allowList.<type>`), `registeredEntryProblem` and `registeredAllowListEntry`.
   `registeredEntryProblem` checks the type format, rejects built-in types and keeps the closed categories. It allows
   at most 5 params, all unique identifiers, none of `FORBIDDEN_PUSH_PARAMS`. The template key must not start with
   `web_push.`, and the fallbacks must be non-empty, at most 160 characters, with placeholders taken only from params.
   `services/allow-list.ts` adds `registerPushAllowListEntry` (throws at boot on a problem) and
   `resolveAllowListEntry`: built-in first, then a registered entry, which is checked again on every use (fail
   closed). The outbox now resolves through it. `push-copy.ts` renders a registered entry's own catalogue key and
   fallbacks.
6. **PC-4, verified first (subagent investigation, read-only):** not met today.
   - `/club` asks only for `people.self` (`people/frontend/club/page.meta.ts`). A module role that holds `people.self`
     opens it, and no role name is checked anywhere.
   - A user with only a module role has no linked person: role sync gives every linked person `vereino_member`. That
     user sees only the "not linked" notice (`ClubFrame`, `GET /api/people/me` → `person_not_linked`), with no
     navigation and no Today spots.
   - The member navigation is a closed table (`MEMBER_MORE_DESTINATIONS` in `@vereino/ui`), so no module can add an
     entry.
   - Every widget on the Today spots reads the person's profile.

   Making PC-4 work needs design choices: how a module declares entries, what an unlinked user's frame and Today show,
   and a new route with its isolation probes. Those choices are put to the owner; this PR does not change the shell.
7. Docs: `activities/di.ts`, `groups/di.ts` and the groups README, `web_push/di.ts`, the web push spec (allow-list
   row) and the Enterprise package spec (contracts table), each with a changelog file.

## Decisions

- PC-1 is an optional fifth argument of the existing method, not a new method. The issue asks for an option on the
  existing read with the default unchanged. The new entry fields are additive. `sectionId` keeps its meaning (the
  group's section) so that facilities behaviour stays the same.
- PC-2 is a new token rather than a change to `groupsActiveParticipantCount`. The pilot register's window count keeps
  its contract.
- PC-3 registration goes through DI (`asValue` under a token). A registering module does not need to import `web_push`,
  which fits DD-E08's "no core internals". The helper is optional.
- PC-3 refuses the same person and free-text variables the built-in list never reads (DD-WP04), so a registered entry
  cannot weaken the lock-screen rule.
- PC-4 is not implemented without the owner's choice (AGENTS.md Ask First: architecture and public contracts). The
  verification is in the PR and on the issue.

## Files changed

- `packages/app/src/modules.ts`; `packages/app/.ai/qa/fixtures/enterprise-overlay/` (README, `package.json`,
  `src/index.ts`, `src/modules/host_venue/**`)
- `packages/app/src/modules/activities/{di.ts,services/place-sessions.ts,lib/place-sessions.ts,lib/__tests__/place-sessions.test.ts}`
- `packages/app/src/modules/groups/{di.ts,README.md,services/active-participant-counts.ts,lib/participant-counts.ts,lib/__tests__/participant-counts.test.ts}`
- `packages/app/src/modules/web_push/{di.ts,lib/categories.ts,lib/push-copy.ts,services/allow-list.ts,services/outbox.ts,lib/__tests__/registered-entries.test.ts,services/__tests__/allow-list.test.ts}`
- `.ai/specs/2026-11-23-vereino-enterprise-package.md`, `.ai/specs/implemented/2026-12-02-vereino-web-push-notifications.md`
  and one changelog file each

## Commands and results

- `npx jest src/modules/web_push …participant-counts… …place-sessions…`: 17 suites, 99 tests passed. The first run had
  one failure: a locale-dependent date assertion ("Thu, Dec 17" vs "Thu, 17 Dec"). It was fixed by asserting through
  `shortDate`.
- `yarn generate` ok; `yarn typecheck` exit 0.
- `yarn verify`: the first full run failed at `lint` (3 errors in the new `web_push` allow-list service and its test: `String()` on a string, void arrow shorthands in `expect(() => …)`); fixed, then `yarn verify --from lint`: all 23 steps passed (generate, typecheck, typecheck:packages, typecheck:qa had passed in the first run). `yarn typecheck` exit 0 after the fix.

## Open problems / next steps

- PC-4 waits for the owner's design choice. It goes in a follow-up PR on #1700.
