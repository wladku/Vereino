---
title: "A write invalidates every query key that reads the same records, not only its own section's"
modules: ["lifts"]
areas: ["backend-ui", "debugging"]
topics: ["react-query", "invalidation", "injection-widgets"]
---

# A write invalidates every query key that reads the same records, not only its own section's

**Context**: On the session page `/club/occurrences/[id]` the member lifts section (M-P1, `SessionLifts`) and the staff Transport tab (M-P5, `SessionTransport`) are two injection widgets that read the same offers and requests through different endpoints and query keys (`lifts-session` and `lifts-transport`). After the coach accepted a request in M-P1, M-P1 refreshed and the Transport tab kept the old cars, "without a lift" list and open requests until a reload (#978). The session-list badge (`lifts-transport-counts`) was stale the same way.

**Problem**: Each widget is written and tested on its own, so its write path invalidates only the keys it reads itself. A second widget on the same page, or a badge on the page the user returns to, sits on a different key and nothing marks it stale. Tests that check each widget after a fresh `page.goto` never see it.

**Rule**: When a component writes records, its refresh invalidates every query key in the module that reads those records (list the `*_QUERY_KEY` constants of the module's client and pick each one the write can change), not only the keys of the component itself. Invalidate by key prefix (`[KEY]`) so every occurrence or batch variant is marked stale. Cover it with a UI test that writes in one widget and asserts the other without a reload.

**Applies to**: `packages/app/src/modules/lifts/components/SessionLifts.tsx` (`refresh`), and any module with several widgets or pages over the same records (session page spots, Today tiles, list badges).
