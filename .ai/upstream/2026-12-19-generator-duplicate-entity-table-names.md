---
title: "feat(cli): warn (or fail) on duplicate entity table names when generating the entity registry"
status: draft
channel: issue
upstream: ""
found: 2026-12-19
open_mercato_version: 0.10.1
---

## Upstream evidence

Checked on upstream `main` at `48868b828` (2026-12-19).

- `packages/cli/src/lib/generators/module-entities.ts`: `generateModuleEntities` parses every registered entity file
  (`parseEntityClassNames`) and calls `warnOnDuplicateEntityClassNames` (line 307, added by #5448). It never looks at
  table names.
- `@mikro-orm/core` `MetadataValidator.validateDiscovered` throws `MetadataError.duplicateEntityDiscovered`
  ("Duplicate table names are not allowed: …") only at ORM start, so `generate`, `typecheck` and `build` stay green and
  the app fails every request.
- Reproduce: register two modules whose entity files each declare `@Entity({ tableName: 'same_table' })`, run
  `yarn generate` (no warning) and start the app (every request answers 500).

Duplicate search (2026-12-19, `gh search issues --repo open-mercato/open-mercato --include-prs`): "duplicate table
names", "Duplicate table names are not allowed", "tableName collision generator". Only #5448 (merged; duplicate class
names, not table names) is related.

## Vereino workaround

`packages/app/scripts/check-entity-tables.mjs` (`yarn entity-tables:check`, a `yarn verify` step; #1754) parses the
generated registry's entity files with the TypeScript compiler API and fails on a shared table. Lesson
`duplicate-entity-tables-fail-only-at-orm-start`. Keep it until upstream checks table names in the generator; then
drop the step if the upstream check fails the build (a warning alone would not stop CI).

## Text to file

**Problem.** Two entity classes of the enabled modules that map to the same table name pass `mercato generate`,
`typecheck` and `next build`. MikroORM rejects them only at metadata discovery
(`MetadataError: Duplicate table names are not allowed: <table>`), so the deployed app fails every request, sign-in
included. This happens easily when a module moves between packages, or an app override (`src/modules/<id>/data/entities.ts`)
keeps an entity that another module now owns.

**Proposal.** `generateModuleEntities` already parses every registered entity file for its class names
(`parseEntityClassNames`, the duplicate class name warning of #5448). Extend that parse to read each `@Entity()`
call's `tableName` (or `collection`) and `schema`, defaulting to the configured naming strategy's `classToTableName`,
skip `abstract: true`, `schema: '*'` and inheritance children (`discriminatorValue`) as `MetadataValidator` does, and
report every table defined more than once with its module, file and class. A non-zero exit (or a `--strict` flag)
would let CI stop the build; a warning alone is easy to miss in generator output.

**Why the generator.** It is the one place that sees the final module set with app overrides and package modules
resolved, before any database or app start.
