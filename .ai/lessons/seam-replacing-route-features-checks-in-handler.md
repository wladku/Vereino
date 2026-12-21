---
title: "A DI seam that must replace a route's requireFeatures moves the check into the handler, and is tested through a probe"
modules: ["communication", "payments", "groups", "platform"]
areas: ["architecture", "testing"]
topics: ["di-seams", "require-features", "acl", "probe", "integration-tests", "d-067"]
---

# A DI seam that must replace a route's requireFeatures moves the check into the handler, and is tested through a probe

**Context**: #1860 (D-067 PC-5…PC-8). PC-8 lets a module's provider decide who may read or post in its own thread
scope instead of the `communication.*` features. The thread routes declared `requireFeatures`, which the platform guard
checks before the handler runs, so a caller without those features never reached the provider. PC-5…PC-7 are DI
services with no route at all, so a Playwright test cannot call them over HTTP.

**Problem**: Dropping `requireFeatures` from the metadata silently weakens every built-in case unless the handler checks
the feature again, with the same answer and before anything else (a 400 for a malformed id would otherwise leak
earlier than the 403 did). A seam no shipped module uses yet has no code path an HTTP test can reach.

**Rule**: When a seam must bypass a route's feature check for its own records only, keep `requireAuth` in the metadata
and check the feature first thing in the handler for every other case. Use the platform guard's exact 403 body
(`{ error, requiredFeatures }`, `communication/api/shared.ts#builtInFeatureRefusal`). Decide "is this the seam's record"
with a lookup narrowed to the trusted scope, and give an unknown, malformed or foreign id the built-in check. Test a DI
seam without a route through a probe process that boots the app and resolves the token in a club's scope
(`_fixtures/collector-seams-probe`, `communication/thread-scope-probe`, the #1409 pattern). Use the async `execFile`
runner when the test must race the probe against an HTTP request.

**Applies to**: `communication/api/shared.ts` and the thread routes; any future seam that replaces a feature check;
`packages/app/.ai/qa/tests/_fixtures/*-probe/`; integration tests `payments/ISSUE-1860-collector-seams`,
`communication/ISSUE-1860-module-thread-scopes`.
