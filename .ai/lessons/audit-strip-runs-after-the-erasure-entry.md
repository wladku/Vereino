---
title: "Strip a subject's audit rows after the commit and before the erasure entry is written"
modules: ["people", "audit_logs"]
areas: ["module-data", "architecture"]
topics: ["audit-log", "erasure", "gdpr", "strip-for-resources"]
---

# Strip a subject's audit rows after the commit and before the erasure entry is written

**Context**: #1664 (item 4) wired Open Mercato 0.11.0 `ActionLogService.stripForResources(scope, refs)` into `people.persons.anonymize`. The strip nulls `command_payload`, both snapshots, `changes_json`, `context_json` and `undo_token` of every action-log row of the tenant whose `resource_id`, `parent_resource_id` or `related_resource_id` is one of the refs. It has no way to keep one row.

**Problem**: The erasure's own audit entry (ids, counts, tables touched, kept data with legal basis; S9.6) names the same subject as its resource, so a strip run after it erases the erasure's evidence too. The strip also runs through the service's own Kysely connection, not the command's transaction, so calling it inside the transaction makes it commit even when the erasure rolls back.

**Rule**: Call `stripForResources` from the erasure command's `execute` after its write transaction committed (an effect, like the reindex and file release) and before `execute` returns: the command bus writes the command's own entry afterwards, so it is never stripped. Record the outcome in that entry's context (stripped, pending, failed), never roll the erasure back for a failed strip, and retry while rows are pending (an undo or redo running). A later one-off strip for older erasures skips subjects whose erasure entry already records a complete strip, and the PR says that the older erasure entries lose their context.

**Applies to**: `people/commands/erasure.ts`, `people/services/audit-strip.ts`, any future erasure that strips a subject's audit rows (`people.departure.*` contributors, `club_core` club deletion).
