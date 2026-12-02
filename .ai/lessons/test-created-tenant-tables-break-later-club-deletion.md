---
title: "An integration test that creates a table with tenant_id drops it before it ends"
modules: ["club_core", "foundation"]
areas: ["testing"]
topics: ["integration-tests", "sharding", "information-schema", "test-isolation"]
---

# An integration test that creates a table with tenant_id drops it before it ends

**Context**: PR #1078 (#1052) added one integration spec file and nothing else that touched `club_core` or
`training`. CI shard 6/9 then failed TEST-O14 twice: `club_core delete-club --dry-run` refused with
`tables_not_covered`. PR #1029 had failed the same way on the same day. TEST-F07 runs the token-link probe
(`_fixtures/token-link-probe/probe.mjs`), which creates `qa_probe_single_links` and `qa_probe_until_expiry_links` with
a `tenant_id` column and never dropped them. All tests of a shard share one database. The new file moved TEST-F07
and TEST-O14 into the same shard, so `delete-club`'s catalogue check found two tenant tables that no list covers.

**Problem**: Integration tests share one database per shard, and the shard boundaries move whenever a spec file is
added or removed. A test that leaves a schema change behind passes on its own. It breaks an unrelated test that only
some file orderings place after it, so the failure shows up on whichever PR next shifts the shards.

**Rule**: A test or probe that runs DDL (`create table`, a column, an index) undoes it in its own `finally`, and the
test asserts afterwards that the object is gone (TEST-F07: `dropTokenProbeTables`, `remainingTokenProbeTables` in
`_fixtures/token-links.ts`). When a catalogue-driven check (`tables_not_covered`, `ISSUE-628`) fails on a PR that did
not change the tables, look for leftover DDL from an earlier test in the same shard before you blame the PR.

**Applies to**: `packages/app/.ai/qa/tests/**`, its probes under `_fixtures/`, and the `information_schema` checks
of `club_core/services/club-offboarding.ts`. See also `catalogue-checks-meet-run-time-tables`.
