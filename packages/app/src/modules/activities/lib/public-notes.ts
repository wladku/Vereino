// The organiser's public notes on a one-off event (#1576; owner decision item 7 on #1541, 2026-12-13): the practical
// notes a guest of the public Events page P-06 needs — who may enter, the start, how to sign up, the entry fee. Plain
// text, at most `PUBLIC_NOTES_MAX` characters after trimming, an empty text stored as null. Only a one-off activity
// carries them; the internal `Activity.description` stays internal and is never published. Pure, so the commands,
// the forms and their tests share one rule.

/** The longest notes a one-off event keeps (characters after trimming). */
export const PUBLIC_NOTES_MAX = 2000

/**
 * The longest text the request schema accepts before the command's own 422: a payload above it is refused as invalid
 * input (400) without being trimmed or stored.
 */
export const PUBLIC_NOTES_INPUT_MAX = 20_000

export type PublicNotesErrorCode = 'public_notes_too_long' | 'public_notes_requires_one_off'

/**
 * The stored form of submitted notes: line breaks as `\n`, trimmed, an empty text as null; undefined (not submitted)
 * stays undefined, so an update leaves the stored notes untouched.
 */
export function normalizePublicNotes(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  const text = value.replace(/\r\n?/g, '\n').trim()
  return text === '' ? null : text
}

/**
 * Why notes may not be stored on an activity, or null when they may: longer than `PUBLIC_NOTES_MAX`, or on a
 * recurring activity (a series has no public notes; a regular session is out of scope).
 */
export function publicNotesError(notes: string | null, recurrenceRule: string | null): PublicNotesErrorCode | null {
  if (notes === null) return null
  if (notes.length > PUBLIC_NOTES_MAX) return 'public_notes_too_long'
  return recurrenceRule ? 'public_notes_requires_one_off' : null
}
