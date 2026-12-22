# Run: #1874 — "My units" links each session to its session page (P13, M-24)

- **Trigger**: cezar run `e0229666-ff42-4684-99b5-520be7f0a5ef` (workflow `vereino-issue`), skill `om-auto-fix-issue`, 2026-12-22.
- **Issue**: #1874 (enhancement, priority-medium, risk-low; gap analysis round 2, P13).
- **Branch**: `feat/issue-1874-my-units-session-links`.
- **Spec**: none; UI-only slice with no route or contract change (`direct`).

## Goal

On `/club/coach/units` ("My units") every session listed under "n sessions" links to its existing session page
`/club/occurrences/{id}`, as mockup M-24 shows. Keyboard and screen-reader names come from the row text; one test
covers the link.

## Steps and decisions

1. Duplicate guard: no other queued or running run for #1874. Claimed the issue (assignee, `in-progress`, `🤖`
   comment naming this run). The issue body also carries the text of P14 (fixture import undo story); its "Done when"
   names only P13, so this run does P13 only.
2. `CoachUnitsSessions` (`activities/components/coach-units-client.tsx`) is shared with the admin report
   (`/backend/activities/reports/coach-units`). It takes an optional `sessionHref`; with it each row is a `next/link`
   (`min-h-11`, testid `coach-units-session-link`) whose accessible name is the row text (date, name, role). Without
   it the row renders as before, so the admin report is unchanged (the issue's scope is "My units").
3. `ClubUnitsPage` passes `sessionHref` = `/club/occurrences/{encodeURIComponent(id)}`. The report's session `id` is
   the occurrence id (`lib/coach-units.ts`, `countCoachUnits`).
4. Test: `E06-S14-coach-contracts-units-report.spec.ts` (the "My units" test) now opens the sessions list, checks each
   link's href, opens the away match's link with the keyboard and lands on its session page, then goes back.
   Grep of `packages/app/.ai/qa/tests` for `coach-units-sessions`: only E06-S14 uses it (the admin row, unchanged
   markup apart from the inner `<span>` wrapper).

## Commands and results

- `yarn test:integration:vereino --filter E06-S14` — `1 passed (2.1m)`.
- `yarn verify` — failed at `format:check`
  (`packages/app/src/modules/activities/components/club/ClubUnitsPage.tsx is not formatted`); the 6 steps before it
  passed. After `yarn format`: `yarn verify --from format:check` — `all 21 step(s) passed`.
- `yarn guard` — `No blocking findings.`

## Files changed

- `packages/app/src/modules/activities/components/coach-units-client.tsx`
- `packages/app/src/modules/activities/components/club/ClubUnitsPage.tsx`
- `packages/app/.ai/qa/tests/activities/E06-S14-coach-contracts-units-report.spec.ts`
- `.ai/runs/2026-12-22-issue-1874-my-units-session-links.md`

## Open problems / next steps

None.
