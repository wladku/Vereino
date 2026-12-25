---
title: "Name a link by its visible text plus an sr-only hint, not an aria-label"
modules: ["activities"]
areas: ["backend-ui", "testing"]
topics: ["a11y", "axe", "aria-label"]
---

# Name a link by its visible text plus an sr-only hint, not an aria-label

**Context**: #1945 turned the coordinator's Today counts into links with `aria-label="{view}: {count}. Show these sessions"`. The visible content was two adjacent spans, the view name and the number. TEST-A16's axe scan failed with `label-content-name-mismatch` (serious, 2 nodes).

**Problem**: axe compares the `aria-label` with the visible text as it reads it, and two adjacent spans with no space between them run together ("Needing a coach1"). Text built from an i18n template ("{label}: {count}") then no longer contains that string. Unit tests and typecheck cannot see it; only the axe scan of an integration test does.

**Rule**: To add context to an interactive element's name, keep its visible text as the name and add the extra words in a `<span className="sr-only">` inside it (an i18n key such as `…Hint`). Use `aria-label` only on elements without visible text, such as icon buttons. In the test, check the name with `toHaveAccessibleName(uiText(key))` once per part, not with one assembled string.

**Applies to**: member, public and panel pages with links or buttons that show a label and a value; `packages/app/.ai/qa/tests/**` axe scans (`scanInColorSchemes`).
