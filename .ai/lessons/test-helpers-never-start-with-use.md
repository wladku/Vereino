---
title: "A Playwright test helper is never named use…: the React hooks rule lints the QA tests too"
modules: ["open_events", "platform"]
areas: ["testing"]
topics: ["eslint", "react-hooks", "integration-tests"]
---

# A Playwright test helper is never named use…: the React hooks rule lints the QA tests too

**Context**: #1114 (TEST-OE06) defined `async function useLocale(page, locale)` to set the locale cookie and called
it in a `for` loop. `yarn typecheck:qa` passed and the test passed locally, but `yarn verify` failed at `lint`:
`react-hooks/rules-of-hooks` — "React Hook "useLocale" may be executed more than once".

**Problem**: `yarn lint` runs the React hooks rule over `packages/app/.ai/qa/tests` as well; any function whose name
starts with `use` followed by a capital letter counts as a hook, so calling it in a loop or a condition is an error.
Nothing but the full lint step notices.

**Rule**: Name test helpers with a verb that is not `use` (`setLocaleCookie`, `withLocale`, `signInAs`). Run
`npx eslint <spec file>` from `packages/app` on a new spec before the gate.

**Applies to**: `packages/app/.ai/qa/tests/**` helpers and fixtures.
