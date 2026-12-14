# Run: #1529 phase 2 — the club access state's guards and seams move to `club_core`

- **Trigger:** cezar `vereino-issue` run `0a92f05b-99ca-401e-b3f2-2c497f7eab9a` (issue labelled `cezar`, 2026-12-14). Phase 1 merged as #1534; the owner approved Q-AS01 and Q-AS02 on #1529 (2026-12-13).
- **Skill:** `om-auto-fix-issue` (feature route, spec exists) with the repo-local override.
- **Spec:** `.ai/specs/2026-12-13-vereino-club-access-state.md`, phase 2.
- **Branch:** `feat/issue-1529-club-access-state-guards`.

## Goal

Phase 2 with no change in behaviour: every restriction reads the club-scoped state; `pilot_register` registers no
guard, middleware, page, intake service or `account_links` hook; the seams get generic names.

## Steps

1. Duplicate guard: no other active `vereino-issue` run for #1529. Claimed the issue (assignee, `in-progress`, claim
   comment naming this run).
2. `club_core`: `lib/access-guards.ts` (allow-lists, moved verbatim; DD-AS11 replaces the `pilot_register.` prefix rule
   by `club_core.access_state.`), `services/access-guards.ts` (interceptor refusal, API guard, page redirect and
   middleware, public intake guard, `account_links.clubAccess` hook), `clubCore.accessState` gains
   `restrictionsActive`, `restrictedClubOf`, `holdsClubAdmin`; `commands/interceptors.ts`
   (`club_core.access-read-only`), `backend/middleware.ts` and `frontend/middleware.ts` (`club_core.access-restriction`),
   `frontend/club/lapsed` (moved with `git mv`; same URL and test ids; keys `club_core.access.lapsedPage.*`); error codes
   `club_read_only`, `club_access_lapsed`, `club_unavailable` moved; `di.ts` registers `apiRequestGuard` and
   `clubCore.publicIntake` while restrictions are active and `account_links.clubAccess` always.
3. `foundation`: `PUBLIC_INTAKE_SERVICE = 'clubCore.publicIntake'`. `account_links`: `services/club-lapse.ts` →
   `club-access.ts` (`CLUB_ACCESS_TOKEN`, `ClubAccessHook`).
4. `pilot_register`: guard code, middleware, page, interceptor, hook, error codes and catalog keys removed;
   `services/lapse.ts` keeps `holdsClubAdmin` (sign-in capture), `setOffboardingNotice` and
   `lapseRestrictionsActive` (for `lapse-status`); TEST-AS06 (`services/__tests__/no-club-guards.test.ts`).
5. Tests: unit tests for both new `club_core` files (including the DD-AS11 equivalence), TEST-AS02 (new), ISSUE-1262
   syncs the state after writing the register row, TEST-PR09 reads the moved catalog key.
6. Docs: `AGENTS.md` (pilot register exception), `BACKWARD_COMPATIBILITY.md`, `docs/ops/clubs.md`,
   `club_core/README.md`, lesson `club-guards-keyed-on-session-tenant-miss-cross-club-paths`, spec changelog file.

## Decisions

- The guard service resolves `clubCore.accessState` from the container, so the guards and the service share one
  restriction rule (`restrictedClubOf` answers null while restrictions are off).
- `account_links.clubAccess` is registered always (inert while restrictions are off), as the spec's phase 2 says;
  `apiRequestGuard` and `clubCore.publicIntake` only while active, as before.
- The `/club/lapsed` page's `data-testid` values (`pilot-lapsed-*`) stay (DD-AS09).
- ISSUE-1282 needed no change: its daily runs already sync the state.

## Commands and results

- `yarn verify`: first run failed at `lint` (6 `require-await` / assertion errors in the new service test); fixed,
  `yarn verify --from lint`: all 23 steps passed (typecheck, lint, format, contracts, unit tests, build).
- `yarn test:integration:vereino --filter <id>`, one id per run: TEST-AS02 1 passed, TEST-PR09 1 passed,
  ISSUE-1262 1 passed, ISSUE-1282 1 passed.
- Exit gate (spec phase 2): with `pilot_register` commented out in `src/modules.ts` (not committed), `yarn generate`
  and `yarn typecheck` passed, `node scripts/vereino-ephemeral.mjs start --port 5701` built and started the app,
  `GET /api/pilot_register/club-status` answered 404, and `login-smoke.mjs` (agent-browser v0.38.2, the CI pin, checksum
  verified) printed "signed in and reached …/backend" (exit 0). The first smoke attempt failed because Chromium's
  singleton socket path under the long cezar `TMPDIR` was too long; a short private dir under `$HOME/tmp` fixed it.
  `src/modules.ts` restored and regenerated afterwards.

## Open problems / next steps

- Phase 3 (usage counter names `clubUsageCounts.<module>`) remains for a later run; it sets the spec to Implemented.
