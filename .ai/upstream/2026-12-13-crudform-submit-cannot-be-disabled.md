---
title: "feat(ui): let CrudForm disable its submit button (submitDisabled)"
status: filed
channel: pull-request
upstream: "https://github.com/open-mercato/open-mercato/pull/12493"
found: 2026-12-13
open_mercato_version: 0.10.1
---

## Upstream evidence

Checked on upstream `main` at `f49ec5126` (2026-12-13).

- `packages/ui/src/backend/forms/FormActionButtons.tsx:36-37, 91` already supports `submit.disabled`, rendered as `disabled={submit.pending || submit.disabled}`.
- `packages/ui/src/backend/CrudForm.tsx` builds the `submit` object in four places (`:4327`, `:4385`, `:4416`, `:4487`) from `formId`, `pending`, `label`, `pendingLabel` and `icon`, and never passes `disabled`.
- `CrudFormProps` (`:389` onward) has `readOnly`, `submitLabel` and `submitIcon`, but no way to keep the button visible and disabled. A host cannot disable save until a precondition holds (a preview, a dry run, a confirmation): throwing from `onSubmit` leaves a clickable button, and setting the DOM attribute is overwritten on the next render.

Duplicate search (2026-12-13, `gh search issues --repo open-mercato/open-mercato --include-prs`): "CrudForm submit disabled", "submitDisabled". Only unrelated customers PRs (#12042, #2213); no matching report or PR.

## Vereino workaround

Lesson `crudform-submit-cannot-be-disabled` (#268): `activities/components/ActivityForm.tsx` (`ActivityCreateForm`) renders `CrudForm` with `embedded`, `hideFooterActions` and a fixed `formId`, and draws its own title and action bar with `<Button type="submit" form={formId} disabled={...}>`. Once `submitDisabled` ships, go back to the stock header and footer actions with the new prop. Keep the `onSubmit` check, because Ctrl/Cmd+Enter submits without the button.

## Text to file

**Title:** feat(ui): let CrudForm disable its submit button (`submitDisabled`)

## Summary

`FormActionButtons` supports `submit.disabled`, but `CrudForm` never sets it, so a page cannot keep "Save" visible and disabled while a precondition is unmet (e.g. a preview found a conflict, a dry run is still running). Today the page has to hide CrudForm's actions and draw its own button. This adds an optional `submitDisabled` prop, which CrudForm passes through to the header and footer submit buttons.

## Changes

- `packages/ui/src/backend/CrudForm.tsx`:
  - new optional prop `submitDisabled?: boolean` in `CrudFormProps`, documented as: keeps the submit visible but disabled; `onSubmit` must still validate, because the keyboard shortcut submits the form;
  - pass `disabled: submitDisabled` in the four `submit: { ... }` objects (header and footer, embedded and page layouts).
- `requestSubmit` (`CrudForm.tsx:2737-2742`, which fields call through `onSubmitRequest` for the Ctrl/Cmd+Enter shortcut) returns early while `submitDisabled` is true, so the button and the shortcut agree.
- No change to `FormActionButtons`.

## Specification

- [x] N/A (minor change, no spec needed)

## Testing

- Unit test in `packages/ui/src/backend/__tests__/`: render `CrudForm` with `submitDisabled`, assert the header and footer submit buttons are `disabled`, and assert Ctrl+Enter does not call `onSubmit`. Without the prop, behaviour is unchanged.
- `yarn test --filter @open-mercato/ui`, `yarn typecheck`.

## Linked issues

None found.
