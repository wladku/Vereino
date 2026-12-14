# Run: register `equipment` and `grant_settlement` in the Enterprise switch

- **Trigger:** cezar quick task 3dc74f38, a public change the owner requested on 2026-12-13.
- **Issues / branch:** refs #1356 (E43) and #1344 (E41) / `chore/enterprise-switch-equipment-grants` from `origin/main`.

## Steps

1. Added `{ id: 'equipment', from: '@vereino/enterprise' }` and `{ id: 'grant_settlement', from: '@vereino/enterprise' }`
   to the `enterprise-switch` block of `packages/app/src/modules.ts`, inside the existing
   `NEXT_PUBLIC_VEREINO_ENTERPRISE` condition, without `overrides`.
2. The public `enterprise-overlay` CI job builds the overlay shape from the public fixture package, so the fixture gets a
   placeholder module for each new id: `src/modules/<id>/index.ts` with `metadata` and the two i18n catalogs
   `contracts:check` requires. The fixture's `ENTERPRISE_MODULE_IDS` and README list them.
3. `yarn verify` on the public shape; the overlay shape checked locally the way the CI job runs it (see below).

## Decisions

- No implementation, ACL or route in the placeholders: the owner asked for ids only; the modules live in the
  private package. No other public file names them.

## Files changed

- `packages/app/src/modules.ts`
- `packages/app/.ai/qa/fixtures/enterprise-overlay/src/index.ts`, `README.md`
- `packages/app/.ai/qa/fixtures/enterprise-overlay/src/modules/{equipment,grant_settlement}/index.ts`, `i18n/en.json`,
  `i18n/pl.json` (new)
- `.ai/runs/2026-12-13-enterprise-switch-equipment-grants.md`

## Commands and results

- `yarn verify` (public shape): all 27 steps passed.
- Overlay shape, as the CI job `enterprise-overlay` runs it (fixture copied to `packages/enterprise`,
  `node scripts/enterprise-overlay.mjs --ci`, `NEXT_PUBLIC_VEREINO_ENTERPRISE=true`): `yarn generate` registered both ids;
  `yarn typecheck` passed; `yarn forbidden-packages:check --overlay` passed; `route-isolation:check` and
  `i18n:check-hardcoded --strict` on `../enterprise/src/modules` passed.
- First overlay `contracts:check` failed: `equipment: missing i18n/en.json`, `equipment: missing i18n/pl.json` (same for
  `grant_settlement`). Every module needs both catalogs, so each placeholder got `i18n/en.json` and `i18n/pl.json` with
  one title key; rerun: `3 Vereino module(s), 0 error code(s), 0 problem(s)`.
- `yarn test:integration:vereino --filter ENT-TEST-03` on the overlay build: 1 passed (2.1m).
- Overlay reverted afterwards (`packages/app/package.json`, `yarn.lock`, `packages/enterprise`, the CI trust file).

## Open problems / next steps

- None in the public repository; the private package ships the real modules under these ids.
