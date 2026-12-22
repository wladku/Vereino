# Run: PR #1854 — fix the failing `integration (shard 4/10)` check

- **Goal and trigger:** cezar `vereino-pr` run (om-auto-fix-pr) for PR #1854 (issue #1843, "Start of the club" dashboard widget): the required check `integration (shard 4/10)` failed.
- **Branch:** `feat/issue-1843-start-of-club-widget`, worked on a detached HEAD at its origin tip and pushed with `git push origin HEAD:feat/issue-1843-start-of-club-widget`.

## Steps

1. Duplicate guard: no other queued or running run for #1854 or #1843.
2. Claimed the PR (assignee, `in-progress`, claim comment).
3. Read the shard 4 annotations: `TEST-N04 API` failed at `expect(adminWidgets).toEqual(ADMIN_WIDGETS)`; the administrator's layout now also holds `club_core.dashboard.startChecklist`, the widget this PR adds (features `dashboards.view` + `club_core.manage`, `defaultEnabled: true`).
4. Added the widget id to `ADMIN_WIDGETS` in `packages/app/.ai/qa/tests/club_core/TEST-N04-dashboard-menu-counts.spec.ts`. The UI test of the same file checks every admin tile's title and description through `tileText`; the catalogs already hold `club_core.dashboard.widgets.startChecklist.title|description` in both locales. Coordinators and the attendant lack `club_core.manage`, so their lists stay as they were.
5. Grepped `packages/app/.ai/qa/tests` for other full widget-list assertions: none (E06-S06 asserts only its own tile).
6. Merged `origin/main` (only `yarn.lock` changed; no conflicts) and ran `yarn install --immutable`.
7. Ran `yarn test:integration:vereino --filter TEST-N04` locally (result below).

## Decisions

- The failing assertion is a test that lists every admin widget by design; the new widget is meant to be there (REQ-CS01), so the test list is updated, not the widget.

## Files changed

- `packages/app/.ai/qa/tests/club_core/TEST-N04-dashboard-menu-counts.spec.ts`
- `.ai/runs/2026-12-21-pr-1854-test-n04-widget-list.md`

## Commands and results

- `yarn test:integration:vereino --filter TEST-N04`: 2 passed (2.5m) — `TEST-N04 API` and `TEST-N04 UI`.

## Open problems / next steps

- CI on the pushed head decides the remaining shards; QA (`needs-qa`) stays with a human reviewer.
