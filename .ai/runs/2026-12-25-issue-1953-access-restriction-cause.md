# Run: issue #1953 — the club access state carries the cause of a restriction

- **Trigger:** cezar `vereino-issue` run `fc6f515b-20e2-431c-a304-9eb0b8bbd256` (label `cezar` on #1953), 2026-12-25.
- **Issue:** #1953 (owner-filed, approved in chat 2026-12-25, Ask First for the additive contract change).
- **Branch:** `feat/issue-1953-club-access-restriction-cause` (not pushed).

## Steps
1. Duplicate guard: no other queued or running run for #1953.
2. Read the issue: the cause must be stored; "if this cannot be stored without a migration, stop and ask".
3. Inspected `ClubAccessState` (`packages/app/src/modules/club_core/data/entities.ts`) and `ScopedEntityBase` (`packages/db/src/scoped-entity.ts`): typed columns only, no JSON/metadata column.

## Decision
Stopped before claiming. Storing the cause needs one additive nullable column (`restriction_cause text null` on
`club_core_access_states`); overloading `status`, `restriction_stage` (closed sets, guard and index keys) or `source`
(writer id for the audit) would be a hack. Migrations are Ask First and the issue asks to stop in this case.
Asked the owner on the issue: https://github.com/wladku/Vereino/issues/1953#issuecomment-8061658968

## Files changed
- This run log only.

## Commands and results
- `curl …/api/v1/runs` — only this run for #1953.
- `gh issue comment 1953 …` — posted.

## Next steps
After the owner approves the column: generate the migration with `yarn db:generate`, add the `cause` input to
`club_core.access_state.set`, return it from the stored state and `GET /api/club_core/access-state`, choose banner
and notice texts by cause (EN/PL), unit tests for both causes and the missing one.
