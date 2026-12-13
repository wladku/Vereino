---
title: "feat(ui): DataTable phone layout; column meta.priority currently does nothing"
status: filed
channel: issue
upstream: "https://github.com/open-mercato/open-mercato/issues/12485"
found: 2026-12-13
open_mercato_version: 0.10.1
---

## Upstream evidence

Checked on upstream `main` at `f49ec5126` (2026-12-13).

- `packages/ui/src/backend/DataTable.tsx:2091-2097`: `responsiveClass(_priority, hidden)` returns `''` in every case. The comment says all columns render and horizontal scroll handles narrow viewports.
- `resolvePriority` (`:2099-2105`) still reads `meta.priority`, and the header/cell classes call `responsiveClass` (`:4317`, `:4324`, `:4517`), but nothing changes.
- 27 files on main set `meta: { priority: N }` on columns (e.g. `core/modules/audit_logs/components/AccessLogsTable.tsx:95-107`), which suggests responsive hiding that does not happen.
- There is no card or stacked layout and no custom row renderer for small screens. At 375 px a typical list shows the first column, and the rest sits behind a sideways scroll inside the table card. A page-overflow check does not notice this, because the page itself does not overflow.
- Related, merged: #3043 (kept columns and pagination usable on mobile via horizontal scroll), #10156 (DataTable a11y batch).

Duplicate search (2026-12-13, `gh search issues --repo open-mercato/open-mercato --include-prs`): "DataTable mobile", "DataTable priority", "DataTable card layout". Only #3043 and #10156 (above). No request for a phone layout or report on `meta.priority`.

## Vereino workaround

#1309, lesson `datatable-has-no-phone-cards`: `facilities/components/PhoneCards.tsx` renders an `md:hidden` card list built from the table's own `columns`, next to the `DataTable` wrapped in `hidden md:block`. Used on the season-rentals lists. Once upstream has a phone layout, switch those lists to it and remove `PhoneCards`.

## Text to file

**Title:** feat(ui): DataTable phone layout; column `meta.priority` currently does nothing

## Summary

`DataTable` has no small-screen layout. On a phone every list becomes a horizontally scrolling table, where usually only the first column is readable without swiping. Columns can declare `meta.priority`, and 27 files in the repo do, but `responsiveClass` returns `''` for every priority, so the hint has no effect. That is confusing for module authors, who expect lower-priority columns to hide on small screens.

## Steps to reproduce

1. Open any backend list with several columns (e.g. `/backend/audit-logs` access log) at 375 px width.
2. Only the first column is readable; the rest needs a sideways scroll inside the table.
3. Columns with `meta.priority: 3/4` are still rendered.

## Expected result

A phone-friendly presentation, e.g. one of:
- `meta.priority` hides columns below a breakpoint (as the name suggests), with the hidden values reachable from the row's detail or an expand control;
- a built-in card mode below `md` (each row as a card listing `header: value` pairs from the same `columns`, with row actions), opt-in per table (`mobileLayout="cards"`) or default.

If horizontal scroll is the intended design, `meta.priority` should be removed or documented as a no-op.

## Environment

- Version or branch: `main` (`f49ec5126`), also 0.10.1
- Module or area: `@open-mercato/ui` `backend/DataTable.tsx`

## Suggested fix

Start with the card mode, because it needs no per-column decisions. Render `columns` as label/value pairs per row below `md`, reuse the existing loading, empty and error states, and keep row click and row actions. Then either wire `meta.priority` to it (order or collapse fields by priority) or drop the prop.
