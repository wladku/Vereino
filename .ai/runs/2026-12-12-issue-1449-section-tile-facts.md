# Run: issue #1449 — section tiles on the public club page show age, days, lowest fee and group count

- **Trigger:** cezar `vereino-issue` run `bd80d3ae` (issue labelled `cezar`), 2026-12-12.
- **Issue:** #1449 (owner decision on the issue, 2026-12-11: approved as written; no dependency, migration or new public
  endpoint; build after #1447 and #1448).
- **Branch:** `feat/issue-1449-section-tile-facts`.

## Steps

1. Duplicate guard: the only other run of #1449 (`f6b3301d`, 2026-12-11) had finished without a claim because #1447 and
   #1448 were still open. Both have merged since (#1460, #1470), so the build order holds; claimed the issue (assignee,
   `in-progress`, claim comment).
2. Found that the `finder` block of P-01 (#1448, `enrolment.publicFinder`) already carries every public, active group
   of each public section with its age rule, its regular days (only while `description_schedule` is published) and
   its fees (only while `prices` is published). The tile facts are computed from it, so the payload needs no new
   field and the page makes no request per section.
3. `club_core/lib/public-finder.ts`: `sectionTileFacts(block, sectionSlug)` — the age span (birth years when every rule
   is a birth-year rule, ages when every rule is an age rule), weekdays Monday first, and `lowestFee` over the
   section's fees. Unit tests at 100 % line/branch/function coverage.
4. `PublicClubView.tsx`: a `SectionFacts` line under the tile's description ("Age 4–14 · Tue, Thu, Sat · from PLN 150
   / month · 2 groups"), each fact its own `data-testid` (`public-section-<slug>-age|days|fee|groups`, the line
   `-facts`), wrapping between facts at 375 px; the day list has a screen-reader label.
5. i18n en/pl: the group count reads "2 groups" / "2 grupy" (dropped "— see classes"; the whole tile is the link);
   new key `club_core.public.sections.days`.
6. `E06-S07-public-footer-breadcrumb` asserted the old count text: switched to `uiText`.
7. Integration test `ISSUE-1449-section-tile-facts`.

## Decisions

- No new server code: the `finder` block already holds exactly the published facts, gated by the same blocks as the
  section page, so nothing hidden there can leak onto P-01.
- A section mixing team birth-year rules and age rules shows no age (no one span would be true); a group without an age
  rule does not widen the span (it takes no year in the finder either).
- The fee follows the finder card: the lowest monthly fee, else the lowest of any period, "from" when the section has
  more than one fee.
- The group count keeps coming from `groups.publicCatalog` (it already showed on every tile with public groups).

## Commands and results

- `yarn jest … lib/__tests__/public-finder.test.ts --coverage` — 21 passed; `public-finder.ts` 100 % statements,
  branches, functions, lines.
- `yarn typecheck` — clean. `yarn format` — applied.
- `yarn test:integration:vereino --filter ISSUE-1449` — 1 passed (en and pl at 375 px, light and dark axe clean, no
  section request, desktop grid, server HTML, prices off).
- `yarn test:integration:vereino --filter E06-S07` — 2 passed (E06-S07, E06-S07b).
- `yarn verify` — all 27 steps passed.

## Open problems / next steps

- None known.
