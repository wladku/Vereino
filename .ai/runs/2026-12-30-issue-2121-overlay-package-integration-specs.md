# Run — #2121 run the integration specs an overlaid package ships

- **Trigger:** cezar `vereino-issue` run (issue labelled `cezar`), skill `om-auto-fix-issue`.
- **Issue:** #2121 (owner approval 2026-12-30, in chat, recorded on the issue).
- **Spec:** `.ai/specs/2026-11-23-vereino-enterprise-package.md` (ENT-TEST-06 added to Integration Coverage).
- **Branch:** `feat/issue-2121-run-overlay-package-integration-specs`.

## Goal

The app's integration discovery scans only `packages/app`, so Playwright specs the overlaid `@vereino/enterprise`
package ships under `.ai/qa/tests/<module id>/` never ran.

## Decision

Copy, not a wider discovery: the overlay step (`scripts/enterprise-overlay.mjs`, new step 4b `copyPackageQaTests`)
copies `packages/enterprise/.ai/qa/tests/<id>/` to `packages/app/.ai/qa/tests/<id>/` for every module folder under
`packages/enterprise/src/modules/`. Reasons: the discovery is the platform's `discoverIntegrationSpecFiles` (read-only,
called from the Playwright config with the app's tests root); a second root would need config changes and the
shard/scope plans (`vereino-shard-plan.mjs`, `ci-scope.mjs`) that key on app-relative paths. A copy sits next to the
app's specs, so `../_fixtures/…` imports resolve unchanged. The copy runs after step 4a (drop of shadowed public
modules and their QA folders) and replaces any app folder of that id, so the package's specs win. The package's
`_fixtures` are not copied (they are read in place through `VEREINO_ISOLATION_MODULES_ROOT`, #1568); only folders named
like a package module are copied, so the script names no module.

## Steps

1. Duplicate guard (no other run), claimed the issue.
2. `copyPackageQaTests` + log line in `overlay()`; unit tests (copy, stale replace, non-module/`_fixtures` skipped,
   no-op cases, `main` ordering against step 4a). 100 % line/branch/function coverage of the script.
3. Fixture stub spec `packages/app/.ai/qa/fixtures/enterprise-overlay/.ai/qa/tests/enterprise_demo/ENT-TEST-06-package-spec.spec.ts`
   (imports `../_fixtures/club`; anonymous `GET /api/enterprise_demo/state` answers 401); fixture README note.
4. CI job `enterprise-overlay`: new step `yarn test:integration:vereino --filter enterprise_demo --no-build`.
5. Spec coverage row ENT-TEST-06 + changelog file.
6. Local reproduction of the `enterprise-overlay` job in a throwaway `git worktree` under `$HOME/tmp` (install, copy
   fixture, `enterprise-overlay.mjs --ci`, `yarn generate`, `yarn test:integration:vereino --filter enterprise_demo`).
   First run failed:
   `Error: Cannot find module '…/packages/app/.ai/qa/fixtures/enterprise-overlay/.ai/qa/tests/_fixtures/club' imported from …/fixtures/enterprise-overlay/.ai/qa/tests/enterprise_demo/ENT-TEST-06-package-spec.spec.ts`.
   Cause: Playwright matches a relative `testMatch` path anywhere below `testDir`, so the fixture's original matched
   too. Fix: `.ai/qa/fixtures` joins `IGNORED_ROOTS` in `packages/app/.ai/qa/tests/playwright.config.ts`; lesson
   `playwright-relative-testmatch-matches-nested-copies`. Rerun: `1 passed`.

## Files

- `scripts/enterprise-overlay.mjs`, `packages/app/scripts/__tests__/enterprise-overlay.test.mjs`
- `packages/app/.ai/qa/fixtures/enterprise-overlay/.ai/qa/tests/enterprise_demo/ENT-TEST-06-package-spec.spec.ts`,
  `packages/app/.ai/qa/fixtures/enterprise-overlay/README.md`
- `.github/workflows/ci.yml`, `packages/app/.ai/qa/tests/playwright.config.ts`
- `.ai/lessons/playwright-relative-testmatch-matches-nested-copies.md`
- `.ai/specs/2026-11-23-vereino-enterprise-package.md`,
  `.ai/specs/changelog/2026-11-23-vereino-enterprise-package/2026-12-30-issue-2121-package-integration-specs.md`

## Commands and results

- `node --test --experimental-test-coverage … scripts/__tests__/enterprise-overlay.test.mjs`: 22/22 pass, 100 %.
- Local overlay job reproduction: ENT-TEST-06 `1 passed (3.4m)` after the config fix (first run failed as above);
  the overlay logged `copied the Enterprise package's integration specs to packages/app/.ai/qa/tests/{enterprise_demo}`.
- Public discovery unchanged: 1052 specs, none under `.ai/qa/fixtures`.
- `yarn verify`: first run failed at `format:check` (the new unit tests, fixed with `yarn format`); `yarn verify --from
  format:check`: all 21 steps passed; `yarn typecheck:qa` after the config change: pass.

## Open problems / next steps

None known.
