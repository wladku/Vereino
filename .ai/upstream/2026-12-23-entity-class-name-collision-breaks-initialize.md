---
title: "bug(core): a new core entity class name that an app module also uses breaks initialize and reindex"
status: draft
channel: issue
upstream: ""
found: 2026-12-23
open_mercato_version: 0.11.0
---

## Upstream evidence

Checked on upstream `main` at `e8232cd41` (2026-12-23).

- `packages/core/src/modules/auth/data/entities.ts:499` adds `export class ConsentEvent` (new in 0.11.0, table
  `consent_events`, entity id `auth:consent_event`).
- `packages/core/src/modules/query_index/lib/subscriber-scope.ts:77-90` (`resolveQueryIndexSourceTableMetadata`) turns
  an entity id back into a class name (`auth:consent_event` → `ConsentEvent`) and throws
  `[internal] Ambiguous query-index entity metadata` when two registered classes carry that name.
- `packages/shared/src/lib/encryption/entityIds.ts` (`resolveEntityIdFromMetadata`) maps a class to an entity id by its
  snake-cased bare name; with two `ConsentEvent` classes the last registered module wins, so the other class resolves to
  the wrong entity id (its encryption map is not applied).
- Reproduce: an app module with its own `export class ConsentEvent` (any table). `yarn generate` only warns
  ("Duplicate entity class names across enabled modules"); `yarn initialize` then fails in `search.reindex` with
  `Ambiguous query-index entity metadata: auth:consent_event`.
- Duplicate search (2026-12-23): issues "duplicate entity class name", "Ambiguous query-index entity metadata" — no
  results.

## Vereino workaround

`people`'s `ConsentEvent` was renamed to `PersonConsentEvent` (entity id `people:person_consent_event`) in #1930; the
deploy's `foundation encryption-keys sync-maps` adds the renamed encryption map. Nothing to remove when upstream fixes
it; the rename stays.

## Text to file

**Title:** a new core entity class name that an app module also uses breaks `initialize` and reindex

**Describe the bug**
0.11.0 adds `ConsentEvent` to `auth`. An app that already had an entity class named `ConsentEvent` in its own module
(different table, entity id `<module>:consent_event`) cannot run `yarn initialize` after the upgrade:
`search.reindex` fails with `[internal] Ambiguous query-index entity metadata: auth:consent_event`
(`query_index/lib/subscriber-scope.ts`, `resolveQueryIndexSourceTableMetadata`). The entity id lookup
(`shared/lib/encryption/entityIds.ts`, `resolveEntityIdFromMetadata`) also resolves both classes by their bare name, so
one of them gets the other's entity id and its encryption map.

**To reproduce**
1. In an app module, declare `export class ConsentEvent` with any table.
2. Upgrade to 0.11.0, `yarn generate` (a warning only), `yarn initialize`.

**Expected**
Entity ids and query-index metadata are resolved by module and class (or table), so a core release can add an entity
without breaking apps whose modules use the same class name; or `yarn generate` fails with the remediation instead of
warning, and the release notes list new core entity class names.

**Environment**
Open Mercato 0.11.0, standalone app.
