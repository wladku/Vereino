---
title: "A sheet's submit button in SheetFooter sits outside the form: validate required fields in submit() and never show an uncoded server message"
modules: ["lifts", "platform"]
areas: ["backend-ui"]
topics: ["sheets", "forms", "validation", "i18n", "error-messages"]
---

# A sheet's submit button in SheetFooter sits outside the form: validate required fields in submit() and never show an uncoded server message

**Context**: #1308. The lifts offer, request and proposal sheets put their submit `Button` in `SheetFooter`, outside the `<form>`, as `type="button"` with `onClick={() => void submit()}`. The `required` attribute on the pickup time never ran, the request went out with `pickupTime: ""`, the route's zod schema answered 400 without a `code`, and the sheet showed the platform's English "Validation failed" from `outcome.message`.

**Problem**: `required` only works when the form is submitted. A button outside the form bypasses it, and even with `form={formId}` the browser's bubble speaks the browser's language, not the club's locale, and cannot be asserted in Playwright. A route's uncoded 400 (zod, platform) carries untranslated text; only coded refusals (`errors(errorCodes)` in `foundation/services/errors.ts`) are translated for the request.

**Rule**: A sheet or dialog whose submit sits in its footer makes it `type="submit" form={formId}`, gives the form `noValidate`, and checks the required fields in `submit()` before any request, naming each missing field at the field with the shared `@vereino/ui` helpers (`fieldProblemProps`, `FieldErrorMessage`, `focusFirstProblem`: catalog text, `aria-invalid`, `aria-describedby`, focus on the first). A refused write shows the server's `error` only when the answer has a `code`; otherwise a catalog text (`lifts/lib/sheet-fields.ts` `refusalText` is the pattern).

**Applies to**: club sheets and dialogs with footer buttons (`SheetFooter`, `DialogFooter`) in `packages/app/src/modules/*/components/**`; write clients that surface `call.result.error`.
