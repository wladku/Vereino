# Run: issue #1537 — `club_core` club list for cross-club callers

- **Trigger:** cezar `vereino-issue` run `94b993a5-dad7-44e0-aecc-b47b30a3c411` (label `cezar` on #1537), skill `om-auto-fix-issue`.
- **Issue:** #1537 (feature, priority-medium, risk-medium), follow-up of D-063 point 2 and #1529.
- **Branch:** `feat/issue-1537-club-core-aggregate-settings`.
- **Spec:** none — the issue body records the owner's decision (2026-12-13) and the full scope (one DI service, no migration, no route, no UI); route `direct`.

## Goal

A generic, read-only `club_core` service listing every club of the instance with its tenant, organization, public slug
and club settings id, callable only outside any club, registered as an approved lookup in `AGENTS.md`, with unit tests
and an isolation test.

## Steps

1. Duplicate guard (`/api/v1/runs`): no other queued or running run for #1537. Claimed the issue (assignee,
   `in-progress`, `🤖` claim comment naming this run and worktree).
2. Read D-063 and the existing cross-club reads (`listLiveClubSlugs`, `lookupClubForOffboarding`,
   `pilot_register` `clubsWithJobState`, operator scope).
3. Implemented:
   - `club_core/lib/club-list.ts` — the caller type (`{ kind: 'shell' }` | `{ kind: 'tenant', tenantId }`), the
     fail-closed caller check and the row mapping;
   - `club_core/data/queries.ts` — `listLiveClubs` (every settings row with `deleted_at is null`) and `tenantHoldsClub`
     (any settings row of one tenant, tombstone included);
   - `club_core/services/club-list.ts` — `createClubCoreClubList`, registered in `di.ts` as `clubCoreClubList`;
   - error code `club_list_refused` (403) with `en`/`pl` messages;
   - `AGENTS.md` approved-lookup sentence and the module README's DI line.
4. Tests: `lib/__tests__/club-list.test.ts` (100 % of the pure file), `services/__tests__/club-list.test.ts` (the
   isolation test: a club tenant's caller is refused before the listing runs; shell and a no-club tenant get the list;
   a malformed caller never touches the database), `error-codes.test.ts` updated.

## Decisions

- **Name `clubCoreClubList`, not `clubCoreDirectory`:** `clubCoreDirectory` already exists (sections, institutions,
  places of one club).
- **Who may call:** the service names no operator feature (D-063: generic public services only), so it does not read
  `VEREINO_OPERATOR_*`. It allows an explicit shell caller, or a tenant that holds no club (operator or library
  tenant); a club's tenant — any club role, job or subscriber of a club — is refused with an error. A missing or
  malformed caller is refused (no missing scope read as "everything").
- **Isolation test as a unit test:** the issue asks for no route, CLI or UI, so no club role can reach the service
  through HTTP; the isolation test proves the refusal on the service itself with the SQL stubbed. No integration test
  was added (nothing request-facing changed), so none had to run locally.
- **Clubs without a public slug** are listed with `slug: null`; deleted clubs (tombstones) are not listed.

## Commands and results

- `npx jest` on the three touched test files: 3 suites, 17 tests passed.
- `yarn verify` (first run): FAIL at `lint` — `services/__tests__/club-list.test.ts 20:67 error Async arrow function has
  no 'await' expression @typescript-eslint/require-await`; the stub now returns `Promise.resolve(...)`.
- `yarn verify --from lint`: FAIL at `format:check` — `packages/app/src/modules/club_core/lib/club-list.ts is not
  formatted`; formatted with prettier.
- `yarn verify --from format:check`: all 21 steps passed.
- `yarn guard`: no blocking findings; one warning, `AGENTS.md [agent-rules] agent rule file changed` (intended: the
  approved-lookup sentence the issue asks for).
- `yarn verify` (final full run): all 27 steps passed.

## Open problems / next steps

- Moving existing cross-club callers to this service is out of scope (their own stories).
