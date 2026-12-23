---
title: "fix(ui): forward data-* and other HTML props in TabsList, TabsTrigger and TabsContent"
status: fixed-upstream
channel: pull-request
upstream: "https://github.com/open-mercato/open-mercato/pull/12492"
found: 2026-12-13
open_mercato_version: 0.10.1
---

## Upstream evidence

Checked on upstream `main` at `f49ec5126` (2026-12-13), `packages/ui/src/primitives/tabs.tsx`. Each component destructures a fixed prop list and has no `...rest`:
- `TabsList` (`:129-138`): `children`, `className`, `aria-label`;
- `TabsTrigger` (`:181-202`): `value`, `children`, `className`, `disabled`, `leading`, `count`;
- `TabsContent` (`:349-355`): `value`, `children`, `className`.

Every other prop is dropped without a type error, because JSX accepts hyphenated attributes like `data-testid` on any component. Examples: `data-testid`, `id`, `title`, `onKeyDown`.

Repro: `<TabsList data-testid="x">…</TabsList>`, then `screen.getByTestId('x')` throws.

Duplicate search (2026-12-13, `gh search issues --repo open-mercato/open-mercato --include-prs`): "TabsTrigger data-testid", "tabs rest props". No matching report or PR.

## Vereino workaround

Lesson `tabs-primitives-drop-data-testid` (#122): test ids go on a wrapping `div` Vereino owns, and tests pick tabs by role inside it (e.g. `RentalsTable`). Once upstream forwards props, test ids can move onto the primitives. The wrappers can stay, so no removal is required.

## Text to file

**Title:** fix(ui): forward data-* and other HTML props in TabsList, TabsTrigger and TabsContent

## Summary

`TabsList`, `TabsTrigger` and `TabsContent` in `@open-mercato/ui/primitives/tabs` destructure a fixed prop list and drop everything else, including `data-testid`. TypeScript does not complain, because JSX accepts hyphenated attributes like `data-*` on any component. A test that targets `getByTestId(...)` on a tab strip times out although the tabs are on screen. Most other primitives (`Button`, `Input`, …) spread the remaining props onto their root element.

## Changes

- `packages/ui/src/primitives/tabs.tsx`:
  - `TabsListProps`, `TabsTriggerProps` and `TabsContentProps` extend `Omit<React.HTMLAttributes<HTMLDivElement | HTMLButtonElement>, ...>` for their root element, omitting the props the component controls;
  - each component collects `...rest` and spreads it on its root (`div[role=tablist]`, the trigger `button`/`Button`, `div[role=tabpanel]`) before its own `role`, `id`, `aria-*`, `tabIndex` and handlers, so the component's accessibility wiring always wins.
- No visual change.

## Specification

- [x] N/A (minor change, no spec needed)

## Testing

- Extend `packages/ui/src/primitives/__tests__/tabs.test.tsx`: `data-testid` and `title` reach the tablist, a trigger and a panel for the `pill`, `underline` and `card` variants. A passed `role`/`id` does not override the component's own.
- `yarn test --filter @open-mercato/ui`, `yarn typecheck`.

## Linked issues

None found.

## Upgrade check

Released in Open Mercato 0.11.0 (landed through #12793): the tab primitives pass the rest props (`tabs.tsx:142,161,217,233,385,400`). The wrapper divs and the lesson `tabs-primitives-drop-data-testid` stay until a later change moves the test ids onto the primitives (#1930).
