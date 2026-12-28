# PR #2060: development dependencies (non-major) — gate fails at lint

- **Date:** 2026-12-28
- **Agent / tool:** Claude Code (Opus 5.5), om-auto-fix-pr through a Cezar run (`vereino-pr`)
- **Trigger:** Renovate PR #2060, required check `gate` failed
- **Spec / issue / branch:** none (dependency update); `renovate/development-dependencies-(non-major)` (worked on a
  detached HEAD, pushed with `HEAD:<branch>`)
- **Status:** completed

## Goal

Make the required `gate` check of the Renovate dev-dependency PR pass without merging it.

## Steps

1. Duplicate guard: no other queued or running run for #2060. Not a fork head. Claimed the PR (assignee,
   `in-progress`, comment).
2. Merged `origin/main` into the PR head: already up to date.
3. Cause: the lockfile refresh moved `typescript-eslint` (range `^8.71.2`) from 8.71.2 to 8.77.0. Its rules now flag 15
   spots in code that main already has, so `yarn lint` failed (CI showed only the first, in `@vereino/ui`, because the
   app workspace waits on it).
4. Fixed every finding in code instead of pinning the old version:
   - `consistent-type-imports`: `import type * as React` in `packages/ui/src/member/member-not-found.tsx`,
     `payments/components/ChargeCards.tsx`, `payments/components/cash-custody/HandoverCards.tsx`.
   - `no-deprecated` (zod 4 `message` option): `{ error: … }` in `training/api/inspection/route.ts`,
     `training/api/plan/route.ts`, `training/lib/plan.ts` — the form the rest of the repository already uses.
   - `no-unnecessary-type-assertion`: dropped seven `as PersonWithCallUp[]` casts in
     `.ai/qa/tests/activities/TEST-SQ02-guardians-see-call-up.spec.ts`.
   - `no-unsafe-class-instance-assignment` (new rule): `{} as unknown as EntityManager` in
     `communication/services/__tests__/thread-scopes.test.ts`.
   - The `no-unsafe-assignment` findings in `foundation/services/enterprise-build.ts` were local only (no
     `.mercato/generated` before `yarn generate`) and disappear after it, as in CI.
5. `member-not-found.tsx` then reported lines 1–5 uncovered in the `@vereino/ui` coverage: with a type-only import as
   the first import the transpiled source map leaves the header unmapped. Putting the value import first (as every
   other `@vereino/ui` file with `import type * as React` does) restores 100 %.

6. Guard (second pass, owner asked the run to proceed without questions): `guard-approved` is owner-only, so instead
   the lockfile keeps `eslint-plugin-boundaries` at 7.2.0 and `typescript-eslint` (with its `minimatch` 11 →
   `@isaacs/nonrecursive-glob-match` subtree) at main's 8.71.2: their entries were restored from `origin/main`'s
   `yarn.lock` and `yarn install` pruned the rest. Both ranges in `package.json` are unchanged, so the next lock
   maintenance offers them again, where they need the owner's `guard-approved`. The lint fixes above stay: they are
   valid under 8.71.2 too and make the code ready for 8.77. The PR still bumps Storybook 10.6.11, Vite 8.4.5
   (rolldown) and Playwright 1.66.1.

## Commands and results

- `yarn lint`: first `1 error` in `@vereino/ui`, then 15 errors in `@vereino/app`; after the fixes exit 0.
- `yarn verify`: failed at `test` (`member-not-found.tsx | 82.14 | … | 1-5`); after the import order fix
  `yarn workspace @vereino/ui test` 100 % and `yarn verify --from test`: test, test:scripts, build pass.
- `yarn test:integration:vereino --filter TEST-SQ02`: 1 passed (2.2 min).
- `yarn format:check`: 0 unformatted.
- `yarn guard`: **Blocked (3)**, all `new-lock-package` from the Renovate bump itself (eslint-plugin-boundaries
  7.2.0 → 7.4.5): `@boundaries/config`, `@boundaries/policies`, `@isaacs/nonrecursive-glob-match`. CI runs the guard
  after `yarn verify` in the `gate` job. After step 6: `yarn guard` → `No blocking findings.`;
  `yarn install --immutable` exit 0; full `yarn verify` → all 28 steps passed.

## Decisions

- Fix the code rather than pin `typescript-eslint`: the findings are real, small and behavior-neutral; zod 4 treats
  `error` and the deprecated `message` the same.
- No Ask First item: no new dependency beyond the Renovate bump, no migration, no contract change.

## Open problems / next steps

- `eslint-plugin-boundaries` 7.4.5 and `typescript-eslint` 8.77 are deferred: they add `@boundaries/config`,
  `@boundaries/policies` and `@isaacs/nonrecursive-glob-match`, which need the owner's `guard-approved` in a later
  Renovate PR. This run never touched the label.
- CI on the pushed head; the merge stays with the merge train.
