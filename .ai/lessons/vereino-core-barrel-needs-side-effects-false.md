---
title: "@vereino/core stays sideEffects: false so a heavy dependency follows only its importers"
modules: ["core", "people"]
areas: ["architecture"]
topics: ["bundle-size", "tree-shaking", "barrel-export", "dependencies"]
---

# @vereino/core stays sideEffects: false so a heavy dependency follows only its importers

**Context**: #1826 moved the CSV/XLSX import reader (`jszip`, `fast-xml-parser`) from `people/lib` to `packages/core/src/import-sheet/` and exported it from the `@vereino/core` barrel (`src/index.ts`). The production build then put both libraries into a shared 1 MB client chunk referenced by `/login`, `/start`, the root page and `/backend`. Before the move they were only in the family import page's chunk.

**Problem**: `@vereino/core` is consumed through one `export *` barrel. Without `"sideEffects": false` in its `package.json`, the bundler (Turbopack/webpack) must keep every module the barrel re-exports, together with their imports, in case evaluating them has an effect. So any client file that imports one small helper from `@vereino/core` also ships every dependency that core uses anywhere. No typecheck, unit test or integration test notices this. Only the client chunk contents show it.

**Rule**: Keep `"sideEffects": false` in `packages/core/package.json`. Core modules must have no top-level side effects: only declarations, constants and pure expressions; no registration calls, global writes or side-effect imports. Before you add a dependency to `@vereino/core` (or `@vereino/ui`), build and grep `packages/app/.mercato/next/static/chunks` for a string unique to that library. Check which pages' `*_client-reference-manifest.js` reference the chunk that holds it.

**Applies to**: `packages/core` (and any other barrel-exported workspace package), new dependencies of shared packages, the client bundle of member and backend pages.
