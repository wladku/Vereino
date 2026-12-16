# Run log: the mercato CLI resolves `@/` imports of the overlaid Enterprise package (#1629)

- **Trigger**: cezar run `42c1baa3-5cbd-4cf0-9712-ebdd3888cc03` (`om-auto-fix-issue`), issue #1629 labelled `cezar` by the owner.
- **Issue**: #1629, opened by the owner (maintainer); the change is the one the issue names, so no Ask First item is open
  (no module, dependency, migration or breaking contract; the new yarn script and the `smoke` mode are additive).
- **Branch**: `feat/issue-1629-overlay-mercato-cli-resolves`.
- **Routes**: `debugging` + `integration` (CLI / overlay tooling), `spec-pr` (delivery). No spec: tooling fix (`direct`).

## Steps

1. Duplicate guard (no other run of #1629), claim (assignee, `in-progress`, claim comment).
2. Reproduced in the overlay shape (fixture copied to `packages/enterprise`, `node scripts/enterprise-overlay.mjs --ci`,
   `yarn generate`, throwaway PostgreSQL on a random port). The fixture's only `@/modules/foundation` import was in a
   route file, which only Next loads, so `auth sync-role-acls` passed even without the fix. With the import in the
   CLI-loaded `enterprise_demo/setup.ts`: `Cannot find package '@/modules' imported from …/packages/enterprise/src/modules/enterprise_demo/setup.ts`.
3. Resolving `@/` as the issue proposed was not enough: next failure
   `Cannot find module '…/packages/app/src/modules/foundation/api/errors' imported from …/foundation/index.ts`
   (extensionless relative import), then `TypeScript parameter property is not supported in strip-only mode`.
4. Fix in `packages/app/scripts/vereino-cli-module-hooks.mjs`, for importers in `packages/enterprise/` and the
   `packages/app/src/` files they reach (never inside `node_modules`):
   - `@/.mercato/*` → app root, other `@/*` → `packages/app/src/`, completed with `.ts`, `.tsx`, `.js`, `.mjs`, `/index.*`;
   - a relative specifier Node cannot load (`ERR_MODULE_NOT_FOUND`, `ERR_UNSUPPORTED_DIR_IMPORT`) retried with the same completion;
   - the load hook compiles every `.ts` file of those roots with esbuild (as it already did for decorated files, #1568).
5. `smoke` mode of `packages/app/scripts/vereino-ephemeral.mjs` (`yarn test:cli-smoke:vereino [--no-build]`):
   `yarn initialize`, [`yarn build`], `yarn mercato auth sync-role-acls`, `yarn start` until `/login` and sign-in answer, stop.
   CI job `enterprise-overlay` runs it with `--no-build` after ENT-TEST-03 built the overlay app; the job's path
   triggers (`scripts/ci-heavy-jobs.mjs`) now include the CLI hook scripts, `mercato-cli.mjs` and `vereino-ephemeral.mjs`.
6. Updated lesson `overlay-package-entities-load-through-cli-hooks` and the existing upstream draft
   `.ai/upstream/2026-12-13-cli-db-source-workspace-packages.md` (point 5: tsconfig paths and extensionless imports).

## Decisions

- The `@/` resolution also applies to `packages/app/src/` importers, not only `packages/enterprise/`: once Enterprise
  enters foundation, foundation's own files are loaded natively too. In the public shape no CLI command loads an app
  source natively (probe below), so nothing changes there.
- Compile every overlay-source `.ts` with esbuild instead of Node type stripping: strip-only refuses parameter properties
  and keeps type-only named imports, which the app code uses freely (`isolatedModules` allows them).
- The smoke is a mode of the existing ephemeral runner, not a new script: it reuses its database, key store, env, port
  and readiness probe, and a private overlay CI calls the same `yarn test:cli-smoke:vereino`.

## Commands and results

- Overlay shape, fixed hook: `NEXT_PUBLIC_VEREINO_ENTERPRISE=true yarn test:cli-smoke:vereino` (with build) →
  `[ephemeral] smoke passed: the CLI commands ran and the server answered`, exit 0.
- Overlay shape, hook of `main`: `yarn test:cli-smoke:vereino --no-build` → `Cannot find package '@/modules' imported
  from …/enterprise_demo/setup.ts`, `[internal] yarn mercato auth sync-role-acls failed`.
- Public shape (overlay removed, `yarn install --immutable`, `yarn generate`): a preloaded probe hook logging every
  resolve/load from `packages/app/src/` saw 0 events in `yarn mercato auth sync-role-acls` and
  `yarn mercato configs restore-defaults` (both exit 0); `yarn db:migrate` exit 0.
- `node --test` of `vereino-cli-module-hooks`, `vereino-ephemeral`, `vereino-cli-db-overlay`: 82 pass, 0 fail; coverage
  of both changed scripts 100 % lines/branches/functions. `ci-heavy-jobs.test.mjs`: 16 pass.
- `yarn verify`: first full run failed at `format:check` (`vereino-cli-module-hooks.mjs` and its test not formatted); after `yarn format` a full run passed all 27 steps. `yarn guard`: no blocking findings (1 warning: `.github/workflows/ci.yml` changed).

## Files changed

- `packages/app/scripts/vereino-cli-module-hooks.mjs`, `packages/app/scripts/vereino-ephemeral.mjs` and their tests
- `packages/app/.ai/qa/fixtures/enterprise-overlay/src/modules/enterprise_demo/setup.ts`
- `package.json`, `packages/app/package.json` (script `test:cli-smoke:vereino`)
- `.github/workflows/ci.yml`, `scripts/ci-heavy-jobs.mjs`, `packages/app/scripts/__tests__/ci-heavy-jobs.test.mjs`
- `.ai/lessons/overlay-package-entities-load-through-cli-hooks.md`, `.ai/upstream/2026-12-13-cli-db-source-workspace-packages.md`

## Open problems / next steps

- The private Enterprise CI can add `yarn test:cli-smoke:vereino` after its overlay build.
- The upstream draft is still a draft for the owner to publish.
