---
title: "A relative Playwright testMatch path also matches a nested copy of the spec"
modules: ["platform"]
areas: ["testing"]
topics: ["playwright", "integration-discovery", "enterprise-overlay"]
---

# A relative Playwright testMatch path also matches a nested copy of the spec

**Context**: #2121 made the Enterprise overlay copy the package's `.ai/qa/tests/<module id>/` specs into
`packages/app/.ai/qa/tests/<module id>/`. The fixture package lives at `packages/app/.ai/qa/fixtures/enterprise-overlay/`,
so the original spec stayed inside the app's `testDir`. The overlay run failed with `Cannot find module
…/fixtures/enterprise-overlay/.ai/qa/tests/_fixtures/club` although the discovery listed only the copy.

**Problem**: The Playwright config passes the discovered files as relative strings in `testMatch`. Playwright treats a
relative string as a glob matched anywhere below `testDir` (as if it started with `**/`), so
`.ai/qa/tests/enterprise_demo/X.spec.ts` also matches `.ai/qa/fixtures/enterprise-overlay/.ai/qa/tests/enterprise_demo/X.spec.ts`,
whose relative imports do not resolve there.

**Rule**: Keep folders that hold specs meant to be copied elsewhere in `IGNORED_ROOTS` of
`packages/app/.ai/qa/tests/playwright.config.ts` (it lists `.ai/qa/fixtures`); a new folder with such copies of
`.ai/qa/tests/…` paths joins that list.

**Applies to**: `packages/app/.ai/qa/tests/playwright.config.ts`, `packages/app/.ai/qa/fixtures/**`,
`scripts/enterprise-overlay.mjs`.
