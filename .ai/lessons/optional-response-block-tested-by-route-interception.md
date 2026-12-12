---
title: "Test the client side of an optional extension block by intercepting the read in Playwright"
modules: ["enrolment", "platform"]
areas: ["testing", "backend-ui"]
topics: ["integration-tests", "probe", "extension-point", "axe", "aria-required"]
---

# Test the client side of an optional extension block by intercepting the read in Playwright

**Context**: #1471 added an extension point to the section sign-up form: optional modules registered as
`enrolment.questions.<module>` add a `questions` block to the form read. The production build that the integration
tests run has no such module, so the block never appears in the browser. The server side was covered by a probe
process (`_fixtures/enrolment-questions-probe`, the #1410 pattern: register the contributor in every container, compile
the real routes and the module CLI in-process, keep the fixture module's "table" in a JSON file across probe runs).
The first browser run also failed axe with `aria-allowed-attr`, because `aria-required` sat on a plain `<fieldset>`.

**Problem**: A probe process cannot render a page. Adding a QA-only contributor to the app would ship test code. Without
a browser check, the step validation, the error placement and the body shape of the new block go untested.

**Rule**: For a block that only an optional module fills, cover the server with a probe process and the client with
`page.route` on the read. Fetch the real response with `route.fetch()`, add the block and `route.fulfill({ response,
json })`. Intercept the write too, so you can assert the body and answer one 422 that names the block's field before
letting the next one `continue()`. A group of radios that carries `aria-required` needs `role="radiogroup"` on its
`<fieldset>`, because axe refuses `aria-required` on the plain group role.

**Applies to**: `enrolment/components/public/ApplyForm.tsx`, `packages/app/.ai/qa/tests/enrolment/ISSUE-1471-contributed-questions.spec.ts`, any optional-contributor seam (`people.departure.<module>`, `people.dataExport.<module>`, `enrolment.questions.<module>`).
