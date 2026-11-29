---
title: "The app typecheck maps react and react-dom to the app's @types copy in tsconfig.typecheck.json, never in tsconfig.json"
modules: ["platform"]
areas: ["architecture", "testing"]
topics: ["typecheck", "tsconfig", "types-react", "workspaces", "hoisting"]
---

# The app typecheck maps react and react-dom to the app's @types copy in tsconfig.typecheck.json, never in tsconfig.json

**Context**: #941 (found on PR #940, #938). With `nmHoistingLimits: workspaces`, `packages/app` and `packages/ui` each install `@open-mercato/ui` and `@types/react`. The app's `tsc` checks `packages/ui` sources through `@vereino/ui`, so both copies of `@open-mercato/ui/src/primitives/table.tsx` are in one program. When an app file imported `@vereino/ui` before anything that loads the app's platform table, `yarn typecheck` failed in a file nobody changed: `../ui/node_modules/@open-mercato/ui/src/primitives/table.tsx(123,7): error TS2322: Type 'Ref<HTMLTableCellElement> | undefined' is not assignable to type 'Ref<HTMLTableHeaderCellElement> | undefined'` … `Two different types with this name exist, but they are unrelated`.

**Problem**: Two `@types/react` copies give nominally unrelated types, so the outcome depends on file load order. A `paths` entry in `packages/app/tsconfig.json` would fix the check but is unsafe there: Next.js applies `tsconfig.json` paths when bundling and would resolve `react` to `@types/react`.

**Rule**: `yarn typecheck` runs `tsc -p tsconfig.typecheck.json`, which extends `tsconfig.json` and maps `react`, `react/*`, `react-dom` and `react-dom/*` to `packages/app/node_modules/@types/*`. TypeScript applies `paths` to every file in the program, including `packages/ui/node_modules`, so the program loads one React type copy (`tsc -p tsconfig.typecheck.json --listFilesOnly | grep @types/react/index.d.ts` prints one line). Import order of `@vereino/ui` no longer matters, so do not reorder imports to work around this error. Two rules for the file: `paths` replaces the inherited map, so a new alias in `tsconfig.json` (`@/…`) is also added to `tsconfig.typecheck.json`; and these mappings never move into `tsconfig.json`. If the same error appears for another type package, add that package to the mapping in this file.

**Applies to**: `packages/app/tsconfig.typecheck.json`, `packages/app/package.json` `typecheck`, any app file importing `@vereino/ui`, the CI jobs `gate` and `enterprise-overlay` (both run `yarn typecheck`).
