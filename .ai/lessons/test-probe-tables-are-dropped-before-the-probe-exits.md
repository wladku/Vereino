---
title: "A table a test creates in the shared database is dropped before the test ends"
modules: ["foundation", "club_core"]
areas: ["testing"]
topics: ["integration-tests", "sharding", "offboarding", "test-isolation"]
---

# A table a test creates in the shared database is dropped before the test ends

**Context**: TEST-F07's token-link probe (`.ai/qa/tests/_fixtures/token-link-probe/probe.mjs`) created
`qa_probe_single_links` and `qa_probe_until_expiry_links`, both with a `tenant_id` column, and never dropped them. All
tests of a shard share one database and run on one worker. On PR #1104 (#1055) the new TEST-2F05 shifted the shard
split, F07 landed in shard 6 before TEST-O14, and O14's `club_core delete-club --dry-run` refused with
`tables_not_covered`. On `main` the two tests were in different shards, so the bug stayed hidden.

**Problem**: The club export and deletion check the live catalogue for every `tenant_id` table (lesson
`new-tenant-table-joins-the-club-tables-list`). A table that only a test creates leaks into every later test of the
same shard. Whether a later test fails depends on how the suite is split, so an unrelated PR that adds a test turns red.

**Rule**: A test or probe that creates its own table (or any other schema object) drops it in a `finally` before it
exits. Do not add a test-only table to a `club-tables.ts` list. When `delete-club` or `export-club` refuses with
`tables_not_covered` in CI and the PR adds no table, compare the shard's test list with `main`'s and look for a test
that creates tables (`grep -rlE "create table" packages/app/.ai/qa/tests`).

**Applies to**: `packages/app/.ai/qa/tests/_fixtures/**` probes, TEST-F07, TEST-O14, TEST-M07, TEST-PR10.
