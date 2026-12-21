# Run: issue #1826 — fixture import phase 0, reader moved to `@vereino/core`

- **Trigger:** Cezar `vereino-issue` run (label `cezar` on #1826), skill `om-auto-fix-issue` with the repo-local override.
- **Spec:** `.ai/specs/2026-12-19-vereino-fixture-import.md`, Phase 0. Epic #1779 (E58), story #1780.
- **Approval:** Q-FI01 (move of `jszip` and `fast-xml-parser` to `@vereino/core`) approved by the owner on #1779, 2026-12-20.
- **Branch:** `refactor/issue-1826-fixture-import-reader-core`.

## Goal

Move the family import's CSV/XLSX reader out of `people` into `@vereino/core`, so the fixture import (phase 1) can reuse it. No visible change.

## Steps

1. Duplicate guard: no other queued or running run for #1826. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. `git mv` of `people/lib/import-{sheet,csv,xlsx,file}.ts` to `packages/core/src/import-sheet/{sheet,csv,xlsx,file}.ts`; internal imports use `#src/import-sheet/*`; `file.ts` stays the public entry and is exported from `packages/core/src/index.ts` (`buildSheet`, `normalizeCell` and `RawRow` stay internal).
3. Core's stricter settings needed two small rewrites, with the same behaviour: the `ImportFailure` parameter property became a field (`erasableSyntaxOnly`), and the CSV loop reads `source.charAt(i)` instead of `source[i]` (`restrict-plus-operands` with `noUncheckedIndexedAccess`).
4. The Jest test `people/lib/__tests__/import-file.test.ts` became `packages/core/src/import-sheet/__tests__/import-sheet.test.mjs` (`node:test` + `node:assert/strict`). The cases are the same; `it.each` became a loop.
5. Dependencies: `yarn workspace @vereino/core add jszip@^3.10.1 fast-xml-parser@^5.3.4`. `fast-xml-parser` was removed from `@vereino/app` because nothing else there uses it. `jszip` stays in `@vereino/app`: `club_core/services/club-offboarding.ts` and the QA fixtures use it.
6. `people` switched to `@vereino/core`: `api/imports/route.ts`, `commands/imports.ts`, `components/imports/ImportUpload.tsx`, `lib/import-rules.ts`, `lib/__tests__/import-template.test.ts`.
7. Paths updated in `people/README.md`, `docs/compliance/asvs-checklist.md`, `docs/compliance/asvs-requirements.md` and the lesson `empty-datatable-axe-at-375`. The spec status changed to `In progress` (first phase PR), and the changelog entry is `2026-12-20-issue-1826-phase-0.md`.

8. Bundle check after the first green gate: the build put `jszip` and `fast-xml-parser` into a shared 1 MB client chunk referenced by `/login`, `/start`, `/` and `/backend`, because the `@vereino/core` barrel had no `sideEffects` flag. Core has no top-level side effects (grep for top-level calls and side-effect imports found none), so `"sideEffects": false` was added to `packages/core/package.json`. After a rebuild, both libraries sit in the chunk of `people/components/imports/ImportsPage.tsx` / `ImportUpload.tsx` only, as before the move. This is recorded as the lesson `vereino-core-barrel-needs-side-effects-false`. The gate and TEST-051 were run again after this change.

## Commands and results

- `yarn workspace @vereino/core test`: 309 pass, 0 fail; `import-sheet/{csv,file,sheet,xlsx}.ts` at 100 % lines, branches and functions.
- `yarn workspace @vereino/core typecheck`: exit 0. `yarn workspace @vereino/core lint`: 0 errors. One warning predates this change (`club-url.ts` unused disable).
- `yarn verify` (before `sideEffects`): all 28 steps passed. `yarn test:integration:vereino --filter TEST-051`: 2 passed.
- After `sideEffects: false`: `yarn verify` passed 17 steps up to `lessons:check`, which failed on the new lesson: `areas contain a value outside the standalone router taxonomy` (`performance`). Fixed (`areas: ["architecture"]`); `yarn verify --from lessons:check`: all 11 steps passed. `yarn test:integration:vereino --filter TEST-051`: 2 passed (2.2 min).
- `yarn guard`: blocked, as expected, by 2 `new-dependency` findings (`fast-xml-parser` and `jszip` added to `packages/core/package.json`). This is the Q-FI01 move the owner approved on #1779. The PR explains it, and only the owner adds `guard-approved`.

## Open problems / next steps

- The owner's `guard-approved` on the PR (the dependency move of Q-FI01).
- Phase 1 (template import) is filed after this PR merges.
