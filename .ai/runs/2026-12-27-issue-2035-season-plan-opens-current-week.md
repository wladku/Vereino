# Run: #2035 — the season plan opens at the current week

- **Trigger:** cezar `vereino-issue` run (label `cezar` on #2035, owner-filed bug from the manual QA of #2034).
- **Skill:** `om-auto-fix-issue` with the repo-local override.
- **Issue / branch:** #2035, `fix/issue-2035-season-plan-opens-current-week`.
- **Spec:** `.ai/specs/2026-12-26-vereino-season-plan-and-inspection-pack-for-outlines.md` (*Season plan week*).

## Goal

On `/club/training/plan`, a team with a season that started months ago opened at the first week of September; the coach
had to scroll past the whole autumn to reach this week. The page must open at the current week (club time zone, never
the browser's), mark it with text, and keep its position on saves and refetches.

## Steps

1. Duplicate guard (`/api/v1/runs`): no other run for #2035. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. `services/plan.ts`: the plan read returns the additive `currentWeekStart` = `weekStartOf(clubToday)` (null without a
   group); OpenAPI schema in `api/plan/route.ts`, client type in `plan-client.ts`, fixture type in `_fixtures/plan.ts`.
3. `lib/plan.ts`: pure `openingWeek(weeks, currentWeekStart)` — the current week when the window holds it below the first
   card, else null (top). Unit tests in `lib/__tests__/plan.test.ts`, including the week across Sunday midnight in
   Europe/Warsaw, UTC and America/New_York.
4. `PlanPage.tsx`: an effect scrolls the current card into view once per team (`useRef` of the opened group id), with
   `behavior: 'instant'` and no focus change; the card has `scroll-mt-28` (sticky top bar, as the coach payments page),
   `data-current` and a `StatusTag` "This week" / "Ten tydzień" (`training.plan.currentWeek`).
5. Spec: scenario *Plan opens at the current week (#2035)*; changelog file
   `changelog/2026-12-26-vereino-season-plan-and-inspection-pack-for-outlines/2026-12-27-issue-2035-opens-current-week.md`.
6. Integration test `ISSUE-2035-season-plan-opens-current-week` (375 px): current card uncovered in the viewport after
   opening, after saving the week (scroll unchanged) and after switching to another team; a not-yet-started season opens
   at the top.

## Decisions

- The current week comes from the server (`currentWeekStart`), as the issue asks; additive field, no BC entry needed
  (`BACKWARD_COMPATIBILITY.md` §"Prefer additive"). No migration, no change of the default window.
- Scroll only once per team id: saves, removals and refetches keep the same group id, so they never move the page; a team
  switch changes it.

## Results

- `yarn jest src/modules/training/lib/__tests__/plan.test.ts`: 20 passed.
- `yarn test:integration:vereino --filter ISSUE-2035`: 1 passed (2.3m).
- `yarn test:integration:vereino --filter TEST-SP04` (same page, axe both locales and schemes): 1 passed (2.3m).
- `yarn verify`: first run failed at `format:check` (the new spec file and `services/plan.ts` not formatted); after
  `yarn format`, `yarn verify --from format:check`: all 21 steps passed (the steps before it had passed).
- `yarn guard`: no blocking findings.

## Open problems / next steps

None known.
