# Run: issue #1693 — outline library "New outline" button and age category select

- **Trigger:** cezar `vereino-issue` run `1c0c1e1b-0530-43e3-84bf-415b3e3ea6ff` (issue labelled `cezar`, 2026-12-17).
- **Issue:** #1693 (owner-authored; no Ask First item: no new table, route, permission or dependency).
- **Spec:** `.ai/specs/2026-11-23-vereino-training-outlines-and-medical-expiry.md` (M-O8 text updated; changelog file
  `2026-12-17-issue-1693-library-new-outline.md`).
- **Branch:** `feat/issue-1693-outline-library-new-button`.

## Steps

1. Duplicate guard: no other queued/running run for #1693. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read `LibraryPage.tsx`, `OutlinesListPage.tsx`, the editor's `useAgeCategories` (reads
   `GET /api/groups/options/age-categories`, `groups.view`, which `vereino_coach` and `vereino_coordinator` hold).
3. Moved `useAgeCategories` to `club-client.ts`; added `AgeCategoryFilter.tsx` (select with "Any age category",
   free text when the club has no categories, a stale value stays listed); used it in the library and the outline list.
4. Library: "My outlines" + "New outline" next to the title (`newOutlineHref({ occurrenceId })`), the small
   "Back to my outlines" link replaced (the back-to-session link stays when opened from a session), "New outline" in the
   unfiltered empty state. Removed the now-unused key `training.library.backToOutlines`; added
   `training.library.myOutlines` and `training.library.anyAgeCategory` (en, pl).
5. Integration test `ISSUE-1693-outline-library-new-button` (375 px coach): free-text fallback without categories,
   then seeded PZPN categories, the select filters library and list, "New outline" from the library and from a session
   (the saved outline belongs to that session).

## Decisions

- Reused the editor's existing read instead of a new route (issue: no new routes). `apiCall` returns `ok: false`
  without a toast, so a refused read falls back to free text.
- The select is disabled while the categories load so the control does not swap from input to select mid-typing.

## Tests

- `yarn typecheck`, `yarn typecheck:qa`: green.
- `yarn test:integration:vereino --filter ISSUE-1693`: first run failed —
  `toHaveCount ... option ... 'Orlik (U10–U11)'` timed out: the test club has no age category dictionary
  (`createClub` does not seed it), so the filter rightly showed free text. Fixed the test with `seedAgeCategories(club)`
  and an explicit fallback check; second run `1 passed (2.1m)`.
- `yarn verify`: see the PR.

## Open problems / next steps

- None known.
