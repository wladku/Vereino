# Run: public finder as a stable read contract (#1891)

- **Goal and trigger:** cezar `vereino-issue` run (om-auto-fix-issue) for issue #1891 (epic E59 #1840): document `enrolment.publicFinder` as a stable read contract for one club scope; each group also returns `sectionDiscipline` and `placeIds` (the published places of its schedule).
- **Spec / issue / branch:** no feature spec in this repository (the E59 spec is private, D-070); issue #1891, branch `feat/issue-1891-public-finder-read-contract`. Approval: the issue records the owner's approval of this generic, additive change (2026-12-21).

## Steps

1. Duplicate guard: no other queued or running run for 1891. Claimed the issue (assignee, `in-progress`, claim comment).
2. `activities`: pure `groupSeriesPlaceIds` (lib) and `groupPlaceIds(ctx)` on the `activities.publicSchedule` provider (type `PublicScheduleProvider`), sharing the series query with `sectionBlock` (refactor, same filter and rows).
3. `club_core`: `clubCoreDirectory.publishedPlaceIds(scope, ids)` — live, active, `is_public_schedule`, with a public slug (the places `/p/{club}/places/{slug}` shows).
4. `enrolment`: `lib/finder-read.ts` (contract types, `publishedPlaceIdsOf`, `clubPageFinderBlock`), service `read(ctx)`; `clubBlock` = the same builder without the contract reads, stripped to the block's own fields. `youngestFirstGroups` made generic.
5. `BACKWARD_COMPATIBILITY.md` §4 entry, enrolment README and `di.ts` comment.

## Decisions

- **Published place** = the `club_core` rule of the public places page: live, active, `is_public_schedule`, `public_slug` set, and only while the club publishes `places_calendar` (and `description_schedule`, the finder's own block). `club_core` decides it; `enrolment` only filters.
- **Existing output unchanged:** the club page block is built by the same code and passed through `clubPageFinderBlock`, which copies only the block's fields; the club page does not run the discipline and place reads.
- Place ids from a new method on the existing `activities.publicSchedule` provider instead of adding `placeId` to its section block, so the section page's JSON stays unchanged too.

## Files changed

- `packages/app/src/modules/activities/lib/public-schedule.ts`, its test; `activities/services/public-schedule.ts`
- `packages/app/src/modules/club_core/services/directory.ts`
- `packages/app/src/modules/enrolment/lib/finder-read.ts` (new), `lib/__tests__/finder-read.test.ts` (new), `lib/finder-order.ts`, `services/public-finder.ts`, `services/directory.ts`, `di.ts`, `README.md`
- `BACKWARD_COMPATIBILITY.md`

## Commands and results

- `yarn workspace @vereino/app exec jest src/modules/enrolment/lib src/modules/activities/lib/__tests__/public-schedule.test.ts` — 11 suites, 83 tests passed.
- `yarn generate`, `yarn typecheck` — exit 0.
- `yarn verify` — all 28 steps passed (lint 179 s, test 14 s, build 87 s).
- `yarn test:integration:vereino --filter ISSUE-1448` (the class finder on the club page, the existing caller) — `1 passed (1.8m)`.
- `yarn guard` — "No blocking findings".

## Open problems / next steps

- No consumer yet: the E59 municipality view (private repository) reads `enrolment.publicFinder.read`. No integration test covers `read` itself, because no route exposes it; the consumer's PR adds one.
