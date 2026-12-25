---
title: "An assertion inside if (value) proves nothing when the value is missing: assert the value exists first"
modules: ["facilities", "payments"]
areas: ["testing"]
topics: ["integration-tests", "assertions", "money"]
---

# An assertion inside if (value) proves nothing when the value is missing: assert the value exists first

**Context**: The test coverage review of 2026-12-25 (#1960, `.ai/analysis/2026-12-25-test-coverage-review.md`) found
the charge checks of `facilities/TEST-R17-renter-emails-and-cancel-link.spec.ts`, `TEST-SR02-season-create.spec.ts` and
`TEST-SR04-season-cancel-from.spec.ts` wrapped in `if (row.chargeId)` / `if (paid)`. If no charge is created, every
money assertion is skipped and the test still passes.

**Problem**: A guard written to tolerate an optional record turns a criterion ("N charges", "the late charge is
forfeited") into a test that cannot fail on the very regression it is meant to catch. Review reads the assertions and
sees them, so the gap stays hidden.

**Rule**: In an integration test, never put the assertions that prove a criterion inside `if (value)`. Assert the value
first (`expect(row.chargeId).toBeTruthy()`, `toHaveLength(n)`), then check it. When the record is truly optional, write
both branches as separate tests with a fixture that forces each one.

**Applies to**: every `packages/app/.ai/qa/tests/**` spec, most of all money, scope and notice criteria.
