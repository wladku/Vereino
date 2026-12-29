# Run: a "possible duplicate" warning when a person is added by hand (#2098)

- **Trigger:** cezar `vereino-issue` run `9a7f02ca-1837-4d59-b92e-566eda40c6ad`, issue labelled `cezar` (2026-12-28).
- **Issue:** #2098 (gap analysis round 4, P45, PR #2091; owner decision of 2026-12-28). Approved (Ask First) in the
  issue: one read route if the preview needs it; no migration, no merge of persons.
- **Branch:** `feat/issue-2098-possible-duplicate-warning`. Routes: `module-data` (a read route) + `backend-ui` (the
  warning on two forms), delivery `direct` (the issue records the approval; no spec).

## Steps

1. Duplicate guard: no other queued or running run for #2098. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Re-checked the P45 references on `main`: `people/lib/duplicate-candidates.ts` and the service
   `people.duplicateCandidates` (`people/services/duplicate-candidates.ts`) exist and only `enrolment` uses them; the
   create command refuses only a duplicate PESEL or external id. The section P45 file is on the open PR #2091, read
   from its head.
3. `people/lib/duplicate-candidates.ts`: `duplicatePreviewQuery` (form values → query, or null until a name with a
   whole birth date, an e-mail with `@` or a 9-digit phone can match) and `groupDuplicateCandidates` (one entry per
   person with its reasons, cut to `DUPLICATE_PREVIEW_LIMIT` = 10), with unit tests (100 %).
4. Read route `POST /api/people/persons/duplicates` (`people.manage`; POST so names and contacts stay out of URLs and
   logs): runs the matcher in the session's club, keeps only persons the caller may read (`findActingRole` with the
   person list's `PERSON_READ_KINDS` and options), returns id, names, birth date, `leftOn` and reasons — no contact
   data. Schema `personDuplicatePreviewSchema`; isolation probe in `inventory/people.json`.
5. `people/components/DuplicateWarning.tsx`: debounced (400 ms) read, a warning `Alert` listing the candidates as links
   to their records (new tab, so the typed form stays). Shown as a `custom` CrudForm field on the create form only, and
   through a new optional `notice` slot of `@vereino/ui` `InlineCreateDialog` in the add-guardian in-place create.
   A failed read shows nothing; saving is never blocked.
6. Catalog keys `people.duplicates.*` in en and pl; module README route row.
7. Integration test `people/ISSUE-2098-possible-duplicate-warning.spec.ts`.

## Decisions

- A live warning instead of a confirm step on save: the issue asks for a warning, not a block, and the live list
  needs no change to the save path of either form.
- Not on the "Details" (edit) form: the issue covers adding a person by hand.
- Only `people.manage` may call the route (the same feature that adds a person); within it, the record-scope filter
  keeps the "persons the user may already see" rule even for a future role.

## Commands and results

- `npx jest src/modules/people/lib/__tests__/duplicate-candidates.test.ts`: 20 passed, file at 100 %.
- `yarn generate`, `yarn typecheck`: clean. `yarn route-isolation:check`: 0 problems.

## Open problems / next steps

- None known.
