# Run log — #1410 let an optional module take part in a person's departure

- **Trigger:** cezar label automation (`cezar` label on #1410), run `d930e6ce-38f7-4929-861f-36ed7e11aef1`, skill `om-auto-fix-issue` (feature route, direct: the issue is a small extension of the implemented people life-cycle spec DD-L03).
- **Issue / branch:** #1410, `feat/issue-1410-optional-module-departure`.
- **Approval:** the Ask First item (a new extension point in `people`) is recorded as approved by the owner in the issue body (2026-12-10).

## Goal

Any enabled module may register `people.departure.<module>` without editing `DEPARTURE_CONTRIBUTOR_MODULES`; the listed contributors keep their order, the further ones run after them by module id in the preview, the departure transaction and the after-commit step, with the same contract.

## Steps and decisions

1. Duplicate guard: no other queued or running run for #1410. Claimed the issue (assignee, `in-progress`, `🤖` comment naming this run).
2. Pure rule `people/lib/departure-contributors.ts`: `extraDepartureContributorModules(registeredTokens, listed)` returns the modules outside the list that registered under the `people.departure.` prefix, ignoring suffixes that are no module id (`a.b`, empty, upper case), sorted by id. Default `sort()` (ASCII module ids) keeps the order locale-free.
3. `departureContributors` (`people/services/departure.ts`) appends those modules, read from `container.registrations` (Awilix lists the parent's registrations too; checked in a node one-liner), after the listed ones. It is the single source for every caller (preview, apply, undo, after-commit, erasure, retention sweep), so no caller changed beyond widening the snapshot/changes key type from `DepartureContributorModule` to `string` in `commands/departures.ts`. `departureContributorToken` accepts any module id (wider parameter, additive).
   - Decision: discovery by the existing token convention instead of a new registry, as the issue offers first; no module needs to change.
4. Integration coverage without a production fixture module: a QA probe process (`_fixtures/departure-contributor-probe/probe.mjs`, the `occupancy-provider-probe` pattern) registers a contributor `people.departure.qa_departure_probe` in every container and calls the real preview and confirm routes. `ISSUE-1410-optional-module-departure` checks the probe item follows the `groups` membership item in the preview, `apply` then `afterCommit` ran with the reported change, and `groups` still ended the membership on the last day.
5. `BACKWARD_COMPATIBILITY.md` §4: additive entry for the opened seam. Spec changelog file for the people life-cycle spec.

## Files changed

- `packages/app/src/modules/people/lib/departure-contributors.ts` (new) + `lib/__tests__/departure-contributors.test.ts`
- `packages/app/src/modules/people/services/departure.ts`
- `packages/app/src/modules/people/commands/departures.ts`
- `packages/app/.ai/qa/tests/_fixtures/departure-contributor-probe/probe.mjs` (new)
- `packages/app/.ai/qa/tests/people/ISSUE-1410-optional-module-departure.spec.ts` (new)
- `BACKWARD_COMPATIBILITY.md`, `.ai/specs/changelog/2026-11-14-vereino-people-life-cycle-and-data-entry/2026-12-10-issue-1410-optional-departure-contributors.md`

## Commands and results

- `yarn generate` — ok; `yarn typecheck` — ok.
- `npx jest src/modules/people/lib/__tests__/departure-contributors.test.ts --coverage` — 4 passed, file at 100/100/100/100.
- `yarn test:integration:vereino --filter ISSUE-1410` — `1 passed (1.5m)`; run again after the lint and format fixes — `1 passed (1.5m)`.
- `yarn verify` — first run failed at `lint`: `departure-contributors.ts 30:5 error Do not assign to the variable \`module\` (@next/next/no-assign-module-variable)`; renamed to `moduleId` (and dropped two new `no-unnecessary-condition` warnings). Resumed `--from lint`: failed at `format:check` (`probe.mjs`, `ISSUE-1410-…spec.ts` not formatted); ran `yarn format`. Resumed `--from format:check`: all 21 steps passed. `yarn typecheck` re-run after the edits: ok.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- None. The undo path of an extra contributor is covered by the shared `departureContributors` order but not exercised by the probe (the audit-log undo route is not called in-process).
