# Run: the bulk invitation says what to fix (#2047)

- **Goal and trigger:** cezar run (workflow `vereino-issue`, task `8ac6c746`), started by the `cezar` label on #2047 (gap analysis round 3, P25; owner approved 2026-12-27, start 2026-12-28 09:00 Europe/Warsaw).
- **Issue / spec / branch:** #2047; spec `.ai/specs/2026-12-19-vereino-family-invitations-after-import.md` (changelog file only); branch `feat/issue-2047-bulk-invitation-fix-guidance`.
- **Route:** `backend-ui` + `testing`; Axis 3 `direct` (UI and catalogue change, no contract, no Ask First item).

## Steps

1. Duplicate guard (`/api/v1/runs`): only this run for 2047. Claimed the issue (assignee, `in-progress`, `🤖` comment naming the run).
2. Read `BulkInvitationsPage.tsx`, the catalogues, the person record tabs (`?tab=details|account`, `personRecordHref`) and the tests that touch the page (TEST-FI04, ISSUE-1985, ISSUE-1899, TEST-FI06).
3. Added `people/lib/bulk-invitation-hints.ts` (pure mapping: tab → hint key; row reason → fix label + person-page tab; failure code → reason, hint, fix; unknown code → `other`) with unit tests at 100 %.
4. Page: one hint paragraph per tab (`people-bulk-tab-hint`, `data-tab`); a "What to fix" column in "No e-mail", "No birth date" (birth date or below age), "Shared e-mail" and "Already invited" with a link to the person page tab (`people-bulk-fix`); every failure line (`people-bulk-failure`) shows the reason, one hint (`people-bulk-failure-hint`) and the fix link. 20 new keys each in `en.json` and `pl.json`.
5. Integration test `ISSUE-2047-bulk-invitation-fix-hints` (pl and en, 1280 and 375 px): tab hints, Zenon's "Shared e-mail" link to Details, Dorota's birth-date link, and an `email_taken` failure (the POST answer replaced with `page.route`, since the server recomputes the plan under its lock and only a race produces it for real) with its hint and link, which opens Anna's page on Details.

## Decisions

- The guardian's name stays a link to the person page as before (TEST-FI04 asserts its exact href); the new fix link carries the tab.
- Fix targets: Details for e-mail, birth date, age and shared address; Account for "Already invited", a failed e-mail and an existing account (where "Send the invitation again" lives).
- No name in the fix link's label: a first version added an `sr-only` guardian name. It widened the page at 375 px (304 px, the known `sr-only`-in-scrolling-table trap) and made `getByRole('link', { name })` / `getByText(name)` in TEST-FI04 and ISSUE-1985 match two elements. The row names the guardian, so the label is the fix alone.
- The `sr-only` overflow is the third occurrence (#109, #1396, #2047): promoted to an `AGENTS.md` Never rule, evidence added to lesson `sr-only-text-in-scrolling-table-widens-the-page`.

## Files changed

- `packages/app/src/modules/people/lib/bulk-invitation-hints.ts`, `lib/__tests__/bulk-invitation-hints.test.ts`
- `packages/app/src/modules/people/components/BulkInvitationsPage.tsx`
- `packages/app/src/modules/people/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/people/ISSUE-2047-bulk-invitation-fix-hints.spec.ts`
- `AGENTS.md`, `.ai/lessons/sr-only-text-in-scrolling-table-widens-the-page.md`
- `.ai/specs/changelog/2026-12-19-vereino-family-invitations-after-import/2026-12-28-issue-2047-fix-hints.md`

## Commands and results

- `npx jest …/bulk-invitation-hints.test.ts`: 9 passed.
- `yarn typecheck`, `typecheck:qa`, `ds:check`, `i18n:check-hardcoded --strict`, `glossary:check`, `qa-texts:check`, `lint`, `format:check`, `lessons:check`, `spec-changelogs:check`: green.
- `yarn test:integration:vereino --filter ISSUE-2047` (first version): failed, `page wider than 320 px by 304 px` (sr-only). After `relative`: 1 passed.
- `--filter TEST-FI04` and `--filter ISSUE-1985` (sr-only version): failed, `strict mode violation: getByRole('link', { name: 'Dorota Dudek' }) resolved to 2 elements` and `getByText('Orliki Parent') resolved to 2 elements`. Fixed by dropping the name from the label.
- Final runs: ISSUE-2047 1 passed, TEST-FI04 2 passed (incl. setup), ISSUE-1985 1 passed, ISSUE-1899 1 passed. `yarn verify`: all 28 steps passed.

## Open problems / next steps

- None known. The `QueryIndexScopeError` lines in the integration logs come from the club clean-up (`auth:role` delete) and predate this change.
