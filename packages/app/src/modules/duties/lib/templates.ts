// Duty templates (volunteer duty spec *Proposed Solution* 8, *Data Models* → `duties_templates`, REQ-VD09; phase 2,
// #1127): a section's named list of up to 12 duties, each placed relative to a session's start. Applying a template to
// a session expands every item into an independent slot window; an item whose window breaks the slot window rule is
// named in the refusal. Pure, time is a parameter (engineering standards S3.5).
import { windowProblem, type Audience, type SessionWindow, type Window } from './rules'

export const TEMPLATE_ITEMS_MIN = 1
export const TEMPLATE_ITEMS_MAX = 12
/** An item starts at most 12 h before or after the session's start. */
export const START_OFFSET_MIN = -720
export const START_OFFSET_MAX = 720
export const DURATION_MIN = 15
export const DURATION_MAX = 720

export type TemplateItem = {
  name: string
  capacity: number
  /** Minutes from the session's start to the slot's start (negative: before it). */
  startOffsetMinutes: number
  durationMinutes: number
  audience: Audience
  notes?: string | null
}

const MINUTE = 60_000

/** The window of one item on a session: `session.startAt + offset` for `duration`. */
export function itemWindow(item: Pick<TemplateItem, 'startOffsetMinutes' | 'durationMinutes'>, start: Date): Window {
  const startsAt = new Date(start.getTime() + item.startOffsetMinutes * MINUTE)
  return { startsAt, endsAt: new Date(startsAt.getTime() + item.durationMinutes * MINUTE) }
}

export type ExpandedItem = { item: TemplateItem; window: Window }

export type Expansion =
  | { ok: true; slots: ExpandedItem[] }
  | { ok: false; reason: 'window_invalid' | 'started'; index: number; name: string }

/**
 * Every item of a template as a slot window on `session`, in the template's order. Refuses at the first item whose
 * window breaks the slot window rule (`window_invalid`) or starts at or before `now` (`started`), naming it.
 */
export function expandTemplate(items: readonly TemplateItem[], session: SessionWindow, now: Date): Expansion {
  const slots: ExpandedItem[] = []
  for (const [index, item] of items.entries()) {
    const window = itemWindow(item, session.startAt)
    if (windowProblem(window, session)) return { ok: false, reason: 'window_invalid', index, name: item.name }
    if (window.startsAt.getTime() <= now.getTime()) return { ok: false, reason: 'started', index, name: item.name }
    slots.push({ item, window })
  }
  return { ok: true, slots }
}

/** Two template names collide when they match ignoring case and surrounding or repeated spaces. */
export function templateNameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pl')
}

/** The total number of people a template asks for (the preview's sum). */
export function templatePeople(items: readonly Pick<TemplateItem, 'capacity'>[]): number {
  return items.reduce((sum, item) => sum + item.capacity, 0)
}

/** Reads the stored JSON text of a template's items; anything unreadable is an empty list. */
export function parseItems(raw: string | null | undefined): TemplateItem[] {
  if (!raw) return []
  try {
    const value: unknown = JSON.parse(raw)
    return Array.isArray(value) ? (value as TemplateItem[]) : []
  } catch {
    return []
  }
}

/** The stored JSON text of a template's items (notes trimmed, blank notes dropped). */
export function serializeItems(items: readonly TemplateItem[]): string {
  return JSON.stringify(
    items.map((item) => {
      const notes = (item.notes ?? '').trim()
      return {
        name: item.name.trim(),
        capacity: item.capacity,
        startOffsetMinutes: item.startOffsetMinutes,
        durationMinutes: item.durationMinutes,
        audience: item.audience,
        ...(notes ? { notes } : {}),
      }
    }),
  )
}
