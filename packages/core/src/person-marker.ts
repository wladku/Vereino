// Child colours of the new app style (`.ai/specs/2026-12-30-vereino-new-app-style.md`, REQ-VS04; #2162): every ward of
// a guardian gets a colour of a fixed five-colour palette, by the ward list's display order, derived at display time and
// never stored. The palette has no yellow, amber, orange, green or red, so a child never reads as a status or as the
// yellow "waits for your decision" signal (DD-VS05). The colour is always shown with the child's initial or name. Pure.

/** How many colours the palette has; the 6th ward starts again at 1. */
export const PERSON_PALETTE_SIZE = 5

/** A palette slot, 1 … 5: the CSS tokens `--person-<n>` and `--person-<n>-foreground`. */
export type PersonMarkerIndex = 1 | 2 | 3 | 4 | 5

/**
 * The palette slot of `personId` in the guardian's ward list (display order), or null when the person is not in it
 * (a neutral marker then).
 */
export function personMarkerIndex(wardIds: readonly string[], personId: string): PersonMarkerIndex | null {
  const position = wardIds.indexOf(personId)
  if (position < 0) return null
  return ((position % PERSON_PALETTE_SIZE) + 1) as PersonMarkerIndex
}

/** The initial a marker shows: the first letter of the name, upper case, or `?` for an empty name. */
export function personInitial(name: string): string {
  const point = name.trim().codePointAt(0)
  return point === undefined ? '?' : String.fromCodePoint(point).toLocaleUpperCase()
}
