---
title: "A step into a linked club's account always asks that club's e-mail code"
modules: ["account_links", "foundation"]
areas: ["module-data", "testing"]
topics: ["second-factor", "club-switch", "social-sign-in", "integration-tests"]
---

# A step into a linked club's account always asks that club's e-mail code

**Context**: #1222 (2026-12-07, DD-GA06 of the guardian account spec): the redeem of a `link` or `switch` code, and a
social sign-in through the identity link of another club, now answer the second-factor `pending` answer for every
role (`withSecondFactor(..., { stepUp: true })`), and the session follows only the verified code. Account-link
integration tests that expected a session cookie straight from the redeem, or a landing on `/club` right after
"Continue", had to verify the code first.

**Problem**: The step's challenge lives in the cache of the app process that answered the step. The club-domain tests
run a second app process at the clubs' addresses, so verifying the code on the shared app's URL (`postVerify`,
`completeSecondFactor`) finds no challenge.

**Rule**: A new path that signs a person in as one club's user on the strength of another club's session, link or
identity goes through the second-factor gate with `stepUp`, never issues the session directly. In tests, verify the
step's code on the club's own address: `completeClubCode(request, club.origin, email, token, since)` for the API and
`enterClubCodeOnPage(page, club.origin, email, since)` in the browser (`_fixtures/account-links.ts`), with `since =
capturedCount(email)` taken before the step.

**Applies to**: `account_links/services/redeem.ts`, `foundation/api/identity/round-trip.ts`,
`foundation/services/second-factor/gate.ts`, `packages/app/.ai/qa/tests/account_links/**`.
