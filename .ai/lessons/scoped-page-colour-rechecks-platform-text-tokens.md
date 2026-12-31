---
title: "A new scoped page colour rechecks every platform text token drawn on it"
modules: ["platform", "foundation"]
areas: ["backend-ui", "testing"]
topics: ["contrast", "design-tokens", "axe", "style-refresh"]
---

# A new scoped page colour rechecks every platform text token drawn on it

**Context**: The new app style (#2162, PR #2182) scoped the light page colour to #f2f4f7 and checked contrast for the tokens it changed. The platform's `--destructive` (red-600 #dc2626) was not re-measured: it is 4.83:1 on white but only 4.38:1 on the new page. Every error state of a member form that shows `text-destructive` on the page (field errors, error summaries, refused panels) then failed axe `color-contrast`. Thirteen integration tests failed in CI, on seven shards. The local run covered only the happy paths, and the axe scans there saw no error text.

**Problem**: Changing `--background` (or `--card`) changes the contrast of every token drawn on it, including the ones the change never touched. A pair list that names only the new or changed tokens misses them. Tests that scan the page with no error showing pass, so the gap appears only in tests that open an error state.

**Rule**: When a scope changes a surface colour, list every text token the platform or Vereino draws on that surface: `--foreground`, `--muted-foreground`, `--destructive`, `--primary`, the `--status-*-text` and `-icon` tokens, and links. Add each one to the contrast pairs (`styleRefreshTokenPairs` in `@vereino/core`) and give a scoped value to any that fall under 4.5:1 (3:1 for icons). Before pushing, run at least one integration test that opens an error state (a refused form, an empty send) on that surface.

**Applies to**: `packages/app/src/app/vereino-tokens.css`, `packages/core/src/style-refresh-tokens.ts`, `docs/ux-concept/tokens.md`, and any later surface or theme scope.
