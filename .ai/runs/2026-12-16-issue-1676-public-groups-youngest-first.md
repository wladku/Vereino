# Run: issue #1676 — public groups youngest first

- **Trigger:** Cezar run `3a72f9d2-1239-4140-b8be-accab513ed62` (`om-auto-fix-issue`), label `cezar` on #1676 (opened by the owner).
- **Issue:** https://github.com/wladku/Vereino/issues/1676
- **Branch:** `fix/issue-1676-public-groups-youngest-first`
- **Route:** `direct` (a minor fix; no schema, no new contract). Areas: `module-data` (groups, enrolment), `backend-ui` (public page order only).

## Goal

List a section's public groups youngest first on the public section page and in the club page's year finder, instead of by name.

## Steps

1. Duplicate guard: no other run of #1676 queued or running. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Root cause: the issue names `groups.directory.publicGroups`, but the cards on `/p/<club>/sections/<slug>` come from `groups.publicCatalog` (`groups/services/public-catalog.ts`, `orderBy name`). `publicGroups` only feeds the schedule and price blocks, which the page looks up by group id, so their order is never visible. The year finder's `finder` block (`enrolment/services/public-finder.ts`) followed `groups.applicationTargets` per section, also by name.
3. A team with a "U" age category usually has no `age_from`: its age comes from the category's range (#384), as in the sign-up form's fit rule (`fitRuleOf`). Ordering by `age_from` alone would put every such team among the "no age" groups. So the order key is the youngest age the group takes: `uFrom − 1` for a team with a live "U" range (a child of U6 is 5 at the end of the reference year), else `age_from` (0 for a range open below), else none.
4. `@vereino/core` `age-fit.ts`: `youngestAge(category, ages)` and `sortYoungestFirst(items, keyOf)` (youngest age ascending, no age last, then name with `localeCompare`, then id). It lives in core because two modules use it (groups catalog, club_core finder).
5. `groups/services/public-catalog.ts`: reads the teams' live "U" ranges (`categoryRanges`, moved from `application-targets.ts` to `age-categories.ts` and exported) and sorts the cards.
6. `enrolment/lib/finder-order.ts`: `youngestFirstGroups` sorts the finder block from each group's fit rule (first placed in `club_core/lib/public-finder.ts`, but `yarn verify` lint refused it: `enrolment` may not value-import `club_core`, boundaries/dependencies); `enrolment/services/public-finder.ts` returns the block in that order, so `finderMatches` and `agelessGroups` follow it. The finder mixes sections youngest first.
7. Tests: unit tests in core and in `enrolment/lib/__tests__/finder-order.test.ts`; integration test `ISSUE-1676` (API order of both blocks, the rendered section page and the finder list for one birth year).

## Decisions

- The panel's group list (`listGroups`) keeps name order, as the issue's proposed default says.
- `groups.directory.publicGroups` keeps name order: nothing renders in its order (see step 2), and making it age aware would need the category ranges in a directory read for no visible gain.

## Files changed

- `packages/core/src/age-fit.ts`, `packages/core/src/__tests__/age-fit.test.mjs`
- `packages/app/src/modules/groups/services/public-catalog.ts`, `age-categories.ts`, `application-targets.ts`, `README.md`
- `packages/app/src/modules/enrolment/lib/finder-order.ts`, `lib/__tests__/finder-order.test.ts`
- `packages/app/src/modules/enrolment/services/public-finder.ts`
- `packages/app/.ai/qa/tests/club_core/ISSUE-1676-public-groups-youngest-first.spec.ts`

## Commands and results

- `yarn workspace @vereino/core test`: pass 232, fail 0, coverage 100 % (age-fit.ts 100/100/100).
- `jest src/modules/enrolment/lib/__tests__/finder-order.test.ts`: 1 passed.
- `yarn test:integration:vereino --filter ISSUE-1676`: 1 passed (2.2 min).
- `yarn test:integration:vereino --filter ISSUE-1448` (the finder block it reorders): 1 passed (2.5 min).
- `yarn verify` first run: failed at `lint`: `Dependencies with kind "value" to elements of type "vereino-module" … moduleId="club_core" are not allowed in … moduleId="enrolment"` (boundaries/dependencies). Fixed by moving the helper to `enrolment/lib`; resumed with `yarn verify --from lint`.
- `yarn verify --from lint`: failed at `format:check` (2 unformatted files); `yarn format`, then `yarn verify --from format:check`: all 21 steps passed.
- Lesson `contributor-gets-rules-through-context` gained the #1676 evidence (a value import between modules found only by lint).

## Open problems / next steps

- None in scope. The panel list (`listGroups`) stays in name order; change it only if the owner asks (open question in the issue).
