---
title: "A form with an ErrorSummary shows each field message twice: tests read it by the field's test id"
modules: ["facilities", "platform"]
areas: ["backend-ui", "testing"]
topics: ["error-summary", "required-fields", "playwright", "strict-mode", "forms"]
---

# A form with an ErrorSummary shows each field message twice: tests read it by the field's test id

**Context**: #1331 step 2 moved the slot dialog to the required-field rule (`ErrorSummary` at the top, `FieldErrorMessage` under the field). The older `TEST-R04` checked the group name message with `dialog.getByText(uiText('facilities.slot.errors.name', { exact: true }))`.

**Problem**: The summary link and the field message carry the same text, so `getByText` now matches two elements and Playwright fails in strict mode. Nothing but the integration test notices; typecheck, unit tests and `qa-texts:check` pass.

**Rule**: When a form gains an `ErrorSummary`, grep `packages/app/.ai/qa/tests` for its messages (`uiText('<key>'`) and its old problem test ids, and change each `getByText` of a field message to the field's message test id (`<prefix>-<field>-error`, `toHaveText(uiText(key, { exact: true }))`); check the summary with `getByTestId('<prefix>-problems').getByRole('link')`. Run those older tests in the same PR.

**Applies to**: every custom form converted under #1331 (`activities`, `open_events` and later modules); `FieldErrorMessage`, `ErrorSummary` in `@vereino/ui`.
