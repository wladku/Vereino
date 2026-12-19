---
title: "Two entities on one table pass generate, typecheck and build, and fail only when MikroORM starts"
modules: ["platform", "pilot_register"]
areas: ["module-data", "architecture"]
topics: ["entities", "app-overrides", "enterprise-overlay", "verify"]
---

# Two entities on one table pass generate, typecheck and build, and fail only when MikroORM starts

**Context**: On 2026-12-19 a module moved into the Enterprise package (`usage_statistics`) while the public
`packages/app/src/modules/pilot_register` folder, merged in as an app override, still defined the usage entity on the
same table. `generate`, `typecheck`, `lint` and `build` stayed green; the app then failed every request, sign-in
included, with `MetadataError: Duplicate table names are not allowed: pilot_register_usage_days` (#1750).

**Problem**: MikroORM checks table names only at metadata discovery, when the app starts. The platform generator warns
on duplicate entity class names but not on duplicate table names, and no unit test boots the ORM over every enabled
module. A module that moves between the app, a platform package and the Enterprise overlay can leave its old entity
behind without any build step noticing.

**Rule**: `yarn verify` runs `entity-tables:check` (`packages/app/scripts/check-entity-tables.mjs`, #1754) after
`typecheck`, and the overlay build runs it with `--overlay`; it reads the generated registry and fails naming every
`module → file → class` of a shared table. When you move an entity to another module or package, delete the old
definition in the same change and run `yarn generate && yarn entity-tables:check` (overlay: with the package
overlaid). An entity whose `tableName`/`schema` is not a string literal fails the check: write the literal.

**Applies to**: `packages/app/src/modules/*/data/entities.ts`, app overrides of package modules, the Enterprise overlay
(`scripts/enterprise-overlay.mjs`), `scripts/verify.mjs`.
