# Run: people imports show dates in the UI language (#1984)

- **Trigger:** Cezar run `34dae88a-4852-4a1a-bbad-f1ccf88ce910` (`om-auto-fix-issue`), issue #1984 labelled `cezar`.
- **Branch:** `fix/issue-1984-people-import-dates-locale`
- **Route:** `debugging` + `backend-ui`; spec gate `direct` (minor bug fix).

## Steps

1. Duplicate guard: no other queued/running run for #1984. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Root cause: `instantLabel` in `people/components/imports/import-client.ts` called `new Date(value).toLocaleString()`
   without a locale, so the browser's locale won over the UI language.
3. Fix: moved `instantLabel` to `people/lib/import-display.ts`, taking a `locale` and formatting with
   `Intl.DateTimeFormat` (2-digit day/month, year, hour, minute; no seconds, as the issue asks: "25.12.2026, 10:15").
   `import-client.ts` re-exports it; `ImportRecord.tsx` (title, committed, cancelled, purged) and `ImportsPage.tsx`
   (created, committed) pass `useLocale()`.
4. Unit test `people/lib/__tests__/import-display.test.ts`: Polish, English, no seconds, empty value.

## Decisions

- Helper lives in `lib/` so the 100 % coverage rule applies and the unit test is meaningful; the client file keeps the
  old export name so no other import changes.
- No integration test asserts these dates (grep of `.ai/qa/tests`), so none was added or edited and none run.

## Commands and results

- `npx jest src/modules/people/lib/__tests__/import-display.test.ts`: 4 passed.
- `yarn verify`: see the PR body.

## Open problems / next steps

- None.
