# Run: issue #1511 — notice when a class group loses its age category on a section move

- **Trigger:** cezar `vereino-issue` run (label `cezar` on #1511), om-auto-fix-issue.
- **Issue:** #1511 (follow-up of the manual QA of PR #1505); bug, priority-low, risk-low.
- **Branch:** `fix/issue-1511-group-form-age-category-notice`.
- **Spec:** none needed (bug fix, direct route); the behaviour belongs to REQ-AD04 of the any-discipline spec (#1501).

## Goal

A group form section change that clears the age category always shows a notice, also when the new section's
discipline gives no category to the group's kind (football: teams only) and the category field disappears.

## Steps

1. Duplicate guard: no other run for #1511. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. The code in question (`groups/components/SectionAgeCategoryField.tsx`, `AgeCategoryRule`) existed only on PR #1505,
   then in the merge train's batch. Waited, then wrote the fix on top of #1505's head to be cherry-picked onto `main`
   once #1505 merged.
3. `AgeCategoryRule`: the clearing state records its reason (`discipline` | `kind`). The `!allowed` branch now also
   sets the `kind` reason when the section changed; the kind notice shows only while the field stays hidden (a later
   kind or section change that shows the field again ends it); a category picked after clearing ends either notice.
4. New catalog key `groups.groups.fields.ageCategory.clearedForKind` (en, pl).
5. New integration test `ISSUE-1511` (class group swimming → football: kind notice role=status, field hidden, category
   null after save, pl at 375 px; team football → swimming: discipline notice unchanged, en desktop, notice ends after
   picking a category).

## Decisions

- Notice only on a section move (as the issue asks); a kind change on the same form is the user's own visible action
  and keeps clearing silently as before.
- Separate key instead of rewording `cleared`: the existing text tells the user to choose a category of the section,
  which is impossible when the field is hidden.

## Files changed

- `packages/app/src/modules/groups/components/SectionAgeCategoryField.tsx`
- `packages/app/src/modules/groups/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/groups/ISSUE-1511-age-category-cleared-notice.spec.ts`

## Commands and results

- On top of #1505's head: `yarn test:integration:vereino --filter ISSUE-1511` → 1 passed (12.7 s).
- Regression oracle: the same test with the old `SectionAgeCategoryField.tsx` → failed (and its retry), as expected.
- `yarn verify` → first run failed at `lint` on the local Playwright HTML report in `packages/app/.ai/qa/test-results`
  (known: lesson `local-playwright-report-breaks-lint`); removed it, `yarn verify --from lint` → all steps passed.
- `yarn guard` → no blocking findings (one warning on `AGENTS.md`, a change of #1505 itself).
- After #1505 merged (2026-12-12 15:44Z): the change moved onto `origin/main` with `git apply`; integration test and
  full `yarn verify` rerun there: ISSUE-1511 1 passed (11.5 s); `yarn verify` all 27 steps passed; `yarn guard` no findings.

## Open problems / next steps

- None known.
