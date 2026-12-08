# Run: #1270 — the coach's outline list order and paging

- **Goal and trigger**: fix issue #1270 (label `cezar`, `om-auto-fix-issue`, cezar run `057221e0`): on the phone the outline list came back in arbitrary date order (series copies share one `updated_at`) and stopped at 50 rows with no way to see more.
- **Spec / issue / branch**: training outlines spec M-O5 (`.ai/specs/2026-11-23-vereino-training-outlines-and-medical-expiry.md`, unchanged: the issue records the order as a proposal needing no spec change); issue #1270; branch `fix/issue-1270-outline-list-order`.

## Steps

1. Duplicate guard (no earlier run for #1270), claim (assignee, `in-progress`, `🤖` comment).
2. Root cause confirmed in `training/api/outlines/route.ts` (sort `updated_at` only, no tie-breaker) and `club-client.ts` (`pageSize=50`, one page, no "more").
3. Fix:
   - `lib/outline-order.ts` (pure, 100 % unit-tested): the order — sessions from the club's today ascending, then past sessions most recent first, then outlines without a session by last change; id breaks ties.
   - `api/shared.ts` `orderBySessionDate`: for `sortField=sessionDate`, in `afterList`, reads the keys of every row the list's own filters match (same query engine, tenant/organization scope and `ids` merge as the factory), dates through `activities.occurrenceFacts` (DD-O07a), orders, slices the requested page and loads its rows; `total` unchanged; capped at 5000 keys (above it the last-change order stays).
   - `route.ts`: `buildFilters` extracted as `outlineListFilters`; `sessionDate` in `sortFieldMap` (mapped to `updated_at` for the factory's own query) and in the list schema; `tiebreakSortField: 'id'`.
   - `services/directory.ts`: `clubToday` (club time zone from `clubCoreSettings`).
   - `club-client.ts`: `sessionDate` for "Sessions" and "All", `updatedAt` for "My outlines"; `useOutlinePages` (infinite query). `OutlinesListPage.tsx`: count "x of y" and "Show more" while a page is left, with an error line. i18n en/pl: `training.list.more`, `training.list.count`, `training.list.errors.more`.
4. Integration test `ISSUE-1270-outline-list-order-and-more` (two weekly series, ten copies interleaved by date; pages of 4; 41 own outlines; phone 375 px "Sessions" order and "All" 50 → Show more → all).
5. Lesson `crud-list-order-by-another-modules-field`.

## Decisions

- No join to the `activities` table and no new `session_date` column: the first would break DD-O07a (other modules only through DI services), the second is a migration (Ask First, not approved). Ordering every matching key in `afterList` keeps pagination correct across pages, which sorting one page would not.
- Past sessions after the upcoming ones, most recent first (the issue's proposal; open question non-blocking).

## Commands and results

- `yarn generate` — ok. `yarn typecheck` — ok.
- `npx jest src/modules/training/lib/__tests__/outline-order.test.ts --coverage` — 5 passed, 100 % lines/branches/functions.
- `yarn test:integration:vereino --filter ISSUE-1270` — `1 passed (2.0m)`.
- `yarn verify` — green: `generate`…`lint` failed once on two `no-unsafe-argument` errors (untyped `afterList` hook) and one `restrict-template-expressions` in the test, then `format:check` on three files; fixed, resumed with `--from lint` and `--from format:check`, every step passed (typecheck re-run by hand after the fix: ok).
- `yarn guard` — no blocking findings.

## Open problems / next steps

- Above 5000 matching outlines `sortField=sessionDate` falls back to the last-change order (far above a club's season).
