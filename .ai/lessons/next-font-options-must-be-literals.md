---
title: "Every option of a `next/font` call is a literal written in the call: no constants, spreads or helpers"
modules: ["platform"]
areas: ["backend-ui", "debugging"]
topics: ["next-font", "turbopack", "fonts"]
---

# Every option of a `next/font` call is a literal written in the call: no constants, spreads or helpers

**Context**: Phase 1 of the new app style (#2162) self-hosts Manrope and Roboto with `next/font/local` in `packages/app/src/app/style-fonts.ts`. The first version shared the `unicode-range` strings of the latin and latin-ext files as module constants (`declarations: [{ prop: 'unicode-range', value: LATIN_RANGE }]`). `yarn typecheck`, lint and the unit tests passed. The production build (`next build`, Turbopack) then failed with `missing field 'value' … declarations[0]`.

**Problem**: The `next/font` loader is a compiler transform. It reads the call's arguments from the syntax tree, not by running the module, so an identifier, a spread, a template with an expression or a helper call is an empty field to it. Only the build sees this: typecheck, lint and unit tests import nothing from the transform.

**Rule**: Write every `localFont(...)` / `next/font/google` option inline as a literal in the call itself: `src` paths, `weight`, `style`, `display`, `preload`, `variable`, `fallback`, `adjustFontFallback` and each `declarations` entry. Repeat a value in each call when several calls share it; never extract it into a constant. Every call must also be assigned to a `const` at module level. After changing a font file, run the production build (`yarn test:integration:vereino` builds, or `yarn build`), not only typecheck.

**Applies to**: `packages/app/src/app/style-fonts.ts` and any new `next/font` call in `packages/app`.
