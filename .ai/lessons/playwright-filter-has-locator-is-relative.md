---
title: "A Playwright filter({ has }) locator is relative to each candidate, so never root it at the outer element"
modules: ["platform"]
areas: ["testing"]
topics: ["playwright", "locators", "integration-tests"]
---

# A Playwright filter({ has }) locator is relative to each candidate, so never root it at the outer element

**Context**: TEST-VS07 (#2165) looked up the dashboard widget card holding a widget with
`dashboard.locator('.grid > .group').filter({ has: dashboard.getByTestId('sections-without-coordinator') })`. It
matched nothing and timed out, although the widget was visible on the page.

**Problem**: Playwright queries the `has` locator inside each candidate element, starting from that candidate. A `has`
locator that starts from an ancestor (`dashboard.getByTestId(...)`) looks for the ancestor again inside the candidate,
finds nothing, and the filter silently drops every candidate. No error names the cause; the test only times out.

**Rule**: Build the inner locator of `filter({ has })` (and `hasNot`) from `page`, e.g.
`filter({ has: page.getByTestId('x') })`, never from the outer locator or one of its ancestors.

**Applies to**: every Playwright spec under `packages/app/.ai/qa/tests`.
