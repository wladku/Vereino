// The model behind `ErrorSummary` and `FieldErrorMessage` (R04.1–R04.3 of `docs/ux-concept/references.md`; #490): a
// member or public form keeps its submit button enabled, and a submit with missing or wrong input lists every problem
// at the top of the form, shows the same text under the field and moves the focus to the first field to fix. #1331
// extends it to every form of the app (panel, member and public pages) and to groups of inputs.

/** One problem of a form: the `id` of the field to fix and the message, already translated. */
export type FieldProblem = { fieldId: string; message: string }

/** The element `id` of a field's error message, which the field names in `aria-describedby`. */
export function fieldErrorId(fieldId: string): string {
  return `${fieldId}-error`
}

/** The message of a field's first problem, or `null` when the field has none. */
export function problemOf(problems: readonly FieldProblem[], fieldId: string): string | null {
  return problems.find((problem) => problem.fieldId === fieldId)?.message ?? null
}

/**
 * The accessibility attributes of a field: invalid and described by its error message when it has a problem, otherwise
 * described by `describedBy` (a hint) if given.
 */
export function fieldProblemProps(
  problems: readonly FieldProblem[],
  fieldId: string,
  describedBy?: string,
): { 'aria-invalid'?: true; 'aria-describedby'?: string } {
  if (problemOf(problems, fieldId) === null) return describedBy ? { 'aria-describedby': describedBy } : {}
  return {
    'aria-invalid': true,
    'aria-describedby': [describedBy, fieldErrorId(fieldId)].filter(Boolean).join(' '),
  }
}

/**
 * A form's problems with the one a refused save named (a 422 with a `field`; #1331): the form's own problems, and the
 * server's at its field unless that field already has one of its own, in the order of `fieldIds` (the fields' ids as
 * the form shows them; an id outside it goes last).
 */
export function withServerProblem(
  own: readonly FieldProblem[],
  server: FieldProblem | null,
  fieldIds: readonly string[],
): FieldProblem[] {
  if (!server || own.some((problem) => problem.fieldId === server.fieldId)) return [...own]
  const rank = (fieldId: string) => {
    const index = fieldIds.indexOf(fieldId)
    return index === -1 ? fieldIds.length : index
  }
  return [...own, server].sort((a, b) => rank(a.fieldId) - rank(b.fieldId))
}

/** A focusable element; `scrollIntoView` and `querySelector` exist on every DOM element, not on the test fakes. */
type Focusable = {
  focus: (options?: { preventScroll?: boolean }) => void
  scrollIntoView?: (options?: { block?: 'center' | 'nearest' }) => void
}
type FocusTarget = Focusable & {
  getAttribute?: (name: string) => string | null
  querySelector?: (selector: string) => Focusable | null
}
type FocusRoot = { getElementById: (id: string) => FocusTarget | null }

/** The attribute that marks a group of inputs (weekday chips, a radio group, a picker without an `id` of its own). */
export const FIELD_GROUP_ATTRIBUTE = 'data-field-group'

const GROUP_FOCUSABLE =
  'input:not([disabled]), button:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Moves the focus to the field with the given `id`, scrolled to the middle of the screen so a sticky header on a
 * phone does not cover it; false when the page has no such field (or no document). A group (an element carrying
 * `FIELD_GROUP_ATTRIBUTE`, such as a fieldset of weekday buttons) passes the focus to its first enabled control.
 */
export function focusField(fieldId: string, root: FocusRoot | undefined = globalThis.document): boolean {
  const field = root?.getElementById(fieldId)
  if (!field) return false
  const isGroup = field.getAttribute?.(FIELD_GROUP_ATTRIBUTE) != null
  const target = (isGroup ? field.querySelector?.(GROUP_FOCUSABLE) : null) ?? field
  target.scrollIntoView?.({ block: 'center' })
  target.focus({ preventScroll: true })
  return true
}

/** Moves the focus to the field of the first problem; false when there is none. */
export function focusFirstProblem(problems: readonly FieldProblem[], root?: FocusRoot): boolean {
  const first = problems[0]
  return first ? focusField(first.fieldId, root) : false
}

/** The click handler of a summary link: keeps the address as it is and moves the focus to the field instead. */
export function focusOnClick(fieldId: string, root?: FocusRoot): (event: { preventDefault: () => void }) => void {
  return (event) => {
    event.preventDefault()
    focusField(fieldId, root)
  }
}
