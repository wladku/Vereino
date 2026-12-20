# Run: #1822 public checks tolerate overlay-removed modules, register operator_crm, isolation inventory path, page catch-all order

- **Trigger:** cezar `vereino-issue` run `f3e3633e-6bb4-47ed-86c0-64ebb3d0c471`, issue labelled `cezar` (2026-12-20).
- **Issue:** #1822 (owner decision of 2026-12-20 recorded in the issue: the four public-side changes are approved; no
  migration, dependency or route).
- **Branch:** `chore/issue-1822-public-checks-overlay-modules`.

## Steps

1. Duplicate guard: no other queued or running run for #1822. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Point 0 (checks tolerate overlay-removed modules): already done by #1819 (`83bc447a9`, merged 2026-12-20 before the
   issue was filed). `scripts/enterprise-overlay.mjs` step 4a removes the shadowed module's id from
   `vereino-modules.json` (read by `contracts:check`, `route-isolation:check` and the other module checks), its QA tests,
   its isolation inventory and seed, and its glossary stays entries; the `web_push` allow-list test no longer reads the
   public `pilot_register` folder. Its unit tests (`enterprise-overlay.test.mjs`, `dropModuleCompanions`) cover it. The
   public `pilot_register` module stays. No further change needed.
3. Point 1: `packages/app/src/modules.ts` registers `operator_crm` from `@vereino/enterprise` inside the
   `enterprise-switch` block. The CI fixture package gets a stub module `operator_crm` (index + empty catalogs, as the
   other stubs), so the `enterprise-overlay` job's `yarn generate` resolves it. Test: `enterprise-switch.test.mjs`
   checks the real `modules.ts` registers it once in the block and that the fixture ships every registered id.
4. Point 2: `route-isolation:check --modules-root` now reads a platform inventory file's routes from the app's installed
   packages (`listPlatformRoutes({ appRoot })` with the CLI's app root, default `APP_ROOT`), not from the package root.
   Test: a `--modules-root` package with `tiny.json` (`"platform": "@acme/core"`) resolves against the app root.
5. Point 3: new pure `backendPageGate` in `foundation/lib/tenant-deny.ts` (bound in `services/tenant-deny.ts`, exported
   from `@/modules/foundation`) fixes the order: sign in, then the tenant prefix deny, then roles and features. The
   backend page catch-all uses it. Unit tests cover the order (refused caller gets `not_found` without the role and
   feature checks running; no session goes to sign in first; pages without `requireAuth` run only the deny).
   Superadmin and operator are unaffected: an entry that allows them answers as before.

## Decisions

- Point 0 kept the "overlay rewrites the companion files" approach of #1819 instead of teaching each check a removed-id
  list: it already makes every check (and any future one reading `vereino-modules.json`) skip the removed module.
- Point 3 is a pure function so the order is unit-testable; the page catch-all cannot be loaded in a Node probe without
  a Next.js request context.

## Checks

- `node --test scripts/__tests__/enterprise-switch.test.mjs`: 10 pass.
- `node --test scripts/__tests__/check-route-isolation.test.mjs`: 17 pass.
- `jest src/modules/foundation/lib/__tests__/tenant-deny.test.ts`: 50 pass.
- `yarn generate`, `yarn typecheck`: green.
- `yarn test:integration:vereino --filter E02-S01` (Access denied and normal rendering through the page catch-all):
  4 passed (3.0m).
- `yarn verify`: first run failed at `format:check` (`check-route-isolation.test.mjs is not formatted`); after
  `yarn format`, `yarn verify --from format:check` green (all steps pass, build included).
- `yarn guard`: no blocking findings.

## Open problems / next steps

- The private Enterprise repository must ship `operator_crm` before an overlay image of both `main` branches builds
  without `ENTERPRISE_SKIP_MISSING_MODULES` (the `enterprise-switch.mjs` check names it otherwise).
