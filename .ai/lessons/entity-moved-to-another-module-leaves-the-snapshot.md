---
title: "An entity moved to another module leaves the old module's code and snapshot, but never its migration"
modules: ["pilot_register", "platform"]
areas: ["module-data", "architecture"]
topics: ["enterprise-overlay", "db-generate", "snapshots", "migrations", "duplicate-table"]
---

# An entity moved to another module leaves the old module's code and snapshot, but never its migration

**Context**: #1750. The operator usage statistics moved from the public `pilot_register` to the Enterprise module
`usage_statistics`. The private module declared the entity of `pilot_register_usage_days` while the public module
(whose files an overlay build still loads, lesson `app-module-files-shadow-a-package-module-with-the-same-id`) kept
its own. MikroORM refused to start (`MetadataError: Duplicate table names are not allowed: pilot_register_usage_days`),
so every request of the overlay app failed, sign-in included, although `generate` and `build` passed.

**Problem**: Two entities with one table name pass the generator, the typecheck and the build; only an app start shows
it. Removing only the entity from the old module is not enough either: its `migrations/.snapshot-open-mercato.json`
still lists the table, so the next `yarn db:generate` writes a migration that drops a table the new module owns.

**Rule**: When a table changes owner, in the same PR remove the entity from the old module, drop the table from the old
module's snapshot (by hand; it produces no SQL), and leave the old module's shipped migration unchanged (it created the
table and stays in history). The new module ships the entity and a snapshot that already lists the table, so its
`db:generate` creates nothing. Prove an overlay change by starting the built app and signing in (ENT-TEST-03 does),
never by `generate` and `build` alone.

**Applies to**: `packages/app/src/modules/<id>/data/entities.ts`, `migrations/.snapshot-open-mercato.json`, every move
of a table between public modules or into `@vereino/enterprise`.
