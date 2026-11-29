# Run: issue #941 — app typecheck sees one copy of the React types

- **Trigger:** Cezar task 76fda2b2 for issue #941 (label `cezar`, event `issue.labeled` 2026-11-29T13:40Z).
- **Issue:** https://github.com/wladku/Vereino/issues/941 (found on PR #940 / #938).
- **Branch:** `build/issue-941-typecheck-single-react-types`.

## Goal
Make `yarn typecheck` independent of `@vereino/ui` import order: the app program must not compare two `@types/react`
copies (app and `packages/ui`), with no runtime resolution change.

## Steps
1. Duplicate guard: no other queued/running run for #941.
2. The issue asks for an owner decision (dependency/config change, Ask First) and none was recorded, so the first
   session stopped without a claim and posted the two options with a recommendation (issue comment 7256740762).
3. The owner then told this Cezar session to continue autonomously with reasonable assumptions. Took that as approval
   of the recommended option 1 (config only, no dependency or lockfile change), recorded it on the issue with the
   claim (comment 7256745876), assigned the issue and added `in-progress`.
4. Reproduced on `main`: added `import { grantsFeature } from '@vereino/ui'` above `client-helpers` in
   `people/widgets/dashboard/departure-requests/widget.client.tsx` (PR #940 is still open, so its import is not on
   `main`). `yarn typecheck` failed with the issue's exact error
   (`../ui/node_modules/@open-mercato/ui/src/primitives/table.tsx(123,7): error TS2322 …`).
5. Added `packages/app/tsconfig.typecheck.json` (extends `tsconfig.json`, maps `react`, `react/*`, `react-dom`,
   `react-dom/*` to `packages/app/node_modules/@types/*`) and pointed the app `typecheck` script at it.
   With the repro import still in place `yarn typecheck` passed (exit 0). `--listFilesOnly` before: two
   `@types/react/index.d.ts` (app and ui); after: one (app).
6. Reverted the repro import, added lesson `app-typecheck-maps-react-types-to-one-copy`, ran `yarn verify`.

## Decisions
- Only the React type packages are mapped. Mapping `@open-mercato/ui/*` too would bypass its `exports` map
  (`./x` → `./src/x` types), and is unnecessary: the two identical `table.tsx` copies compare structurally once
  they share one React type copy.
- `tsBuildInfoFile` stays `./tsconfig.tsbuildinfo`, the file `scripts/run-agent-harness-release.mjs` already allows
  `yarn typecheck` to write.
- The mapping stays out of `tsconfig.json`: Next.js applies its `paths` when bundling. `next build` and the dev
  server are unchanged.
- The import-order workaround of PR #940 stays valid; it becomes unnecessary and can be dropped after both merge.
- New lesson slug instead of editing `app-typecheck-duplicate-react-types-depend-on-load-order`, which only exists on
  PR #940's branch (editing it here would be an add/add conflict).

## Files changed
- `packages/app/tsconfig.typecheck.json` (new)
- `packages/app/package.json` (`typecheck` script)
- `.ai/lessons/app-typecheck-maps-react-types-to-one-copy.md` (new)
- `.ai/runs/2026-11-29-issue-941-typecheck-single-react-types.md`

## Commands and results
- Repro, before the fix: `yarn typecheck` → `error TS2322` in `../ui/node_modules/@open-mercato/ui/src/primitives/table.tsx(123,7)`.
- Repro, after the fix: `yarn typecheck` → exit 0.
- `yarn verify` → `[verify] all 24 step(s) passed` (includes generate, typecheck, lint, test, test:scripts, build).
- `yarn guard` → `No blocking findings.`
- No integration tests: no route, page, command or test changed; the change is typecheck-only and the bundler
  configuration (`tsconfig.json`) is untouched.

## Open problems / next steps
- After #940 merges, its import-order comment in the departure-requests widget can be removed (optional).
