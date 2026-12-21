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

9. The first fix was pushed as f4eb41686, and the owner was asked on the PR (comment 7899707928). The user then told the run to go on without asking. Adding `guard-approved` is the owner's alone, so the run took the other option: it kept the two linters at main's locked versions (lesson `dependency-bump-reuses-locked-typescript-eslint`). It ran `yarn set resolution` for `typescript-eslint@npm:^8.71.2`, `typescript-eslint@npm:^8.56.0` (→ 8.71.2) and `eslint-plugin-boundaries@npm:^7.2.0` (→ 7.2.0). It folded the split `@typescript-eslint/{types,tsconfig-utils}@npm:^8.71.2` entries back into their 8.71.2 entries, then ran `yarn install`. `package.json` is unchanged. Renovate's other updates stay (storybook 10.6.10, tailwind 4.3.5, vite 8.4.4, react-is 19.3.1, lucide-react 1.92.0, playwright 1.66.0 …). The code fixes stay too, because they are valid under 8.71.2 as well. The `typescript-eslint` 8.76 and `eslint-plugin-boundaries` 7.4 bumps wait for an owner-approved PR.

## Results

- First pass (8.76.0): `yarn verify` passed from `generate` to `build`. `yarn test:integration:vereino --filter TEST-OE02`: 1 passed.
- After the pin: `yarn guard`: "No blocking findings". `yarn why typescript-eslint` and `@typescript-eslint/types`: one version each (8.71.2). `yarn verify`: passed (rerun after the pin).
- `yarn lessons:check`: valid.

## Open / next

- CI reruns on the push, and the merge train takes the PR from there. Raising `typescript-eslint` to 8.76 or later and `eslint-plugin-boundaries` to 7.4 or later needs the owner to approve the new packages `@isaacs/nonrecursive-glob-match`, `@boundaries/config` and `@boundaries/policies`.
