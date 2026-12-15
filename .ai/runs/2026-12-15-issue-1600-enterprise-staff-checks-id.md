# Run: issue #1600 — register `staff_checks` in the Enterprise switch

- **Trigger:** Cezar queue (`cezar` label), skill `om-auto-fix-issue`, run `e5712ff6`. Owner-authored issue (wladku);
  the owner's comment of 2026-12-15 records that both hold conditions are met (#1598 merged as PR #1602, its private
  module landed) and approves building it, so the Ask First item is approved.
- **Spec:** `.ai/specs/2026-11-23-vereino-enterprise-package.md` (DD-E03 switch block, DD-E11 public fixture);
  changelog file `2026-12-15-issue-1600-staff-checks-id.md`. Same pattern as #1567 (PR #1569) and #1598 (PR #1602).
- **Branch / worktree:** `feat/issue-1600-register-staff-checks-module-id`, Cezar worktree `e5712ff6-…`.

## Steps

1. Duplicate guard (`/api/v1/runs`): only this run for #1600. Claimed #1600 (assignee, `in-progress`, `🤖` claim
   comment naming the run). Checked that no installed platform or Vereino module already uses the id `staff_checks`.
2. `packages/app/src/modules.ts`: one more `enabledModules.push({ id: 'staff_checks', from: '@vereino/enterprise' })`
   inside the existing `NEXT_PUBLIC_VEREINO_ENTERPRISE` condition between the `enterprise-switch` markers; no
   `overrides`.
3. Fixture `packages/app/.ai/qa/fixtures/enterprise-overlay/`: stub module `staff_checks` (`index.ts` with `metadata`,
   empty `i18n/en.json` and `i18n/pl.json`); `ENTERPRISE_MODULE_IDS`, README and package description list it.
4. Ran the `enterprise-overlay` CI job's steps locally in the overlay shape, then restored the public shape.

## Decisions

- Empty catalogs, as for the earlier stubs: the stub shows no text, and identical empty key sets pass `contracts:check`.
- No change to `enterprise-build.ts`: the boot check derives the expected ids from every `@vereino/enterprise` entry.
- The CI job's CLI migration step was not run locally (it needs a service database and exercises only
  `enterprise_demo`); the stub has no entities or migrations.

## Commands and results

- `node scripts/enterprise-overlay.mjs --ci`, then with `NEXT_PUBLIC_VEREINO_ENTERPRISE=true`: `yarn generate`
  (registry names `staff_checks`), `yarn typecheck` exit 0, `yarn licenses:check` ok, `yarn forbidden-packages:check
  --overlay` ok, `contracts:check --modules-root` "6 Vereino module(s), 0 error code(s), 0 problem(s)",
  `route-isolation:check --modules-root` 0 problems, `i18n:check-hardcoded --strict --modules-root` "14 files passed".
- `yarn test:integration:vereino --filter ENT-TEST-03` (overlay production build): 1 passed (2.0m; rerun with
  `--no-build` to read the result, since the first run's output was cut by a `tail` pipe).
- Public shape restored (removed `packages/enterprise`, the `packages/node_modules` link and the CI trust file, reverted
  `packages/app/package.json` and `yarn.lock`, `yarn install --immutable`, `yarn generate` without the switch: the
  generated registry names no `staff_checks`), then `yarn verify`: all 27 step(s) passed.
- `yarn guard`: no blocking findings.

## Files changed

- `packages/app/src/modules.ts`
- `packages/app/.ai/qa/fixtures/enterprise-overlay/{README.md,package.json,src/index.ts}`
- `packages/app/.ai/qa/fixtures/enterprise-overlay/src/modules/staff_checks/{index.ts,i18n/en.json,i18n/pl.json}`
- `.ai/specs/changelog/2026-11-23-vereino-enterprise-package/2026-12-15-issue-1600-staff-checks-id.md`
- this run log

## Open problems / next steps

- None in this repository. The private package ships the real `staff_checks` module; the next sibling id waits until
  it has landed (owner rule: one module id at a time).
