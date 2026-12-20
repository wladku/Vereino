# Run: people import template and column hints (#1797)

- **Goal and trigger:** cezar run `vereino-issue` for issue #1797 (label `cezar`, 2026-12-20). The pilot administrator imported 109 children without groups because the upload screen never said a "Grupa" column exists; the issue asks for a line naming the useful columns, a template file and a hint when no column is mapped to the group.
- **Spec / issue / branch:** no spec (UI enhancement of the existing import, `direct`); issue #1797; branch `feat/issue-1797-people-import-template`.

## Steps

1. Duplicate guard: no other queued or running run for #1797. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run).
2. Read `people/lib/import-mapping.ts`: the suggestion already maps "Grupa"/"Group" and the qualified Polish and English headers, so no mapping change was needed — only a template whose headers it recognises.
3. Added `people/lib/import-template.ts` (pure): the template's columns (`IMPORT_TEMPLATE_FIELDS`: child name, birth date, PESEL, identifier, first guardian's name, e-mail, phone, group), `importTemplateRows` (header and example texts from the catalogs), `importTemplateCsv` (UTF-8 BOM, `;`, CRLF, quoting) and `mappingLacksGroup`.
4. `ImportUpload.tsx`: a line naming the useful columns (`people.imports.upload.columns`), a "Download the template (CSV)" button that builds the file in the browser in the reader's language, and an information alert on the mapping step while no column is mapped to the group (`people.imports.upload.groupHint`).
5. Catalog keys in `people/i18n/en.json` and `pl.json` (headers, example row, button, two texts).
6. Unit test `lib/__tests__/import-template.test.ts`: for both catalogs the template goes through the real CSV reader, `suggestMapping` maps all ten columns to their fields, `checkMapping` is ok, and `normalizeImportRow` + `planImport` classify the example as `new` with its group.
7. Integration test `ISSUE-1797-import-template.spec.ts`: the columns line, the group hint for a sheet without a group column (axe at 375 px), the downloaded template uploaded with an existing group written into it maps every column without a manual step, the preview shows "Group found", and the commit adds the child to the group's roster.

## Decisions

- **CSV only, built in the browser:** no new route (no isolation probes, no contract change); CSV with a BOM and `;` opens correctly in Polish Excel and is read back by the import's own reader. An XLSX template would need a writer dependency (Ask First) for no gain.
- **Example row without a PESEL:** any number that passes the checksum may belong to a real person; the example carries an identifier from the file instead, so it still classifies as `new` rather than waiting for review.
- **Headers from the catalogs:** UI strings stay in i18n; the unit test reads both catalogs, so a wording change that the suggestion no longer recognises fails `yarn test`.

## Files changed

- `packages/app/src/modules/people/lib/import-template.ts` (new) and `lib/__tests__/import-template.test.ts` (new)
- `packages/app/src/modules/people/components/imports/ImportUpload.tsx`
- `packages/app/src/modules/people/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/people/ISSUE-1797-import-template.spec.ts` (new)

## Commands and results

- `npx jest src/modules/people/lib/__tests__/import-template.test.ts` — 6 passed.
- `yarn generate`, `yarn typecheck` — exit 0.
- `yarn test:integration:vereino --filter ISSUE-1797` — `1 passed (3.5m)`.
- `yarn verify` — first run failed at `lint`: `ImportUpload.tsx 141:26 error Returning a void expression from an arrow function shorthand is forbidden` (`@typescript-eslint/no-confusing-void-expression`), plus a `no-unnecessary-condition` warning in the new unit test; fixed both (braces around the click handler, catalogs typed as `Partial<Record<…>>`), `yarn verify --from lint` passed every step through `build`.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- None known. An XLSX template can follow if clubs ask for it.
