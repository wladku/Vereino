# Run: PR #1066 merge-train failure (integration shard 9/9)

- **Trigger**: cezar `vereino-pr` run (`om-auto-fix-pr 1066`), label `merge-train-failed`.
- **Issue / PR / branch**: #1034 / #1066 / `test/issue-1034-browser-coverage-signup-pages` (detached HEAD, pushed with
  `git push origin HEAD:<branch>`).
- **Goal**: make the failed required check green by fixing its cause.

## Steps

1. Duplicate guard: no earlier queued or running run for PR 1066. Fork check: `isCrossRepository` false.
2. Merged `origin/main` (f8aa814f): already up to date.
3. Read the failed job (run 46855633586, job 143373328349): only `TEST-J04 status link, new link and withdrawal` failed,
   on both attempts, at `expect(backofficeViolations).toEqual({})`:
   `"B-J1 list (light)"` and `"B-J1 list (dark)"`: `scrollable-region-focusable`, serious, 1 node.
4. Downloaded the `playwright-report-shard-9` artifact and read the axe attachment: the node is the platform
   `DataTable` scroll wrapper `<div class="isolate overflow-auto">` on `/backend/enrolment/applications?tab=closed`.
5. Root cause: `ApplicationsTable` opens a row only through `onRowClick`; the platform renders that as a `<tr onClick>`
   with no `tabindex`, so no cell holds anything focusable. With the Closed tab's extra state column and the CI
   runner's fonts the table is wider than the wrapper at 1280 px, so axe flags the wrapper. Locally it did not
   overflow, so the PR's own run passed. Besides the axe finding it is a real keyboard gap (WCAG 2.1.1): a keyboard
   user could not open an application from the list.
6. Fix (app): the participant cell is a `next/link` `Link` to `backendApplicationHref(id)` (the `CasesTable`
   pattern), keeping `data-testid="enrolment-row"`, `data-id` and `data-state`. The row click stays.
7. Test: TEST-J04 also scans the list at 768 px, where the table overflows whatever the fonts, and opens the
   application by keyboard (focus the participant link, Enter).
8. Lesson `clickable-datatable-rows-need-a-link-cell`.

## Decisions

- Fixed the page, not the test or the axe baseline: the violation is on Vereino's use of the table (no focusable
  content), and a baseline entry would hide the keyboard gap.
- No Ask First item: no contract, dependency, migration or module change.

## Commands and results

- `yarn test:integration:vereino --filter TEST-J04` — `1 passed (1.7m)`. Its axe report lists the table wrapper
  `<div class="isolate overflow-auto">` among the `scrollable-region-focusable` passes at 768 px (at 1280 px the table
  does not overflow locally, so the rule had nothing to check there — the reason the PR's first run passed).
- `yarn typecheck`, `yarn typecheck:qa` — exit 0; `yarn format:check` — 0 unformatted; `yarn lessons:check` — valid.
- `yarn verify` — `all 25 step(s) passed`. `yarn guard` — no blocking findings.

## Open problems / next steps

- Other `onRowClick` tables without a link cell (facilities, payments, club_core, pilot_register) may have the same
  keyboard gap; follow-up issue proposed in the PR comment.
