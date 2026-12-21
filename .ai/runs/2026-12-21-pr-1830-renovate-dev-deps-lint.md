# Run: PR #1830 — Renovate development dependencies failed the gate at lint

- **Trigger:** cezar `vereino-pr` run `620f65fb`, 2026-12-21. PR #1830 (Renovate, no issue) carries `merge-train-failed`; the required `gate` check failed (run 50701087214, job 156449893073).
- **Branch:** `renovate/development-dependencies-(non-major)`. Worked on a detached HEAD at its origin tip and pushed with `git push origin HEAD:renovate/development-dependencies-(non-major)` (no force, no rewrite).

## Steps

1. Duplicate guard: no other queued or running run for #1830.
2. Failing log: `yarn verify` step `lint`, 11 errors in `@vereino/ui`. `typescript-eslint` / `@typescript-eslint/*` went from 8.71.2 to 8.76.0 in the lock. `import * as React` used only for types now breaks `consistent-type-imports`. Used only by JSX (the `react-jsx` runtime), it now breaks `no-unused-vars`.
3. `git merge origin/main`: already up to date.
4. Ran `yarn lint` in every workspace, because `foreach -t` stopped at `ui`. The app had 85 more errors: 36 `consistent-type-imports`, 45 `no-deprecated` (zod 4's `{ message }` parameter), and 2 `no-unnecessary-type-assertion`. It also had 2 `no-unsafe-assignment` in `foundation/services/enterprise-build.ts`. Those two come only from a missing local `.mercato/generated`, and `yarn verify` (with `generate`) passes them.
5. Fixes, code only: `eslint --fix` (`import type * as React`, the two dropped assertions); deleted 4 unused React imports in `packages/ui/src/member`; changed `message:` to `error:` at the 45 reported positions (same behavior for a string in zod 4); `yarn format` (duties `commands/settings.ts`).
6. `yarn verify --from test` found two failures that the lint stop had hidden in CI. (a) `ui/src/__tests__/status-tag.test.mjs`: `lucide-react` went from 1.57.0 to 1.92.0 (in-range lock refresh), and 1.92 renders `class="lucide lucide-circle-exclamation-point lucide-alert-circle lucide-circle-alert …"`. The regex pinned `lucide-<icon>` as the first class. It now checks for `lucide-<icon>` as a class token in any position. The pill, tone class, `aria-hidden`, the single svg and the position before the word are asserted as before. (b) `@vereino/ui` line coverage fell to 99.32 %. In the 7 files whose first statement became an erased `import type`, the header lines counted as uncovered. The type imports now come after the first value import.
7. Lesson `typescript-eslint-bump-tightens-react-and-zod-rules`.
8. `yarn guard` blocks 3 `new-lock-package` findings that the Renovate lock brings in. `@isaacs/nonrecursive-glob-match` comes through `minimatch@^11.0.1`, which `@typescript-eslint/typescript-estree` 8.76.0 needs. `@boundaries/config` and `@boundaries/policies` come from `eslint-plugin-boundaries` 7.2.0 → 7.4.5 (an in-range lock refresh). New dependencies are Ask First, and the PR has no owner approval, so the run asked the owner on the PR instead of working around it.

## Results

- `yarn verify` (generate, typecheck ×3, lint, secrets, format, tests …): see the PR comment for the final result.
- `yarn lessons:check`: valid. `yarn why typescript-eslint`: one version (8.76.0).
- `yarn guard`: blocked, 3 × `new-lock-package` (above).

## Open / next

- Owner: approve the three new transitive packages (`guard-approved`), or tell the agent to keep `typescript-eslint` and `eslint-plugin-boundaries` at the locked versions. Until then the `gate` stays red at the guard step.
