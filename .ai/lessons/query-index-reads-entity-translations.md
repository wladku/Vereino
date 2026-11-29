---
title: "Open Mercato 0.10.1 query_index reads entity_translations, so the translations module stays enabled"
modules: ["platform", "query_index", "translations", "club_core"]
areas: ["architecture", "debugging"]
topics: ["open-mercato-upgrade", "query-index", "disabled-platform-module", "indexer-error-log"]
---

# Open Mercato 0.10.1 query_index reads entity_translations, so the translations module stays enabled

**Context**: After the 0.10.1 upgrade (#498, PR #887) every index build logged a level-50 error and wrote an indexer
error row `query_index:build-index-doc:translations` (1,231 in one CI shard). `buildIndexDoc` in
`@open-mercato/core/dist/modules/query_index/lib/indexer.js` reads `entity_translations` unconditionally; 0.9.0 had
the same read inside an empty `catch {}`, so the missing table was silent. The table belongs to the platform
`translations` module, which Vereino had not enabled. No env var, module flag or DI option skips the read (#911).

**Problem**: An enabled platform module can depend at run time on a table of a module it does not declare in
`requires`. Nothing fails at build, generate or boot; the only symptoms are log noise, indexer error rows and extra work
on every write. A Vereino-owned copy of the table would clash with the platform migration once the module is enabled.

**Rule**: Keep `{ id: 'translations', from: '@open-mercato/core' }` in `src/modules.ts` while `query_index` is enabled
(owner decision 2026-11-29 on #911); `ISSUE-911-query-index-translations` fails if the table or the read breaks again.
After an Open Mercato upgrade, grep the integration log for `relation "…" does not exist` and for new
`indexer_error_logs` handlers before calling the upgrade clean, and enable the owning platform module instead of copying
its table. A platform module that brings a table with `tenant_id` also joins `PLATFORM_CLUB_TABLES` (lesson
`new-tenant-table-joins-the-club-tables-list`).

**Applies to**: `packages/app/src/modules.ts`, `club_core/lib/club-offboarding.ts`, Open Mercato upgrade runs
(`.ai/skills/om-auto-upgrade-*`), `query_index`.
