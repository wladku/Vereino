# Run: the import template has the second guardian's columns (#2095)

- **Goal and trigger:** cezar run `vereino-issue` for issue #2095 (label `cezar`, 2026-12-28). P42 of the round 4 gap analysis (PR #2091): the family import template lists only `guardian1.*`, although the mapping takes `guardian2` and the runbook (`docs/ops/clubs.md`, step 5) promises up to two guardians in columns; a second parent missing from the sheet later becomes a "Shared e-mail" row to fix by hand.
- **Spec / issue / branch:** no spec (UI enhancement of the existing import, `direct`); issue #2095; branch `feat/issue-2095-import-template-second-guardian`.

## Steps

1. Duplicate guard: no other queued or running run for #2095. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run).
2. Re-checked the P42 references on `main`: `people/lib/import-template.ts` (ten columns, `guardian1` only), `people/lib/import-mapping.ts` (`IMPORT_SLOTS` holds `guardian2`; `guardianHeaders` recognises "parent 2 first name" and "imie rodzica 2", and the unnumbered qualifier only for guardian 1), `people/i18n/en.json` `people.imports.upload.columns`.
3. `import-template.ts`: four `guardian2.*` columns between the first guardian and the group.
4. Catalogs (`en`, `pl`): headers "Parent 1 …"/"… rodzica 1" and "Parent 2 …"/"… rodzica 2", a fictional second-guardian example (Piotr Example / Piotr Przykładowy, `example.com`), and the columns hint now names up to two parents and says to leave the second parent's columns empty when there is none.
5. Unit test `lib/__tests__/import-template.test.ts`: the example now normalizes both guardians and plans three persons; a new case blanks the `guardian2.*` cells and checks no error, no second guardian and two persons, in both catalogs.
6. Integration test `ISSUE-1797-import-template.spec.ts`: fourteen template columns mapped without a manual step; after the commit the child has two guardianships; a second upload of the template row with the second guardian's columns empty has no error and no `guardian2`, then is cancelled.

## Decisions

- **First guardian headers numbered too:** "Parent first name" next to "Parent 2 first name" reads as if the second were special; "Parent 1"/"Parent 2" is clearer and the suggestion already maps "parent 1 …" to `guardian1` (both catalogs are checked by the unit test).
- **Example row fills the second guardian:** the issue asks that a filled template maps both guardians; the hint tells the administrator to leave the columns empty for a single parent, and the negative tests prove that this is safe.
- **No runbook change:** `docs/ops/clubs.md` step 5 already says "up to two guardians in columns".

## Files changed

- `packages/app/src/modules/people/lib/import-template.ts`, `lib/__tests__/import-template.test.ts`
- `packages/app/src/modules/people/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/people/ISSUE-1797-import-template.spec.ts`
- `.ai/runs/2026-12-29-issue-2095-import-template-second-guardian.md`

## Commands and results

- `npx jest src/modules/people/lib/__tests__/import-template.test.ts` — 8 passed.
- `yarn test:integration:vereino --filter ISSUE-1797` — 1 passed (6.0 min).
- `yarn verify` — first run: generate, typecheck, entity-tables, typecheck:packages, typecheck:qa passed, then `TIME lint 600s` (server load average ~70). `yarn verify --from lint` — `FAIL lint`: `ISSUE-1797-import-template.spec.ts 111:68 error Invalid type "string | null" of template literal expression @typescript-eslint/restrict-template-expressions`; fixed with `?? ''`, ran `yarn format`. `yarn verify --from lint` — `all 23 step(s) passed`.
- `yarn typecheck:qa` after the fix — passed; `yarn test:integration:vereino --filter ISSUE-1797` rerun — 1 passed (7.1 min).

## Open problems / next steps

- None. The owner may close the issue after the PR merges.
