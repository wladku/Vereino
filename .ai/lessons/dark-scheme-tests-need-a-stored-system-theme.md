---
title: "A dark colour-scheme test needs the stored System theme; emulating a dark device alone renders light"
modules: ["platform", "people"]
areas: ["testing", "backend-ui"]
topics: ["theme", "dark-mode", "playwright", "axe"]
---

# A dark colour-scheme test needs the stored System theme; emulating a dark device alone renders light

**Context**: #1392 made Vereino light by default: the root layout's theme script (`lightDefaultThemeInitScript` of `@vereino/core`) stores `om-theme=light` before paint when the browser holds no choice. Over a hundred integration tests switch to dark with `page.emulateMedia({ colorScheme: 'dark' })` (directly, or through `scanInColorSchemes` / `switchColorScheme` in `_fixtures/axe.ts`) and expected the dark theme.

**Problem**: With empty storage those tests would scan and screenshot the light theme twice, silently, and the ones that wait for the `dark` class would time out. Patching every spec was not an option, and Playwright has no global init-script hook.

**Rule**: `playwright.config.ts` starts every context with `om-theme=system` on the app's origin (`use.storageState`; Playwright also applies it to `browser.newContext()` without its own `storageState`), so `emulateMedia` keeps deciding the theme as before. A test of the light default itself opts out with `test.use({ storageState: { cookies: [], origins: [] } })` (see `ISSUE-1392`). A page on another origin (a club host such as `<slug>.localhost`) or a test that overrides `storageState` gets no seed from the config; `prepareForAccessibilityScan` (`_fixtures/axe.ts`) adds a context init script that stores `system` on every origin unless a valid choice is stored, so call it before the first navigation. Without it ISSUE-1210 E39 (club hosts) waited the whole 20-minute test timeout in `switchColorScheme` for a `dark` class that never came (CI on #1393). The `scanInColorSchemes` tests on club hosts that do not call it (TEST-GA01, GA02, GA08, GA09, GA12, GP02, GP03, M03) pass but scan light twice until they do.

**Applies to**: `packages/app/.ai/qa/tests/playwright.config.ts`, `_fixtures/axe.ts`, every integration test that emulates a colour scheme.
