---
title: "A per-account sign-in cap counts only opted-in requests in an integration run"
modules: ["foundation"]
areas: ["testing", "module-data"]
topics: ["second-factor", "rate-limit", "integration-tests", "super-admin"]
---

# A per-account sign-in cap counts only opted-in requests in an integration run

**Context**: #1055 (2026-12-02) added a cap of 10 wrong second-factor codes per account in a rolling 24 hours. The
cap lives in the platform cache, not in the platform rate limiter, so `OM_INTEGRATION_TEST` does not switch it off.
The suite's fixture `completeSecondFactor` (`_fixtures/auth.ts`) tries every code e-mailed to the account since its
sign-in, newest first; parallel workers signing in the shared super-admin read each other's codes, so each worker
sends wrong codes for the super-admin. Counted, one suite run locks the super-admin and every later test fails at
sign-in.

**Problem**: A security cap keyed by account (not by challenge or client) sees every test that shares that account.
It passes the focused test and breaks the full suite only, hours later and far from the change.

**Rule**: A per-account limit on sign-in steps applies always, except in an integration run with
`OM_TEST_MODE=1` and `OM_TEST_AUTH_RATE_LIMIT_MODE=opt-in`, where only requests carrying `x-om-test-rate-limit: on`
count and are checked (`failureCapApplies` in `foundation/lib/second-factor.ts`, the same switch as
`testLimiterRequested`). Its integration test sends that header on every request of its own fresh account (TEST-2F05).
Never key a test-mode exception on anything a production request can set without those environment flags.

**Applies to**: `packages/app/src/modules/foundation/lib/second-factor.ts`, `services/second-factor/{gate,complete}.ts`,
`packages/app/.ai/qa/tests/_fixtures/auth.ts`, any future per-account auth limit.
