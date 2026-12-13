# Run: issue #1567 — register `equipment` and `grant_settlement` in the Enterprise switch

- **Trigger:** Cezar queue (`cezar` label), skill `om-auto-fix-issue`, run `4253f702`. Owner-authored issue (wladku,
  2026-12-13); the `modules.ts` change it asks for is the owner's request, so the Ask First item is approved.
- **Spec:** `.ai/specs/2026-11-23-vereino-enterprise-package.md` (DD-E03 switch block, DD-E11 public fixture);
  changelog file `2026-12-13-issue-1567-equipment-grant-settlement-ids.md`. Sibling #1568 (migrations, isolation seeds).
- **Branch / worktree:** `feat/issue-1567-register-equipment-grant-settlement`, Cezar worktree `4253f702-…`.

## Steps

1. Duplicate guard (`/api/v1/runs`): no other queued or running run for #1567. Claimed #1567 (assignee,
   `in-progress`, `🤖` claim comment naming the run).
2. `packages/app/src/modules.ts`: two more `enabledModules.push({ id, from: '@vereino/enterprise' })` lines inside the
   existing `NEXT_PUBLIC_VEREINO_ENTERPRISE` condition between the `enterprise-switch` markers; no `overrides`.
3. Fixture `packages/app/.ai/qa/fixtures/enterprise-overlay/`: stub modules `equipment` and `grant_settlement`
   (`index.ts` with `metadata`, empty `i18n/en.json` and `i18n/pl.json`, because `contracts:check --modules-root`
   requires both catalogs per module); `ENTERPRISE_MODULE_IDS`, README and package description list them.
4. Ran the `enterprise-overlay` CI job's steps locally in the overlay shape, then restored the public shape (removed
   `packages/enterprise`, the `packages/node_modules` link and the CI trust file, reverted `packages/app/package.json`
   and `yarn.lock`, `yarn install --immutable`, `yarn generate` without the switch).

## Decisions

- Empty catalogs rather than a placeholder key: the stubs show no text, and identical empty key sets pass
  `contracts:check`. The private package ships the real modules; nothing else in the public repository names them.
- No change to `enterprise-build.ts` or its tests: the boot check already derives the expected ids from every
  `@vereino/enterprise` entry of `enabledModules`.

## Commands and results

- `node scripts/enterprise-overlay.mjs --ci`: lockfile check passed (only the Enterprise workspace entry added).
- With `NEXT_PUBLIC_VEREINO_ENTERPRISE=true`: `yarn generate` (registry names both ids), `yarn typecheck` exit 0,
  `yarn licenses:check` ok, `yarn forbidden-packages:check --overlay` ok, `contracts:check --modules-root` "3 Vereino
  module(s) … 0 problem(s)", `route-isolation:check --modules-root` 0 problems, `i18n:check-hardcoded --strict
  --modules-root` "9 files passed".
- `yarn test:integration:vereino --filter ENT-TEST-03` (overlay production build): 1 passed (1.9m).
- Public shape: `yarn verify`: all 27 step(s) passed.

## Files changed

- `packages/app/src/modules.ts`
- `packages/app/.ai/qa/fixtures/enterprise-overlay/{README.md,package.json,src/index.ts}`
- `packages/app/.ai/qa/fixtures/enterprise-overlay/src/modules/{equipment,grant_settlement}/{index.ts,i18n/en.json,i18n/pl.json}`
- `.ai/specs/changelog/2026-11-23-vereino-enterprise-package/2026-12-13-issue-1567-equipment-grant-settlement-ids.md`
- this run log

## Open problems / next steps

- After the overlay run, the git index held a stray symlink entry for `packages/node_modules` (the link the overlay
  script creates); unstaged before committing. Nothing else.
- #1568 adds migrations and isolation seeds for package modules.
