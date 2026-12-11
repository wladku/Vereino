# Run: issue #1409 — let an optional module add its data to a person's data export

- **Trigger:** cezar `vereino-issue` run (`om-auto-fix-issue`), label `cezar` on #1409.
- **Issue / branch:** #1409, `feat/issue-1409-optional-module-export-data`.
- **Spec:** `.ai/specs/implemented/2026-11-21-vereino-person-data-export.md` (DD-X01 widened; changelog file
  `2026-12-10-issue-1409-extra-contributors.md`). Ask First (new `people` extension point) approved by the owner in
  the issue body, 2026-12-10.

## Steps

1. Duplicate guard: no other queued/running run for 1409. Claimed the issue (assignee, `in-progress`, claim comment).
2. Pure logic in `people/lib/data-export.ts`: `DATA_EXPORT_TOKEN_PREFIX`, `extraContributorModules` (registered
   `people.dataExport.<module>` tokens outside the list, plain module ids only, unique, sorted) and `partOfModule`
   (an extra module's sections and actor counts carry its module id). Unit tests, 100 % on the file.
3. `people/services/data-export.ts`: `dataExportContributors` returns the listed modules in their order, then the extra
   ones from `container.registrations`; `buildPersonDataExport` wraps an extra part with `partOfModule`; `omitted`
   unchanged (listed modules only).
4. Integration test `ISSUE-1409-extra-data-export-contributor` with a probe process
   (`_fixtures/data-export-contributor-probe/probe.mjs`, the pattern of the occupancy provider probe) that registers
   `people.dataExport.qa_fixture` and calls the real export route: section last under `qa_fixture`, subject and scope
   passed, `tokenHash` stripped, review item and actor count present, rest of the document equal to the running app's
   export, a throwing contributor gives 500 and no file.
5. `BACKWARD_COMPATIBILITY.md` §4: additive widened seam recorded.

## Decisions

- A probe instead of a new fixture module: a QA-only module would be a new module (Ask First) and would ship in the
  production build; the probe registers the token only in its own process.
- An extra module's section is forced to its own module id so it cannot write in another module's name.
- `omitted` keeps naming only the listed modules: `people` cannot know of an optional module that registered nothing.

## Commands and results

- `npx jest src/modules/people/lib/__tests__/data-export.test.ts --coverage` — 14 passed, `data-export.ts` 100/100/100/100.
- `yarn typecheck` — clean (after `yarn generate`).
- `yarn test:integration:vereino --filter ISSUE-1409` — 1 passed (1.5m).
- `yarn verify` — first run failed at `lint` (`@next/next/no-assign-module-variable` on a local named `module` in `extraContributorModules`); renamed it to `moduleId`, `yarn verify --from lint` — all steps passed (generate, typecheck, typecheck:packages, typecheck:qa passed in the first run).
- `yarn guard` — no blocking findings.

## Open problems / next steps

- None known.
