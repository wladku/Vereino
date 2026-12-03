---
title: "An integration test that erases a person with an account closes it first, and closing needs every role and membership ended yesterday"
modules: ["people", "duties"]
areas: ["testing"]
topics: ["erasure", "anonymize", "departure", "account", "integration-tests"]
---

# An integration test that erases a person with an account closes it first, and closing needs every role and membership ended yesterday

**Context**: TEST-VD08 (#1126) erased a volunteer: only adults with an account sign up for duties, so the erased person had one. `POST /api/people/persons/{id}/anonymize` answered 409 `anonymize_blocked` with `account_open`; `DELETE /api/people/persons/{id}/account` then answered 409 `account_has_purpose`, because the departure ends memberships and roles on the last day, the earliest of which is today (`departure_date_in_past` for yesterday), so they are still active today.

**Problem**: Earlier erasure tests (TEST-LF13, TEST-I08) erase people without an account, so no test showed the order; a test author tries a past last day, which the departure refuses.

**Rule**: To erase an account holder in a test: run the departure with today as the last day, move the ends it wrote to yesterday in the database (`groups_memberships.valid_to`, `people_role_assignments.valid_to`, `people_guardianships.valid_to` where relevant), close the account (`DELETE …/account`, 204), record the erasure request, then anonymize. Prefer a person without an account when the feature under test does not need one.

**Applies to**: integration tests under `packages/app/.ai/qa/tests/**` that call `people/persons/{id}/anonymize`; `TEST-VD08-isolation-departure-purge.spec.ts`.
