---
title: "A per-second send limit holds the slot until the send has finished"
modules: ["web_push", "foundation"]
areas: ["module-data", "integration"]
topics: ["rate-limit", "pacing", "concurrency", "integration-tests"]
---

# A per-second send limit holds the slot until the send has finished

**Context**: `web_push`'s club pacer (#1123, REQ-WP09: at most 10 sends of one club in any second) stamped a slot at
`acquire`, before the HTTP request. The deliver worker runs with `concurrency: 5`; the first requests of a burst are
slower (connection set-up, encryption under load), so the eleventh send, started exactly 1000 ms after the first,
reached the push stub less than a second after the first one did. `ISSUE-1123-web-push-05` saw 11 requests in one
second on CI (PR #1134), while the unit tests with a fake clock stayed green.

**Problem**: A sliding window counted at the start of a send limits when requests leave, not when the remote service
receives them; any latency difference between concurrent sends lets the receiver see more than the limit.

**Rule**: A limiter whose limit is defined at the receiver counts a slot from the moment its send finishes: `acquire`
returns a `done` callback, a slot in flight counts as "now", and the caller calls `done` in `finally`. Test it with a
slow first send in the fake-clock unit test, and measure the limit at the receiver in the integration test.

**Applies to**: `packages/app/src/modules/web_push/lib/pacing.ts`, `web_push/services/outbox.ts` (`deliverRow`), and any
new per-club send limiter (the foundation's `createClubSendRateLimiter` in `foundation/lib/dispatch-rules.ts`).
