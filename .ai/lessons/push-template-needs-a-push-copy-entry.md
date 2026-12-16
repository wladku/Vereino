---
title: "A new push template needs an entry in push-copy TEMPLATES, not only catalog texts"
modules: ["web_push", "activities"]
areas: ["testing", "module-data"]
topics: ["web-push", "push-copy", "allow-list", "integration-tests"]
---

# A new push template needs an entry in push-copy TEMPLATES, not only catalog texts

**Context**: #1581 and #1605 added the cover request pushes (`coverOffered`, `coverAccepted`, `coverConfirmed`,
`coverWithdrawn`) to `PUSH_ALLOW_LIST` and to the `web_push` catalogs. Every one of them reached phones as the generic
"You have a new notification in Vereino". #1636 noticed it when its integration test decrypted the substitute's push
and found the generic title.

**Problem**: `renderPushCopy` (`web_push/lib/push-copy.ts`) renders a template only when `TEMPLATES[entry.template]`
holds the English fallback; without it the catalog keys are never read and the generic copy is sent. The unit tests
checked the allow-list shape and the integration tests checked only the in-app notice, so nothing failed.

**Rule**: A new allow-list template is added in three places: the `PUSH_ALLOW_LIST` entry, `TEMPLATES` in
`push-copy.ts` and both catalogs. The unit test "has a template for every entry with parameters" in
`push-copy.test.ts` now catches a missing one. An integration test for a new push decrypts the payload (`payloadsFor`)
and asserts its title from the catalog, not only that a delivery was written.

**Applies to**: `packages/app/src/modules/web_push/lib/categories.ts`, `lib/push-copy.ts`, `i18n/*.json`, push
integration tests under `packages/app/.ai/qa/tests/web_push/`.
