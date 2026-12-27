---
title: "fix(ui): give the Tag brand variant a text color that meets 4.5:1"
status: fixed-upstream
channel: pull-request
upstream: "https://github.com/open-mercato/open-mercato/pull/12494"
found: 2026-12-13
open_mercato_version: 0.10.1
---

## Upstream evidence

Checked on upstream `main` at `f49ec5126` (2026-12-13).

- `packages/ui/src/primitives/tag.tsx:18`: `brand` is `border-brand-violet/30 bg-brand-violet/10 text-brand-violet`.
- The other variants use the contrast-tuned `status-*-text`/`-bg`/`-border` tokens (`:12-19`).
- In light mode, `--brand-violet` is `#BC9AFF` (template `src/app/globals.css:333`, same in `apps/mercato`). That gives `#BC9AFF` text on `#BC9AFF` at 10 % over white (about `#F8F5FF`): **2.12:1**, below the 4.5:1 WCAG 1.4.3 needs for the 12 px (`text-xs`) label. Axe reported 2.11:1 in Vereino. Dark mode is fine (about 7.5:1 on the `#0C0C0C` surface).
- Repro: render `<Tag variant="brand">Label</Tag>` on a light backend page and run axe. It reports `color-contrast` (serious).

Duplicate search (2026-12-13, `gh search issues --repo open-mercato/open-mercato --include-prs`): "Tag brand contrast", "brand-violet contrast". No matching report or PR.

## Vereino workaround

Lesson `tag-brand-variant-low-contrast` (#121, #276), plus the `AGENTS.md` "Never" rule: Vereino pages use status variants (`pink`, `info`, …) instead of `brand`, and new admin pages are axe-scanned. Once upstream fixes the variant, the AGENTS.md rule and the lesson can be relaxed. No code depends on it.

## Text to file

**Title:** fix(ui): give the Tag brand variant a text color that meets 4.5:1

## Summary

`Tag variant="brand"` draws its label in the raw `--brand-violet` (`#BC9AFF`) on a 10 % tint of the same colour. In light mode that is 2.12:1, below WCAG 1.4.3 (4.5:1 for 12 px text), and axe reports `color-contrast` (serious) on any page that uses it. The other variants use the `status-*-text` tokens, which are tuned for contrast. The `brand` variant has no text token.

## Changes

- `packages/create-app/template/src/app/globals.css` and `apps/mercato/src/app/globals.css`:
  - new token `--brand-violet-text`: light `#6D28D9` (6.6:1 on the tinted background), dark `#BC9AFF` (unchanged look);
  - mapped as `--color-brand-violet-text` in the `@theme` block.
- `packages/ui/src/primitives/tag.tsx`: `brand` uses `text-brand-violet-text`. Background, border and the dot (`bg-brand-violet`) stay as they are.
- Upgrade note in `UPGRADE_NOTES.md`: existing apps add `--brand-violet-text` to their `globals.css`.

## Specification

- [x] N/A (minor change, no spec needed)

## Testing

- Extend `packages/ui/src/primitives/__tests__/tag.test.tsx`: the `brand` variant renders `text-brand-violet-text`.
- Manual: axe on a light page with `<Tag variant="brand">` reports no `color-contrast`. Dark mode looks unchanged.

## Linked issues

None found.

## Upgrade check

Released in Open Mercato 0.11.0 (landed through #12793): `tag.tsx:18-20` darkens the brand text variant. The AGENTS.md rule against the brand variant stays until an axe run on a page using it confirms the contrast (#1930).
