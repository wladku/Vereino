---
title: "A DataTable that opens rows only by onRowClick needs a link in a cell: the row is not keyboard-reachable and a wide table fails axe"
modules: ["enrolment", "platform"]
areas: ["backend-ui", "testing"]
topics: ["data-table", "axe", "keyboard", "scrollable-region-focusable"]
---

# A DataTable that opens rows only by onRowClick needs a link in a cell: the row is not keyboard-reachable and a wide table fails axe

**Context**: PR #1066 (#1034) scanned the back-office applications list `/backend/enrolment/applications?tab=closed` at 1280 px. It passed locally and failed in the merge train (shard 9/9): axe `scrollable-region-focusable` on the platform `DataTable` wrapper `div.isolate.overflow-auto`.

**Problem**: The platform `DataTable` renders an `onRowClick` row as a plain `<tr onClick>` with no `tabindex`, so a keyboard user cannot open the record (WCAG 2.1.1). With no link, button or row action in any cell, the scroll wrapper has nothing focusable; once the table is wider than the wrapper, axe reports it. Whether it overflows depends on font metrics and column count, so the same page passes on one machine and fails in CI.

**Rule**: A `DataTable` that opens a record through `onRowClick` also renders the record's main cell as a `next/link` `Link` to the same href (as `CasesTable` and now `ApplicationsTable` do); keep the row's `data-testid` on the link. When a test scans a table page, also scan it at a width where the table overflows (768 px) so the result does not depend on the runner's fonts, and open one row by keyboard.

**Applies to**: Every Vereino `DataTable` with `onRowClick` (`packages/app/src/modules/*/components/**/*Table.tsx`) and the integration tests that scan them.
