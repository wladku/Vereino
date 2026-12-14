# Run: issue #1598 — register `skills` in the Enterprise switch

- **Trigger:** Cezar queue (`cezar` label), skill `om-auto-fix-issue`, run `c10c5b65`. Owner-authored issue (wladku,
  2026-12-14, "Owner decision 2026-12-14"); the `modules.ts` change it asks for is the owner's request, so the Ask First
  item is approved.
- **Spec:** `.ai/specs/2026-11-23-vereino-enterprise-package.md` (DD-E03 switch block, DD-E11 public fixture);
  changelog file `2026-12-14-issue-1598-skills-id.md`. Same pattern as #1567 (PR #1569).
- **Branch / worktree:** `feat/issue-1598-register-skills-module-id`, Cezar worktree `c10c5b65-…`.

## Steps

1. Duplicate guard (`/api/v1/runs`): only this run for #1598. Claimed #1598 (assignee, `in-progress`, `🤖` claim
   comment naming the run). Checked that no installed platform or Vereino module already uses the id `skills`.
2. `packages/app/src/modules.ts`: one more `enabledModules.push({ id: 'skills', from: '@vereino/enterprise' })` inside
   the existing `NEXT_PUBLIC_VEREINO_ENTERPRISE` condition between the `enterprise-switch` markers; no `overrides`.
3. Fixture `packages/app/.ai/qa/fixtures/enterprise-overlay/`: stub module `skills` (`index.ts` with `metadata`, empty
   `i18n/en.json` and `i18n/pl.json`); `ENTERPRISE_MODULE_IDS`, README and package description list it.
4. Ran the `enterprise-overlay` CI job's steps locally in the overlay shape, then restored the public shape (removed
   `packages/enterprise`, the `packages/node_modules` link and the CI trust file, reverted `packages/app/package.json`
   and `yarn.lock`, `yarn install --immutable`, `yarn generate` without the switch: registry names no `skills`).

## Decisions

- Empty catalogs, as for the #1567 stubs: the stub shows no text, and identical empty key sets pass `contracts:check`.
- No change to `enterprise-build.ts`: the boot check derives the expected ids from every `@vereino/enterprise` entry.

## Commands and results

- `node scripts/enterprise-overlay.mjs --ci`, then with `NEXT_PUBLIC_VEREINO_ENTERPRISE=true`: `yarn generate`
  (registry names `skills`), `yarn typecheck` exit 0, `yarn licenses:check` ok, `yarn forbidden-packages:check
  --overlay` ok, `contracts:check --modules-root` "4 Vereino module(s), 0 error code(s), 0 problem(s)",
  `route-isolation:check --modules-root` 0 problems, `i18n:check-hardcoded --strict --modules-root` "10 files passed".
- `yarn test:integration:vereino --filter ENT-TEST-03` (overlay production build): 1 passed (1.9m).
- Public shape: `yarn verify`: all 27 step(s) passed.

## Files changed

- `packages/app/src/modules.ts`
- `packages/app/.ai/qa/fixtures/enterprise-overlay/{README.md,package.json,src/index.ts}`
- `packages/app/.ai/qa/fixtures/enterprise-overlay/src/modules/skills/{index.ts,i18n/en.json,i18n/pl.json}`
- `.ai/specs/changelog/2026-11-23-vereino-enterprise-package/2026-12-14-issue-1598-skills-id.md`
- this run log

## Open problems / next steps

- None in this repository. The private package ships the real `skills` module; a sibling issue for another id waits
  until it has landed (owner rule on #1598).
