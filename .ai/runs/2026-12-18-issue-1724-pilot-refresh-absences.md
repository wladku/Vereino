# Run: issue #1724 — a second pilot refresh on the same day declares absences again

- **Trigger:** cezar `vereino-issue` run (issue labelled `cezar`), skill `om-auto-fix-issue`.
- **Issue / branch:** #1724 / `fix/issue-1724-pilot-refresh-absences`.
- **Spec:** `.ai/specs/implemented/2026-12-14-vereino-pilot-club-refresh.md` (PF-REQ-06); changelog entry `2026-12-18-issue-1724-next-session-planned.md`.

## Steps

1. Duplicate guard: no other queued or running run for 1724. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Root cause, confirmed in `club_core/lib/pilot-seed/refresh.ts`: `absences()` picked each group's next session from the facts read before any write, while the same plan added a one-off training of group 1 tomorrow (when groups 1 and 2 have no session today or tomorrow). The first refresh declared two absences on a later series session; the second saw the new one-off as group 1's next session (0 "no") and declared two more under new keys (`absence:<occurrenceId>:…`) → `refreshed` instead of `unchanged`. Anchor-dependent, so TEST-PL08 passed on its own PR and failed on 2026-12-18.
3. Fix: `nextRefreshSession` picks the next session among the existing sessions and the sessions the plan adds (the one-off and upcoming home matches; never past or away ones). An added session wins only when it starts strictly earlier. An absence on a planned session carries `sessionKey` (and `occurrenceId: null`); its key is `refresh:<anchor>:absence:<key part>:<person>`. The activities step `refresh_upcoming` writes those absences after the one-offs, resolving the id through `ledger.requireId('<sessionKey>:session')` (the pattern `liftsDeclarations` already uses). `refreshSummary.nextSessions` reports the planned session too. The "no" write moved into `declareNo` next to `declareYes` (`activities/services/pilot-declarations.ts`).
4. Unit tests: updated two expectations (a group with no next session now needs class groups and a session today; the single-group key list gains the two absences on the one-off), added a two-run idempotency test, a `nextRefreshSession` test and a summary check.

## Decisions

- Planned matches count as well as the one-off: a second run would see a new home match as the next session just the same; including them keeps the rule "the first planned session after the anchor" (PF-REQ-06) true for both runs.
- No contract change: the refresh plan types are internal under the `foundation` helper rule (`BACKWARD_COMPATIBILITY.md`), and the ledger keys stay under `refresh:<YYYY-MM-DD>:…`.

## Commands and results

- `npx jest src/modules/club_core/lib/__tests__/ --coverage --collectCoverageFrom=src/modules/club_core/lib/pilot-seed/refresh.ts` → `Tests: 515 passed`, refresh.ts 100 % statements/branches/functions/lines.
- `yarn generate` → exit 0; `yarn typecheck` → exit 0.
- `yarn test:integration:vereino --filter TEST-PL08` (today 2026-12-18, the anchor that failed in CI run 50169966449) → `1 passed (2.2m)`.
- `yarn test:integration:vereino --filter TEST-PF01` → `1 passed (2.1m)`; `--filter TEST-PF02` → `1 passed (2.0m)`.
- `yarn verify` → first run failed at `lint`: `pilot-seed-refresh.test.ts 273:30 error Forbidden non-null assertion`; fixed with a typed cast, `yarn verify --from lint` → `all 23 step(s) passed`; `yarn typecheck` again → exit 0.
- `yarn guard` → `No blocking findings.`

## Files changed

- `packages/app/src/modules/club_core/lib/pilot-seed/refresh.ts`
- `packages/app/src/modules/club_core/lib/__tests__/pilot-seed-refresh.test.ts`
- `packages/app/src/modules/foundation/lib/pilot-seed.ts`
- `packages/app/src/modules/activities/services/pilot-refresh.ts`
- `packages/app/src/modules/activities/services/pilot-declarations.ts`
- `.ai/lessons/refresh-plan-counts-its-own-new-rows.md`, the spec changelog entry, this log.

## Open problems / next steps

- None known.
