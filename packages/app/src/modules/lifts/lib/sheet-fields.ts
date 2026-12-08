// Client-side checks of the lift sheets (#1308): a missing pickup place or time is named at its field before any
// request, and a refusal without a known code never shows the server's untranslated text.

export type SheetField = 'place' | 'time' | 'returnTime'

/** The fields the open sheet shows and requires. */
export type SheetFieldNeeds = Record<SheetField, boolean>

/** The required fields of the sheet that are still empty (blank text counts as empty), in form order. */
export function missingSheetFields(values: Record<SheetField, string>, needs: SheetFieldNeeds): SheetField[] {
  const order: SheetField[] = ['place', 'time', 'returnTime']
  return order.filter((field) => needs[field] && values[field].trim() === '')
}

export type RefusalText = { message: string } | { key: 'lifts.sheet.invalid' | 'lifts.section.writeError' }

/**
 * What a refused write shows. A coded refusal carries a message the server translated for the request; anything
 * else (the platform's "Validation failed" 400, a 500) gets a catalog text instead of the raw server text.
 */
export function refusalText(outcome: { status: number; code: string | null; message: string | null }): RefusalText {
  if (outcome.code && outcome.message) return { message: outcome.message }
  return { key: outcome.status === 400 ? 'lifts.sheet.invalid' : 'lifts.section.writeError' }
}
