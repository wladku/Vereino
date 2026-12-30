# Run: #2123 register the `venue_partner` module id with an overlay fixture stub

- **Trigger:** cezar `vereino-issue` run `47e53275-3fc0-44e5-9301-9e05e782389b`, issue labelled `cezar` (2026-12-30).
- **Issue:** #2123. Approval recorded in the issue: owner decision of 2026-12-30, approved for building in chat;
  additive and inert without a consumer. No migration, dependency, route or new public module.
- **Branch:** `feat/issue-2123-register-venue-partner-module`.

## Steps

1. Duplicate guard: no other queued or running run for #2123. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. `packages/app/src/modules.ts` registers `venue_partner` from `@vereino/enterprise` inside the `enterprise-switch`
   block, after `municipality_view` (same shape as #1892). The public build evaluates the switch to `false`, so it
   registers nothing new.
3. The CI fixture package `packages/app/.ai/qa/fixtures/enterprise-overlay` gets an id-only stub module
   `venue_partner` (`index.ts` with `metadata`, empty `en`/`pl` catalogs), and lists it in `ENTERPRISE_MODULE_IDS`,
   the `package.json` description and the README.
4. Test in `packages/app/scripts/__tests__/enterprise-switch.test.mjs`: the real `modules.ts` registers the id once in
   the block, the fixture has the module, and a package without it follows the #1729 rules (the default check exits 1
   naming it and leaves `modules.ts` alone; `--skip-missing` drops only its line).

## Decisions

- Followed the #1892 pattern exactly (stub = metadata and empty catalogs, no entities, routes, pages or features).
- The `enterprise-overlay` CI job (full overlay install, generate, build and migrations) is not reproduced locally;
  `node scripts/enterprise-switch.mjs --enterprise-dir packages/app/.ai/qa/fixtures/enterprise-overlay` confirms the
  fixture covers every registered id, and the CI job runs on the PR (the fixture folder is a heavy-job path).
- No integration test: no route, command, subscriber or page changes.

## Checks

- `node --test scripts/__tests__/enterprise-switch.test.mjs` (in `packages/app`): 12 pass.
- `node scripts/enterprise-switch.mjs --enterprise-dir packages/app/.ai/qa/fixtures/enterprise-overlay`: "Every
  Enterprise module packages/app/src/modules.ts registers is in the package." (exit 0).
- `yarn forbidden-packages:check`: no forbidden package, no public reference outside an enterprise switch (exit 0).
- `yarn verify`: all 28 steps passed (build included).
- `yarn guard`: no blocking findings.

## Open problems / next steps

- The private Enterprise repository must ship `venue_partner` before an overlay image of both `main` branches builds
  without `ENTERPRISE_SKIP_MISSING_MODULES` (the `enterprise-switch.mjs` check names it otherwise).
