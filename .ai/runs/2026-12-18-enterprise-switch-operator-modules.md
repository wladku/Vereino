# Run: platform modules inside the Enterprise switch

- **Goal / trigger:** cezar quick task from an owner decision of 2026-12-18 (after #1730): register `customers` and
  `feature_toggles` from `@open-mercato/core` inside the `enterprise-switch` block of `packages/app/src/modules.ts`, and
  the operator module ids `usage_statistics` and `operator_crm` only if an overlay build still passes `yarn generate`
  while the Enterprise package does not have those modules yet.
- **Branch:** `chore/enterprise-switch-operator-modules` (from `origin/main` at `aedb35bbc`).

## Steps

1. Read the switch block: `customers` and `feature_toggles` had no always-on registration, so the change only adds
   them inside the block (`feature_toggles` first: the platform's `customers` requires `progress`, `dictionaries` and
   `feature_toggles`; the first two are enabled for every instance).
2. Checked how overlay builds treat a registered id the package lacks (#1730): `scripts/enterprise-switch.mjs` drops it
   only with `--skip-missing`, which the Dockerfile passes only for the staging image
   (`ENTERPRISE_SKIP_MISSING_MODULES=true`). Every other overlay image build fails on it, and the public CI job
   `enterprise-overlay` does not run the script at all: it generates against the fixture package, which has a stub
   module for every registered id. So an overlay build in CI would fail at `yarn generate` with the two operator ids.
3. Checked that no public code needs either module on: the only reference outside the unregistered scaffold
   `example*` modules is the platform portal layout `(frontend)/layout.tsx`, which resolves `featureTogglesService`
   inside a `try` and already runs without it today.
4. Public shape: `yarn generate` registers neither module. Overlay shape with the CI fixture: overlay, generate,
   typecheck and the integration steps of the CI job, then the public shape restored.

## Decisions

- `usage_statistics` and `operator_crm` are not registered (owner's safety rule): the CI overlay job has no skip, and
  outside the staging image an overlay image build fails on a missing module by design. They follow once the package
  has their modules.
- No fixture stubs were added for them: that would only hide the missing modules from CI, not from an overlay image.

## Commands and results

- `yarn generate` (public): passed; `modules.generated.ts` names neither `customers` nor `feature_toggles`.
- `cp -R packages/app/.ai/qa/fixtures/enterprise-overlay packages/enterprise && node scripts/enterprise-overlay.mjs --ci`:
  "Enterprise overlay installed".
- `NEXT_PUBLIC_VEREINO_ENTERPRISE=true yarn generate`: passed, both modules registered.
- `node scripts/enterprise-switch.mjs`: "Every Enterprise module packages/app/src/modules.ts registers is in the package."
- `NEXT_PUBLIC_VEREINO_ENTERPRISE=true yarn typecheck`: passed.
- Overlay shape: `yarn test:integration:vereino --filter ENT-TEST-03` 1 passed; `yarn test:cli-smoke:vereino --no-build`
  passed; `ISSUE-628` with `VEREINO_ISOLATION_MODULES=enterprise_demo` 1 passed.
- `yarn verify` (public shape): all 27 steps passed.
- `yarn guard`: no blocking findings.

## Files changed

- `packages/app/src/modules.ts`
- `.ai/runs/2026-12-18-enterprise-switch-operator-modules.md`

## Open problems / next steps

- Register `usage_statistics` and `operator_crm` in the switch block once the Enterprise package has those modules
  (with stub modules in the public CI fixture, as for `host_venue`).
