---
title: "A typescript-eslint bump can fail lint on type-only React imports and zod's deprecated `message`: fix the code, not the config"
modules: ["platform"]
areas: ["debugging"]
topics: ["typescript-eslint", "eslint", "renovate", "dependencies", "zod", "react"]
---

# A typescript-eslint bump can fail lint on type-only React imports and zod's deprecated `message`: fix the code, not the config

**Context**: Renovate PR #1830 (2026-12-21) raised `typescript-eslint` / `@typescript-eslint/*` 8.71.2 → 8.76.0 with the other development dependencies. The `gate` check failed at `lint`, first in `@vereino/ui` (`yarn workspaces foreach -t` stops at the first failing workspace, so the app's errors were hidden behind it). In total there were 96 errors in 67 files. `import * as React from 'react'` used only in type positions (`React.ReactNode`) broke `consistent-type-imports`. The same import used only by JSX broke `no-unused-vars`, because the new parser no longer counts JSX as a use under the `react-jsx` runtime. Zod 4's `{ message: '…' }` parameter broke `no-deprecated`, because the rule now sees zod's `@deprecated` tag.

**Problem**: The CI log shows only the first failing workspace, so fixing only what it lists leaves the next one red. Turning off the rules or pinning the old parser would only hide the problems.

**Rule**: When a lint-tool bump fails the gate, run `yarn lint` in each workspace (`packages/core|db|ui|app`), not only the one in the log. Then fix the code. `eslint --fix` turns `import * as React` into `import type * as React`. Delete a React import that only JSX used. Change zod's `{ message: '…' }` to `{ error: '…' }`, which zod 4 treats the same way for a string. Locally, the app's lint without `yarn generate` also reports `no-unsafe-assignment` in `foundation/services/enterprise-build.ts`, because `.mercato/generated` is missing there. That error is local only: run `yarn generate` (or `yarn verify`) before judging it. In `packages/ui`, never let an erased `import type` be a file's first statement. The `node --test` coverage then counts the header comment and that line as uncovered, and the package drops below 100 %. Put the type-only imports after the first value import (as in `admin/audience-picker.tsx`). After any lint-tool bump, run the whole `yarn verify` locally: a step that fails early hides later steps, and in #1830 a `lucide-react` lock refresh (1.57 → 1.92, alias icon classes first) also broke `status-tag.test.mjs`. Run `yarn guard` as well. `typescript-eslint` 8.76 brings in a new lock package (`@isaacs/nonrecursive-glob-match` through `minimatch@^11`), and so does `eslint-plugin-boundaries` 7.4 (`@boundaries/config`, `@boundaries/policies`). Without the owner's `guard-approved`, keep both at their locked versions (`yarn set resolution '<pkg>@npm:<range>' npm:<old>`, then fold any split entries back into one, see lesson `dependency-bump-reuses-locked-typescript-eslint`).

**Applies to**: Renovate development-dependency PRs, `typescript-eslint`, `zod` schemas in `packages/app/src/modules/*/data/validators.ts` and `lib/`, React components in `packages/ui` and `packages/app`.
