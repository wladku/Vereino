# Run: #1892 register the `municipality_view` module id with an overlay fixture stub

- **Trigger:** cezar `vereino-issue` run `5ce0826f-4ba7-4e44-abd2-eb18dbc322cb`, issue labelled `cezar` (2026-12-22).
- **Issue:** #1892 (epic #1840, D-070). Approval recorded in the issue: the owner approved this generic change on
  2026-12-21 and asked for the story on 2026-12-22; additive and inert without a consumer. No migration, dependency,
  route or new public module.
- **Branch:** `feat/issue-1892-register-municipality-view-module`.

## Steps

1. Duplicate guard: no other queued or running run for #1892. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. `packages/app/src/modules.ts` registers `municipality_view` from `@vereino/enterprise` inside the `enterprise-switch`
   block, after `operator_crm` (same shape as #1822). The public build evaluates the switch to `false`, so it registers
   nothing new.
3. The CI fixture package `packages/app/.ai/qa/fixtures/enterprise-overlay` gets an id-only stub module
   `municipality_view` (`index.ts` with `metadata`, empty `en`/`pl` catalogs), and lists it in `ENTERPRISE_MODULE_IDS`,
   the `package.json` description and the README.
4. Test in `packages/app/scripts/__tests__/enterprise-switch.test.mjs`: the real `modules.ts` registers the id once in
   the block, the fixture has the module, and a package without it follows the #1729 rules (the default check exits 1
   naming it and leaves `modules.ts` alone; `--skip-missing` drops only its line).

## Decisions

- Followed the #1822 pattern exactly (stub = metadata and empty catalogs, no entities, routes, pages or features).
- The `enterprise-overlay` CI job (full overlay install, generate, build and migrations against a Postgres service) is
  not reproduced locally; `node scripts/enterprise-switch.mjs --enterprise-dir packages/app/.ai/qa/fixtures/enterprise-overlay`
  confirms the fixture covers every registered id, and the CI job runs on the PR (the fixture folder is one of its heavy-job paths in `scripts/ci-heavy-jobs.mjs`).
- No integration test: no route, command, subscriber or page changes.

## Checks

- `node --test scripts/__tests__/enterprise-switch.test.mjs`: 11 pass.
- `node scripts/enterprise-switch.mjs --enterprise-dir packages/app/.ai/qa/fixtures/enterprise-overlay`: "Every
  Enterprise module packages/app/src/modules.ts registers is in the package." (exit 0).
- `yarn verify`: all 28 steps passed (build included).
- `yarn guard`: no blocking findings.

## Open problems / next steps

- The private Enterprise repository must ship `municipality_view` before an overlay image of both `main` branches builds
  without `ENTERPRISE_SKIP_MISSING_MODULES` (the `enterprise-switch.mjs` check names it otherwise).
