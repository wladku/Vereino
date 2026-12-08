---
title: "A directly loaded backend page streams a hidden copy of a Suspense child outside main: scope locators to #main-content"
modules: ["activities", "platform"]
areas: ["testing"]
topics: ["integration-tests", "playwright", "streaming", "suspense", "flaky-test"]
---

# A directly loaded backend page streams a hidden copy of a Suspense child outside main: scope locators to #main-content

**Context**: TEST-SZ04 failed once on CI (PR #1319, issue #1338) with a strict mode violation: `[data-crud-field-id="groupId"]` resolved to two elements right after `page.goto('/backend/activities/activities/create?groupId=…')`, one inside `#main-content` and one outside it. It passed on retry and locally.

**Problem**: The create page wraps its client form in `<Suspense fallback={null}>` (the form reads `useSearchParams`). On a direct load Next.js streams the shell first, leaving `<template id="B:0">` inside `<main>`, and sends the server-rendered form later in `<div hidden id="S:0">` placed after `</main>` (measured in the raw HTML of the response). React 19.2 delays and batches that reveal (`$RB`, then `$RC`), so for a short time a hidden server copy of the form is in the DOM outside `#main-content`. If the client renders the boundary before the reveal runs, both copies are present together. Playwright's strict mode counts hidden elements too, so any page-wide locator for an element of the form (`page.locator('[data-crud-field-id=…]')`, `page.getByTestId(…)`) can resolve to two elements. The visible page never shows the form twice.

**Rule**: In an integration test, right after `page.goto` to a backend page whose content sits in a Suspense boundary, scope the locators for that content to the page's main element (`const main = page.locator('#main-content')`, then `main.locator(…)` and `main.getByTestId(…)`). Keep the locators for portaled popovers (`getByRole('option')`, dialogs, toasts) on `page`, because they render outside `<main>`.

**Applies to**: `packages/app/.ai/qa/tests/**` browser tests that open `/backend/**` pages with `page.goto`, in particular create forms that read `?param=` through `useSearchParams` (for example `activities/activities/create`).
