# Run: issue #1648 — groups directory returns the level label of a section's groups

- **Trigger:** cezar task `vereino-issue` for #1648 (run `9a62518b-2fc7-45db-9671-83d5f7c9d440`), skill `om-auto-fix-issue`.
- **Issue:** #1648 — feature, priority-high, risk-low. Ask First (additive public read contract in `groups`) approved by the owner on 2026-12-16, recorded in the issue.
- **Branch:** `feat/issue-1648-groups-section-level-label`.
- **Spec:** none (direct: an additive field on an existing DI read contract, no migration, no UI).

## Steps

1. Duplicate guard: no other queued/running run for #1648. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. Took the issue's preferred path: `groups.directory` already filters by section (`listGroups(scope, { sectionIds })`) and returns `ageCategoryEntryId`; added `levelLabel` (string or null, as stored) to `GroupDirectoryEntry` and `GROUP_DIRECTORY_FIELDS` (`lib/group-directory.ts`). Every directory read (`findGroups`, `listGroups`, `publicGroups`) now carries it; no field changes meaning.
3. Unit tests (`lib/__tests__/group-directory.test.ts`): level label set, null and not read; field list.
4. Integration test `ISSUE-1648-section-groups-directory` with a probe process (`_fixtures/groups-directory-probe/probe.mjs`, fixture `sectionGroupsThroughDirectory`) that resolves `groups.directory` from a request container: club A's section returns its two groups with `levelLabel` and `ageCategoryEntryId`, not another section's group; club B's section id in club A's scope returns `[]`.
5. `BACKWARD_COMPATIBILITY.md` row for the additive field.

## Decisions

- No new service `groups.sectionGroups`: the existing `listGroups` with a section filter is the clean extension the issue prefers; one more field on the shared mapper keeps every caller's shape consistent.
- The integration test calls the DI service through a probe process (as `groups-usage-probe` does), since the contract is a DI seam, not an HTTP route.

## Files

- `packages/app/src/modules/groups/lib/group-directory.ts`, `lib/__tests__/group-directory.test.ts`, `services/group-directory.ts` (doc comments)
- `packages/app/.ai/qa/tests/groups/ISSUE-1648-section-groups-directory.spec.ts`, `_fixtures/groups.ts`, `_fixtures/groups-directory-probe/probe.mjs`
- `BACKWARD_COMPATIBILITY.md`

## Commands and results

- `npx jest src/modules/groups/lib/__tests__/group-directory.test.ts` — 6 passed.
- `yarn test:integration:vereino --filter ISSUE-1648` — 1 passed (2.5m).
- `yarn verify` — all 27 steps passed.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- None known.
