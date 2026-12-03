---
title: "An integration test that creates a table with tenant_id drops it before it ends"
modules: ["club_core", "foundation", "training"]
areas: ["testing"]
topics: ["club-export", "offboarding", "integration-shards", "test-isolation"]
---

# An integration test that creates a table with tenant_id drops it before it ends

**Context**: PR #1029 (#1021) failed the merge train in integration shard 6/9: TEST-O14 refused at
`club_core delete-club --dry-run` with `tables_not_covered`, on retry too, while it passed alone locally. The PR's own
tables were listed. TEST-F07 ran earlier in the same shard; its token-link probe
(`_fixtures/token-link-probe/probe.mjs`) creates `qa_probe_single_links` and `qa_probe_until_expiry_links` (both with
`tenant_id`) and never dropped them. The PR added tests, the shard split moved TEST-O14 behind TEST-F07, and the
catalogue check (`uncoveredTables` in `club_core/lib/club-offboarding.ts`) saw the two unlisted tables.

**Problem**: Shards share one database for all their tests, and the shard split changes whenever a PR adds or removes a
test file, so a leftover table breaks an unrelated later test in whichever PR shifts the split. The fixture error of
`mercato()` in `_fixtures/club.ts` prints only stderr, which hides the uncovered table names (they are on stdout).

**Rule**: A test or fixture that creates a table with a `tenant_id` column in the test database drops it in the test's
`finally` (as TEST-M07 drops `vector_search`, TEST-F07 the probe tables). When `delete-club` or `export-club` refuses with
`tables_not_covered` in a shard but passes alone, list the shard's earlier tests and grep `.ai/qa/tests` for
`create table` before touching any `club-tables.ts`.

**Applies to**: `packages/app/.ai/qa/tests/**`, TEST-F07, TEST-M07, TEST-M11, TEST-O14, every `delete-club` test.
