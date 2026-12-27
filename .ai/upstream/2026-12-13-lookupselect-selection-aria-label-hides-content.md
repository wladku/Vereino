---
title: "fix(ui): name the LookupSelect selection button by its content, not \"Change\""
status: fixed-upstream
channel: pull-request
upstream: "https://github.com/open-mercato/open-mercato/pull/12495"
found: 2026-12-13
open_mercato_version: 0.10.1
---

## Upstream evidence

Checked on upstream `main` at `f49ec5126` (2026-12-13).

- `packages/ui/src/backend/inputs/LookupSelect.tsx:541-557`: once an item is picked, the selection row is a `Button` whose visible content is the item's name (and subtitle from `sm`). It carries `aria-label={resolvedChangeLabel}` ("Change", `:88`, `:549`) and the same `title`.
- The `aria-label` replaces the visible text as the accessible name. Screen readers announce "Change, button" without the selected value. Speech-input users cannot say what they see. Axe reports `label-content-name-mismatch` (WCAG 2.5.3 Label in Name).
- Earlier a11y work on this component covered only the search field: issue #6527 "LookupSelect search fields have no accessible name" (closed); PR #6528 closed without merge. The selection button was not part of it.
- Repro: pick an item in any `LookupSelect` (e.g. a customer picker on a sales document), then inspect the accessible name of the selected row, or run axe.

Duplicate search (2026-12-13, `gh search issues --repo open-mercato/open-mercato --include-prs`): "LookupSelect", "LookupSelect aria-label Change", "label-content-name-mismatch". Found #6527 and #6528 (search field only), #6196 and #8547 (introduced the selection summary), and our #10120 (same WCAG rule, AppShell links). Nothing on the selection button.

## Vereino workaround

`nameSelectionByContent` in `packages/ui/src/admin/platform-a11y.ts`, run by `PlatformA11yRepairs` (`packages/app/src/components/PlatformA11yRepairs.tsx`, mounted in both layouts; CONTRIBUTING.md patch rows for the layouts). It removes the `aria-label` from the selection button after render. Test: `packages/ui/src/__tests__/platform-a11y.test.mjs`. Remove the function, its selector and test once upstream ships the fix.

## Text to file

**Title:** fix(ui): name the LookupSelect selection button by its content, not "Change"

## Summary

After a pick, `LookupSelect` shows the selection as a button whose visible text is the selected item, but it sets `aria-label="Change"`. The label replaces the visible text as the accessible name, so assistive tech announces "Change" without the value, and axe flags `label-content-name-mismatch` (WCAG 2.5.3). #6527 fixed the search fields only.

## Changes

- `packages/ui/src/backend/inputs/LookupSelect.tsx`: drop `aria-label` from the selection `Button`, so its name comes from its content (the item's label, plus the subtitle where visible). Keep "Change" as the description: `aria-describedby` pointing at a visually hidden span with `resolvedChangeLabel`, or keep `title`.
- The clear `IconButton` keeps its `aria-label` (icon-only).

## Specification

- [x] N/A (minor change, no spec needed)

## Testing

- Extend `packages/ui/src/backend/inputs/__tests__/LookupSelect.test.tsx`: after selecting an item, `getByRole('button', { name: /<item label>/ })` finds the selection button, and its description contains "Change".
- Manual: axe on a form with a filled `LookupSelect` reports no `label-content-name-mismatch`.

## Linked issues

Follows #6527.

## Upgrade check

Released in Open Mercato 0.11.0 (landed through #12793): `LookupSelect.tsx:541-558` names the selection button by its content with an sr-only "Change". The Vereino repair `nameSelectionByContent` was removed in #1930.
