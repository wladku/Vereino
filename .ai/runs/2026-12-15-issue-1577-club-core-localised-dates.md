# Run: #1577 club_core section coordinators and contracts show localised dates

- **Trigger:** Cezar run `e0c6e234-9d20-4435-b911-2fa8a1b3f018` (workflow `vereino-issue`, issue labeled), skill `om-auto-fix-issue`.
- **Issue:** #1577, bug, priority-low, risk-low. **Branch:** `fix/issue-1577-club-core-raw-iso-dates`.
- **Spec:** none (display fix following #1532/#1536; the issue says no spec is needed).

## Steps

1. Duplicate guard: no other queued or running run for 1577. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Added `club_core/lib/display-format.ts`: `formatCalendarDate` ("wt., 15 gru 2026" / "Tue, Dec 15, 2026", the same format as `facilities/lib/display-format.ts`, which `club_core` may not import) and `formatOptionalCalendarDate` (fallback for a missing date). Unit tests in `lib/__tests__/display-format.test.ts`.
3. `SectionCoordinators.tsx`: "Since …", "From … (planned)" and the "– until" end use the formatter; the coordinator picker's subtitle (birth date) too — `fetchCoordinatorCandidates` now takes the locale, `CoordinatorPicker` binds it.
4. `ContractsTable.tsx`: the From and Until cells use the formatter; an open-ended contract still shows `club_core.contracts.periodOpen`. The column accessors stay `validFrom`/`validTo`, so the server-side sort (`sortField=validFrom`) is unchanged.
5. Integration tests: TEST-U07 now expects the coordinator's end date as a localised date (and no raw ISO); TEST-N13 asserts the contracts table's From date localised and "open" for the open-ended coach contract.

## Decisions

- **Formatter in `club_core/lib`, not `@vereino/ui`:** the issue allows either; one module uses it today, so it stays in its module (AGENTS.md: move to a shared package only with a second consumer). The facilities copy stays where it is.
- **`ContractForm.tsx` unchanged:** the issue points at its edit view (~l.489), but there `validFrom`/`validTo` are `type="date"` inputs, which the issue keeps ISO (the browser renders them in its own locale). No read-only text field shows a raw date there.
- Test locale comes from the page's `html[lang]`, as TEST-SR07 does, through the existing `calendarDateText` fixture.

## Commands and results

- `npx jest src/modules/club_core/lib/__tests__/display-format.test.ts`: 5 passed.
- `yarn test:integration:vereino --filter TEST-U07`: 1 passed (2.1m).
- `yarn test:integration:vereino --filter TEST-N13`: first run failed at my new "open" assertion: `Expected pattern: /^(?:open|bezterminowo)$/` against the whole row text (`toContainText` with an `{ exact: true }` pattern never matches a longer text, as AGENTS.md says). The localised From date assertion before it passed (`Sun, Nov 15, 2026`). Changed it to a cell found by its accessible name; rerun: 1 passed (2.0m).
- `yarn verify`: all 27 steps passed.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- None known.
