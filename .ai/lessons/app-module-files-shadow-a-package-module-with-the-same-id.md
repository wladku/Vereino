---
title: "An app module directory shadows the files of a package module with the same id"
modules: ["platform", "pilot_register"]
areas: ["architecture"]
topics: ["modules-ts", "generator", "enterprise", "overlay", "module-move"]
---

# An app module directory shadows the files of a package module with the same id

**Context**: #1601 (D-063 point 4) registers `pilot_register` from `@vereino/enterprise` in an overlay build, while the
public module directory `packages/app/src/modules/pilot_register/` stays until the private module is on staging.
After `NEXT_PUBLIC_VEREINO_ENTERPRISE=true yarn generate` the registry held the id once, `from: '@vereino/enterprise'`,
yet `.mercato/generated/*.ts` imported `@/modules/pilot_register/index`, `di`, `acl`, `data/entities`, every API route,
page, subscriber and worker from the app, and only `i18n/*.json` also from the package.

**Problem**: The platform generator resolves each module file in two roots, `src/modules/<id>/` of the app first and
`<from>/modules/<id>/` second (`@open-mercato/cli` `resolver.js` `getModulePaths` → `appBase`/`pkgBase`; used by
`module-registry.js`, `module-di.js`, `module-entities.js`). That is the platform's app-override mechanism, and it
works whatever `from` says: an app directory with the module's id overrides every file of the package that has the
same relative path. So changing `from` alone does not move a module. The build still runs the app copy, and once the
package ships its real module, the app copy shadows every one of its files with the same path. Nothing warns:
typecheck, `contracts:check` and the boot check (`foundation/lib/enterprise-build.ts`, which compares ids only) pass.

**Rule**: When a module id moves from `@app` to a package, check the generated imports
(`grep -ho "@/modules/<id>/[^'\"]*" packages/app/.mercato/generated/*.ts`) in the overlay shape. The package's module
takes effect only after the app directory `src/modules/<id>/` is gone from that build (removed from the repository,
or removed by the overlay step), so plan the removal together with the private module's landing. Never rely on the
package winning while an app directory with the same id exists.

**Applies to**: `packages/app/src/modules.ts` (`enterprise-switch` block), `scripts/enterprise-overlay.mjs`, the
public overlay fixture `packages/app/.ai/qa/fixtures/enterprise-overlay/`, every D-063 move of an operator module
(`pilot_register`, #1600 and later ids) into `@vereino/enterprise`.
