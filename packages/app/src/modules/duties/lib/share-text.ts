// The text a coach or coordinator copies into the group chat for a session's unfilled duties (volunteer duty spec S-D2,
// D09 "Vereino works alongside the group chat", REQ-VD13; phase 3, #1128). Built in the browser from the slots' names,
// windows and free places only: the input type carries no volunteer, no phone and no notes, so the text cannot name
// anyone. The wording comes from the catalogs through the caller's `lines`.

export type ShareSlot = { name: string; startsAt: string; endsAt: string; free: number }

export type ShareLines = {
  /** "Dyżury — {activity} {date}". */
  heading: string
  /** "{slot} {from}–{to}: {free} wolne" for one slot. */
  slot: (slot: ShareSlot) => string
  /** "Zapisy w Vereino: {link}". */
  footer: string
}

/** The slots still looking for volunteers, earliest first (a full slot is left out). */
export function shareSlots<T extends ShareSlot>(slots: readonly T[]): T[] {
  return slots
    .filter((slot) => slot.free > 0)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.name.localeCompare(b.name))
}

/** The share text: the heading, one line per slot with free places, the link; null when nothing looks for help. */
export function buildShareText(slots: readonly ShareSlot[], lines: ShareLines): string | null {
  const open = shareSlots(slots)
  if (open.length === 0) return null
  return [lines.heading, ...open.map((slot) => lines.slot(slot)), lines.footer].join('\n')
}
