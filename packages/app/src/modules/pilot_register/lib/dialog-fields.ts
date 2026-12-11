// Field checks of the operator's action dialogs (#999): the fields each action requires before it is sent, and the
// fields a validation error of the API names, so the dialog shows a message on the field instead of a generic one.

export type DialogField = 'agreedTierLabel' | 'reason'

export type DialogAction = 'edit' | 'mark-paid' | 'extend' | 'end' | 'staging-pilot'

/** The required fields of `action` that are empty in `values` (blank after trimming), in display order. */
export function missingFields(
  action: DialogAction,
  values: { readonly agreedTierLabel: string; readonly reason: string },
): DialogField[] {
  const missing: DialogField[] = []
  if (action === 'mark-paid' && values.agreedTierLabel.trim() === '') missing.push('agreedTierLabel')
  if (action !== 'mark-paid' && values.reason.trim() === '') missing.push('reason')
  return missing
}

const DIALOG_FIELDS: readonly string[] = ['agreedTierLabel', 'reason']

function isDialogField(value: unknown): value is DialogField {
  return typeof value === 'string' && DIALOG_FIELDS.includes(value)
}

/**
 * The dialog fields named by a failed API call's validation details (the zod issues of a 400 `Validation failed`,
 * which the platform client copies onto the thrown error as `details`), without duplicates. Anything else: none.
 */
export function invalidFields(error: unknown): DialogField[] {
  const details = (error as { details?: unknown } | null)?.details
  if (!Array.isArray(details)) return []
  const fields = new Set<DialogField>()
  for (const detail of details as unknown[]) {
    const path = (detail as { path?: unknown } | null)?.path
    const first: unknown = Array.isArray(path) ? path[0] : undefined
    if (isDialogField(first)) fields.add(first)
  }
  return [...fields]
}
