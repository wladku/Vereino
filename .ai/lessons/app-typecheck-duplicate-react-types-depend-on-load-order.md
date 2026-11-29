---
title: "The app typecheck fails in the platform table primitive when packages/ui's copy loads first"
modules: ["ui", "platform"]
areas: ["debugging", "testing"]
topics: ["typecheck", "vereino-ui", "types-react", "workspaces", "import-order"]
---

# The app typecheck fails in the platform table primitive when packages/ui's copy loads first

**Context**: PR #940 (#938) added `import { nullWhenForbidden } from '@vereino/ui'` to the people "Departure requests" dashboard widget. `yarn verify` failed at `typecheck` (and `enterprise-overlay` with it), on `main` + PR only, with `../ui/node_modules/@open-mercato/ui/src/primitives/table.tsx(123,7): error TS2322: Type 'Ref<HTMLTableCellElement> | undefined' is not assignable to type 'Ref<HTMLTableHeaderCellElement> | undefined'` … `Two different types with this name exist, but they are unrelated` (`VoidOrUndefinedOnly`). Nothing in the PR touched that file. Moving the `@vereino/ui` import below the widget's `../../../components/client-helpers` import (which type-imports `@open-mercato/ui/backend/DataTable`) fixed it.

**Problem**: `nmHoistingLimits: workspaces` gives `packages/app` and `packages/ui` their own copies of `@open-mercato/ui` and `@types/react` (same versions). The app's `tsc` checks `packages/ui` sources through `@vereino/ui`, so both copies of `primitives/table.tsx` are in one program. When the `packages/ui` copy is loaded before the app's copy (compare `tsc --listFilesOnly`), its `TableHead` (`ref` typed for `HTMLTableCellElement` on a `<th>`) is compared across the two `@types/react` copies and fails. Which copy comes first depends only on import order, so any new `@vereino/ui` import can flip it. Also: `npx tsc` without `NODE_OPTIONS=--max-old-space-size=8192` runs out of memory and prints no `error TS` line, which looks like a pass; use `yarn typecheck`.

**Rule**: When `typecheck` fails in `../ui/node_modules/@open-mercato/ui/src/**` with "Two different types with this name exist", do not change the platform or the shared component: find the import that moved `packages/ui` ahead of the app's platform copy (bisect by reverting changed files, `yarn typecheck` each time) and import `@vereino/ui` after an import that loads the app's copy, with a comment naming this lesson. The durable fix (one `@types/react` / `@open-mercato/ui` copy for the app program) is a dependency or config change and needs the owner's approval first (AGENTS.md Ask First).

**Applies to**: `packages/app` `yarn typecheck`, `packages/ui/src/admin/delivery-status-list.tsx` (the only `@vereino/ui` file importing `@open-mercato/ui/primitives/table`), any app file adding a `@vereino/ui` import.
