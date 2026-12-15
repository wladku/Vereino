---
title: "fix(ui,shared): declare lucide-react, class-variance-authority, clsx and tailwind-merge"
status: filed
channel: pull-request
upstream: "https://github.com/open-mercato/open-mercato/pull/12497"
found: 2026-12-13
open_mercato_version: 0.10.1
---

## Upstream evidence

Checked on upstream `main` at `f49ec5126` (2026-12-13).

- `packages/ui/src` imports `lucide-react` in 141 files (e.g. `primitives/dialog.tsx:5`) and `class-variance-authority` in the primitives (e.g. `primitives/accordion.tsx:6`, `primitives/alert.tsx:5`).
- `packages/shared/src/lib/utils.ts:1-2` imports `clsx` and `tailwind-merge`.
- None of the four is in `dependencies` or `peerDependencies`:
  - `packages/ui/package.json:136-164`;
  - `packages/shared/package.json:205-228`.
- They resolve only because the monorepo root `package.json` (`:168-184`) and the create-app `package.json.template` (`:122-144`) declare them.
- Repro: a workspace other than the app that imports `@open-mercato/ui/primitives/*`, with `nmHoistingLimits: workspaces`, Yarn PnP or pnpm. `tsc` fails with "Cannot find module 'class-variance-authority'" (and `lucide-react`, `tailwind-merge`). The packages ship TypeScript sources as their types, so the error shows in typecheck as well as at runtime.

Duplicate search (2026-12-13, `gh search issues --repo open-mercato/open-mercato --include-prs`): "lucide-react dependency ui package.json", "undeclared dependencies class-variance-authority", "clsx tailwind-merge shared dependencies", "missing dependencies @open-mercato/ui", "lucide-react peerDependencies", "undeclared dependency", "lucide-react", "tailwind-merge", "class-variance-authority". No matching report.

## Vereino workaround

Lesson `open-mercato-ui-undeclared-deps`: `packages/ui/package.json` (`@vereino/ui`, Storybook) declares the four packages itself, with the app's ranges. Once upstream declares them, remove those four entries from `packages/ui/package.json`, unless `@vereino/ui` imports them directly.

## Text to file

**Title:** fix(ui,shared): declare lucide-react, class-variance-authority, clsx and tailwind-merge

## Summary

`@open-mercato/ui` imports `lucide-react` and `class-variance-authority`, and `@open-mercato/shared` (`lib/utils.ts`) imports `clsx` and `tailwind-merge`, but neither package declares them. They resolve today only because the monorepo root and the create-app template list them. A consumer workspace that renders the primitives without being the app fails with "Cannot find module", in typecheck and at runtime. Examples are a design-system package, Storybook, or any workspace under `nmHoistingLimits: workspaces`, PnP or pnpm.

## Changes

- `packages/ui/package.json`: add `lucide-react` and `class-variance-authority` to `dependencies`, with the root's ranges (`^1.34.0`, `^0.7.1`). Alternatively, `lucide-react` could go to `peerDependencies`, so the app keeps a single icon set version.
- `packages/shared/package.json`: add `clsx` (`^2.1.1`) and `tailwind-merge` (`^3.6.0`) to `dependencies`.
- `yarn.lock` refresh (no version change, the ranges match the root).

## Testing

- `yarn install && yarn build:packages && yarn typecheck`.
- Optional guard: a unit test or lint step that compares each package's bare imports in `src/` with its `dependencies` + `peerDependencies`, so a new undeclared import fails CI.

## Linked issues

None found.
