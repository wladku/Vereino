---
title: "Give a module entity a class name no platform module uses; entity ids and the query index resolve classes by bare name"
modules: ["platform", "people"]
areas: ["architecture", "module-data", "debugging"]
topics: ["entities", "entity-ids", "query-index", "upgrade", "naming"]
---

# Give a module entity a class name no platform module uses; entity ids and the query index resolve classes by bare name

**Context**: Open Mercato 0.11.0 added `ConsentEvent` to the core `auth` module. `people` already had its own `ConsentEvent` (table `people_consent_events`). After the upgrade (#1930) `yarn generate` only printed "Duplicate entity class names across enabled modules", typecheck and unit tests stayed green, and `yarn initialize` in the integration environment failed in `search.reindex` with `[internal] Ambiguous query-index entity metadata: auth:consent_event`.

**Problem**: The platform turns an entity id into a class name and back by the bare class name (`resolveEntityIdFromMetadata`, `resolveQueryIndexSourceTableMetadata`), not by module. Two classes with one name give one of them the wrong entity id (and encryption map) and stop the reindex. Only a run of `initialize` (any integration test) shows it; a platform release can introduce the clash at any time.

**Rule**: Prefix a module's entity classes with a module word when the name is generic (`PersonConsentEvent`, not `ConsentEvent`). On every Open Mercato upgrade, treat the "Duplicate entity class names" warning of `yarn generate` as an error: rename the Vereino class, set the new entity id in the module's `encryption.ts` (the deploy's `foundation encryption-keys sync-maps` adds the new map; no migration, the table keeps its name) and run one integration test before pushing.

**Applies to**: `packages/app/src/modules/*/data/entities.ts`, `*/encryption.ts`, Open Mercato upgrades (`.ai/skills/om-auto-upgrade-*`); upstream record `.ai/upstream/2026-12-23-entity-class-name-collision-breaks-initialize.md`.
