---
title: "A test that ends the browser's session leaves the page first"
modules: ["foundation", "auth"]
areas: ["testing"]
topics: ["integration-tests", "sessions", "race"]
---

# A test that ends the browser's session leaves the page first

**Context**: `ISSUE-1152-signed-out-reason` opened `/club`, checked the header, then made the coach treasurer (which
ends the session) and expected the next `page.goto('/club')` to reach `/login?…&signed_out=role_changed`. On PR #1165
(#1128) it failed twice in CI shard 5/9 with `/login?redirect=%2Fclub`. The trace showed the Today widgets'
`GET /api/duties/status` and `GET /api/open_events/summary` still loading when the role changed: their 401 sent the
page through `/api/auth/session/refresh` to `/login?…&signed_out=role_changed` and the refresh cleared the
`auth_token` cookie, so the test's own page load found no token and the reason was lost.

**Problem**: A page with widgets keeps calling APIs after its visible assertions pass. Any session-ending step taken
while it is still open races the page's own 401 handling, which consumes one-shot state (cookies, the sign-out
reason). More widgets on a page (each new module's Today tile) widen the window, so the test passes on one branch and
fails on the next.

**Rule**: Before a test step that ends, rotates or invalidates the browser's session (role change, password change,
sign-out elsewhere), navigate the page away (`await page.goto('about:blank')`) so no in-flight request meets the
ended session; then make the page load whose redirect the test asserts.

**Applies to**: integration tests under `packages/app/.ai/qa/tests` that end a session (`grantRole` to a second-factor
role, `signInBrowser` for a user already signed in in the browser, session revocation).
