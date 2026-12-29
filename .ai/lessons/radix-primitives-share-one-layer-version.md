---
title: "Radix primitives in one lockfile share one dismissable-layer and focus-scope version"
modules: ["platform", "facilities"]
areas: ["debugging", "testing"]
topics: ["radix", "yarn-lock", "renovate", "select-in-dialog"]
---

# Radix primitives in one lockfile share one dismissable-layer and focus-scope version

**Context**: Renovate's non-major PR #2062 moved `@radix-ui/react-dialog` 1.3.1 → 1.3.6, `react-popover`, `react-tooltip` and `react-menu` to the release that pins `@radix-ui/react-dismissable-layer@1.2.5` and `react-focus-scope@1.3.5`, but left `@radix-ui/react-select` at 2.4.1 (pinned `1.2.1` / `1.3.1`). Typecheck, unit tests, build and `yarn verify` passed; only TEST-R04 failed: reopening the slot dialog's "Kind" Select, the option detached and never came back, so the click waited out the 6-minute test timeout on both tries (CI run 52245299243, shard 11; reproduced locally).

**Problem**: Each Radix primitive pins its internal layer packages exactly. Two copies of `react-dismissable-layer` keep two separate layer stacks, so a Select opened inside a Dialog from another release is not seen as a nested layer and the dialog's outside-pointer / focus handling closes or re-renders it. Renovate bumps only packages whose range allows a newer lock entry it chooses; a package reached only through `@open-mercato/ui` (`react-select`) can stay behind while its siblings move.

**Rule**: After any lockfile change that touches `@radix-ui/*`, list the versions every Radix consumer pins (`awk '/^"/{h=$0} /"@radix-ui\/react-(dismissable-layer|focus-scope)": "npm:/{print h, $NF}' yarn.lock`); each must appear in one version only. If one primitive lags, move its lock entry to the release that pins the same internals (`npm view @radix-ui/<pkg>@<v> dependencies`), inside the declared ranges and without new package names, then `yarn install --mode=update-lockfile` and `yarn install --immutable`. Run TEST-R04 (Select inside a Dialog) before pushing such a bump.

**Applies to**: `yarn.lock`, Renovate dependency PRs, every staff dialog with a `Select` (facilities slot dialog, `CrudForm` dialogs).
