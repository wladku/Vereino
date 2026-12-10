# Run: fix the CLI's generated bootstrap registry on the deployed image (#1374)

- **Trigger**: cezar run `76ab9d89-7188-4cf7-9b36-6ec676183625` (workflow `vereino-issue`, `om-auto-fix-issue`), issue #1374 (owner, `bug`, `priority-high`, `risk-medium`).
- **Branch**: `fix/issue-1374-cli-registry-tsx`; worktree `.ai/cezar/worktrees/76ab9d89-…`.
- **Spec**: none (bug fix, `direct` route).

## Goal

Every `yarn mercato …` run on the staging image logged `Failed to load generated registry, continuing without its entries` for `bootstrap-registrations.generated.ts` (`Unknown file extension ".tsx"` for `packages/ui/src/admin/audience-picker.tsx`). Find the import path, make the CLI load the full registry, add a CI check, and name the missing entries and affected commands.

## Steps

1. Duplicate guard (`/api/v1/runs`): this run is the only one for 1374. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read `@open-mercato/shared/dist/lib/bootstrap/dynamicLoader.js` (0.10.1): each generated registry is bundled with esbuild, relative imports inlined, bare packages external; `bootstrap-registrations.generated.ts` goes through `loadOptionalGeneratedModule`, which logs and returns an empty fallback on any error.
3. Compiled the registry the same way (`compileAppSourceFile`) and listed the bundle's external imports: 234 imports of `@vereino/ui`, `next/navigation.js`, `@open-mercato/ui/**`, React… The registry imports `frontend-routes.generated.ts` and `backend-route-shards.generated.ts`, whose lazy `import()` of the app's own pages (`../../src/modules/<id>/frontend|backend/**`) esbuild inlines; the pages' externals are hoisted to the bundle's top, so Node loads them eagerly.
4. Reproduced locally: `bootstrapFromAppRoot()` logs the same ERROR (locally the first failure is `Cannot find module …/node_modules/next/navigation` imported from `@open-mercato/ui/dist/backend/DataTable.js`; on the image the `.tsx` of `@vereino/ui`'s barrel). Fixing only `@vereino/ui` would therefore not be enough.
5. Fix: Node module hooks (`module.registerHooks`, Node ≥ 22.15; the repo needs ≥ 24) installed by the CLI launcher `packages/app/scripts/mercato-cli.mjs`:
   - resolve: a bare extensionless subpath that Node cannot find is retried with `.js` (what the bundler and Next resolve it to);
   - load: `.tsx` files are compiled with the platform's esbuild (`transformSync`, automatic JSX runtime), loaded lazily on the first `.tsx`;
   - `NODE_OPTIONS=--import=<register file>` carries them to the worker and scheduler that `mercato server start` spawns with `node <mercato bin>`.
   Nothing Node already loads changes: the hooks only act where Node fails.
6. Verified with the real loader: before, `getNotificationDeliveryStrategies()` = `[]` and `getNotificationChannels()` = 0 after bootstrap; after, `in_app,email` and 3 channels, and no ERROR line.
7. CI check: `scripts/image-smoke.sh` runs `yarn mercato foundation club-jobs status` in the built image (without egress) and fails on "Failed to load generated registry" / "Failed to load the app-level DI module"; the worker's log is checked for the same.
8. Lesson `cli-bootstrap-registry-loads-app-pages`.

## Decisions

- **Hooks in the launcher, not a compiled `@vereino/ui`**: the bundle also reaches `@open-mercato/ui` dist files importing `next/navigation` without an extension, so a compiled `@vereino/ui` alone would leave the registry broken. The generator and the loader are upstream (read-only); the launcher is the one Vereino-owned seam every `yarn mercato` process passes.
- **No pre-seeded esbuild cache**: writing the loader's `.mjs` + `.cache.json` ourselves would depend on its private cache format (version 5).
- **`yarn dev` left as is**: the dev runtime (`dev-spawn-utils.mjs`, platform scaffold) spawns `node …/cli/bin/mercato` directly, so local `yarn dev` processes still miss the registry; follow-up suggested in the PR.

## Missing entries (before the fix) and affected commands

`bootstrap-registrations.generated.ts` registers: backend route manifests, frontend route manifests, notification delivery strategies (`in_app`, `email`), notification channels (3), attachment access resolvers (none in this app). Every CLI process ran without them, including the Railway worker (`yarn mercato queue worker --all`): the notifications `deliver-notification` subscriber found no strategies, so notifications created anywhere were not delivered by e-mail (nor recomputed per channel) when the worker handled them. Operator commands (`club_core create-club`, `offboard-club`, `delete-club`, `seed-pilot`, …) ran without them too; their own work (rows, commands) did not depend on these registries, but any notification they emit is delivered by the worker, which had the same gap.

## Files changed

- `packages/app/scripts/vereino-cli-module-hooks.mjs` (new), `packages/app/scripts/vereino-cli-module-hooks-register.mjs` (new), `packages/app/scripts/mercato-cli.mjs`
- `packages/app/scripts/__tests__/vereino-cli-module-hooks.test.mjs` (new)
- `scripts/image-smoke.sh`
- `.ai/lessons/cli-bootstrap-registry-loads-app-pages.md` (new), this log

## Commands and results

- `node --test --experimental-test-coverage --test-coverage-include="scripts/vereino-cli-*.mjs" scripts/__tests__/vereino-cli-module-hooks.test.mjs` → 13 pass, 100 % lines/branches/functions for both files.
- `bootstrapFromAppRoot` probe without / with `--import ./scripts/vereino-cli-module-hooks-register.mjs` → ERROR + `strategies= channels=0` / no ERROR + `strategies=in_app,email channels=3`.
- `scripts/image-smoke.sh`, `yarn verify`, `yarn guard`: see the PR body (results recorded there).

## Open problems / next steps

- `yarn dev` (dev runtime) processes do not get the hooks (see Decisions).
- Upstream: the CLI bundling of route manifests inlines app pages; report to Open Mercato that `bootstrap-registrations` should not reach page modules in the CLI runtime.
