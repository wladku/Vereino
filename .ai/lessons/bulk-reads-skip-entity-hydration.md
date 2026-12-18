---
title: "A read of tens of thousands of rows returns plain rows, not hydrated entities"
modules: ["activities"]
areas: ["module-data", "testing"]
topics: ["mikro-orm", "hydration", "raw-sql", "integration-tests"]
---

# A read of tens of thousands of rows returns plain rows, not hydrated entities

**Context**: Attendance statistics phase 2 (#1706). The coach's Start card reads every attendance mark of 15 groups for a season (45 000 rows). Read with `em.find(Attendance, …, { fields })` in chunks, `GET /api/activities/attendance-stats/overview` took p95 2 547 ms on the TEST-ST10 fixture; the same code for one group (3 000 rows) took 224 ms, so unit tests and small integration fixtures never showed it.

**Problem**: MikroORM builds an entity, registers it in the identity map and tracks it for every row, even with partial `fields`; that cost grows with the row count and dominates a read-only aggregate. A per-row computation that could be per parent (here a time-zone conversion per mark instead of per session) adds to it.

**Rule**: A read-only aggregate over more than a few thousand rows reads plain rows through `em.execute` in the module's `data/queries.ts` (S5.8: explicit `tenant_id`/`organization_id`, ids as `any(?::uuid[])`), maps them to a small row type and never hydrates entities; compute anything that depends only on the parent row once per parent. Prove the budget with an integration test whose fixture copies API-made template rows in SQL (`jsonb_populate_record(null::<table>, to_jsonb(t) || jsonb_build_object(…))` with `generate_series`), so a realistic volume takes seconds to build. After the change: p95 254 ms.

**Applies to**: report and statistics services in any module (`activities/services/attendance-stats.ts`, `activities/data/queries.ts` `settledMarksOf`); performance integration tests (`TEST-ST10-attendance-stats-performance`). Not for encrypted columns: those need the ORM's decryption (lesson `action-log-columns-encrypted-at-rest`).
