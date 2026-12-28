---
title: "sr-only text in a scrolling DataTable cell widens the page unless an ancestor in the cell is positioned"
modules: ["pilot_register", "people", "platform"]
areas: ["backend-ui", "testing"]
topics: ["reflow", "sr-only", "datatable", "accessibility", "375px"]
---

# sr-only text in a scrolling DataTable cell widens the page unless an ancestor in the cell is positioned

**Context**: #1396, the operator usage list (`pilot_register/components/UsageTable.tsx`). Its 7-day trend shows an arrow with an `sr-only` text alternative inside a `DataTable` cell. `expectNoPageOverflow(page, 375)` in TEST-US04 failed with "page wider than 375 px by 217 px". The helper named no offending element, and the screenshot showed the card fitting the screen with the table scrolling inside it. An earlier failure in the same test (469 px) came from wrapping the `DataTable` in a `grid`: the grid's auto track grew to the table's min-content width.

**Problem**: `sr-only` is `position: absolute`. Its containing block is the nearest positioned ancestor, not the table's `overflow: auto` wrapper, so the table's scroll container does not clip it, and a column far to the right pushes the document's `scrollWidth` past the viewport. The overflow helper skips elements that have a clipping parent in the DOM, so it cannot name this one.

**Rule**: Inside a scrolling table cell, give the element that holds `sr-only` text (or any other absolutely positioned child) `relative`. Wrap a `DataTable` in block layout (`min-w-0 space-y-*`), not in an auto-sized `grid`. Check a new list page with `expectNoPageOverflow(page, 375)`.

**Repeated**: #2047 (2026-12-28), the "What to fix" links of `people/components/BulkInvitationsPage.tsx` with an `sr-only` guardian name: "page wider than 320 px by 304 px" at 375 px, no offender named. The third time, so the rule is now in `AGENTS.md` (Never). The suffix was dropped instead: a guardian's name inside a second link of the row also made `getByRole('link', { name })` and `getByText(name)` of older tests (TEST-FI04, ISSUE-1985) resolve to two elements. A row that already names its subject needs no name in its action's label.

**Applies to**: `DataTable` columns with visually hidden text in every Vereino module, and wrappers around `DataTable` on backend pages.
