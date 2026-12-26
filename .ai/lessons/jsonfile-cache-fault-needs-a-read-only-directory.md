---
title: "To make the jsonfile cache fail a write in a test, make its directory read-only, not the file"
modules: ["platform", "foundation"]
areas: ["testing"]
topics: ["cache", "jsonfile", "fault-injection", "integration-tests", "upgrade"]
---

# To make the jsonfile cache fail a write in a test, make its directory read-only, not the file

**Context**: `ISSUE-1968` (#2000) proves that sign-in, `verify` and `resend` answer 503 `second_factor_unavailable`
when the challenge store cannot write. It ran a second app with `CACHE_STRATEGY=jsonfile` and made `cache.json`
read-only (`chmod 0400`). That passed on Open Mercato 0.10.1. On the 0.11.0 upgrade (PR #1937) it failed in CI
shard 7/12: sign-in answered 200.

**Problem**: In 0.11.0 the provider is `@open-mercato/cache-provider-jsonfile`. Every write takes a lock in
`.om-json-cache-locks/`, writes a staging file `.om-json-cache-<owner>.tmp` beside the store, and renames that file
over `cache.json`. A rename needs a writable directory, not a writable target, so a read-only store file no longer
stops a write. The new file also gets the old file's mode.

**Rule**: To make a jsonfile store unable to write, give the store its own directory and make that directory
read-only (`chmod 0500`). Restore it to `0700` in a `finally` block and before `afterAll` deletes it. Creating the
staging file then fails with `EACCES`, and the lock rethrows the error at once, so nothing waits for the lock's 35 s
timeout. Reads still work. Keep other files the test must write, such as the mail capture, outside that directory. The
mail capture itself still fails on a read-only file, because the platform sender appends to it.

**Applies to**: integration tests that start a second app with `CACHE_STRATEGY=jsonfile` (`startClubDomainApp`), the
`packages/app/.ai/qa/tests/foundation/second-factor/` tests, and any fault seam built on file permissions after a
platform upgrade.
