# Run: #1352 — clash detail in rental previews names the slot in the reader's locale

- **Trigger:** cezar task `a673935a` (workflow `vereino-issue`, skill `om-auto-fix-issue`), issue labelled `cezar` by the owner.
- **Issue / spec:** #1352 (bug, priority-low, risk-low), follow-up to #1310 / PR #1320; no spec (display fix).
- **Branch:** `fix/issue-1352-clash-detail-dates`.

## Steps

1. Duplicate guard: the only other run for #1352 (`1d280323`, 2026-12-09) is `done`; it stopped before claiming because #1320 had not merged. #1320 is now on `main` (`e5e10f7b9`). Issue opened by the owner. Claimed it (assignee, `in-progress`, `🤖` claim comment naming this run).
2. Root cause: `conflictLabel` in `facilities/components/rentals-client.ts` formatted the clashing slot with `slotLabel` (ISO club date), while the rest of the line uses `formatRentalSlot` since #1320.
3. Fix: `conflictLabel(t, conflict, timeZone, locale)` formats with `formatRentalSlot`; `issuesByField` in `rental-issues.tsx` takes the locale and passes it on. Call sites pass `useLocale()`: the season series form preview (`RentalSeriesForm.tsx`), the slot dialog's rental body (`slot/RentalBody.tsx`) and the move dialog (`RentalActionDialogs.tsx`). `slotLabel` stays for CSV exports, e-mails and the confirmation prompt of the row actions.
4. TEST-SR07 asserts the clash detail of the date booked in the meantime: it contains `shortDayText(later, lang) + " 20:00–"` (computed from the page `lang`) and no longer the ISO date.

## Decisions

- No unit test: the change is in `components/` (client code covered by integration tests, S13.1); the formatter itself (`lib/display-format.ts`) is unchanged and already covered at 100 %.

## Commands and results

- `yarn generate` ok; `yarn typecheck` ok.
- `yarn test:integration:vereino --filter TEST-SR07`: 1 passed (1.8m).
- `yarn verify`: all 27 steps passed. `yarn guard`: no blocking findings.
