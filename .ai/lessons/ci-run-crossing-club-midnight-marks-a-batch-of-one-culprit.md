---
title: "An integration run that crosses club-zone midnight fails date-anchored tests and marks a batch of one as culprit"
modules: ["platform", "payments", "foundation"]
areas: ["testing", "debugging"]
topics: ["ci", "merge-train", "integration-tests", "time", "midnight", "flaky"]
---

# An integration run that crosses club-zone midnight fails date-anchored tests and marks a batch of one as culprit

**Context**: The docs-only PR #969 got `merge-train/verdict` = failure ("broke a batch on its own") from the
`merge-train/batch` run 46528058030 (2026-11-30, 22:32–23:08 UTC, i.e. 23:32–00:08 Europe/Warsaw, the last day of
November). Two shards failed. Shard 6: TEST-C14 expected `generate-charges` to answer `before_first_month` for "this
month", but the database was migrated at 23:34 club time on 30 Nov (`migrationAppliedOn` = November) and the test ran
after midnight, so "this month" was 2026-12 and the run was `due: true`. Shard 4: ISSUE-628 seeded club A before
midnight and club B after it, so five reads whose answer depends on today or this month (`/api/facilities/today`,
`/api/payments/group-charges`, `/api/payments/cash`, `/api/people/persons` twice) "changed after club B was seeded".
The unrelated PR run 46528980083 (#974) failed TEST-C14 the same way in the same window.

**Problem**: Both tests compare two moments of one run that both read the clock. When the run straddles midnight in
the club zone (23:00 UTC in winter, 22:00 UTC in summer) the two moments see different days or months, and the train
blames whatever PR it was testing, even one that changes no code.

**Rule**: Before treating a train verdict as the PR's fault, compare the failing test's time with club-zone midnight
(and month end) and look for the same failure on other runs in that window. If it straddled midnight, the PR needs only
a new commit (merge `main`) for the train to retry it. Fix the test itself on its own issue: anchor every date the test
compares to one value taken once (or to the database's migration date), never to two separate reads of the clock.

**Applies to**: `packages/app/.ai/qa/tests/payments/TEST-C14-scheduled-jobs.spec.ts`,
`packages/app/.ai/qa/tests/foundation/ISSUE-628-cross-club-isolation.spec.ts`, merge-train verdict triage; see also
`integration-tests-must-not-depend-on-the-clock` and `shard-timeout-on-a-slow-runner-marks-a-batch-of-one-culprit`.
