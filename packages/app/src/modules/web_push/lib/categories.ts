// The push allow-list (web push spec *Domain Vocabulary* → Category, Allow-list; REQ-WP05, DD-WP04; #1123). Only an
// in-app notification whose type is listed here is copied to a push; its lock-screen text comes from the entry's
// template and the entry's closed list of parameters (`lib/push-copy.ts`). Phase 1 lists `session_changes` only; the
// other categories exist so a person's preferences are complete from the first day (Q-WP07: all on).

export const PUSH_CATEGORIES = ['session_changes', 'messages', 'attendance', 'lifts', 'reminders'] as const

export type PushCategory = (typeof PUSH_CATEGORIES)[number]

export type PushCategories = Record<PushCategory, boolean>

/** One allow-listed notification type. */
export type AllowListEntry = {
  category: PushCategory
  /** The template key under `web_push.push.<template>` (title and body). */
  template: string
  /** The only notification variables the template may read (DD-WP04); every other variable is ignored. */
  params: readonly string[]
  /** A session change: urgent when the session starts within 12 hours (`lib/urgency.ts`). */
  sessionChange: boolean
  /**
   * Another template for the same type, chosen by the notification's `titleKey` (a key the sending module sets in
   * code, never person-written text): a restored session is sent as `activities.occurrence_moved` with its own title.
   */
  variants?: Readonly<Record<string, { template: string; params: readonly string[] }>>
}

export const PUSH_ALLOW_LIST: Readonly<Record<string, AllowListEntry>> = {
  'activities.occurrence_cancelled': {
    category: 'session_changes',
    template: 'occurrenceCancelled',
    params: ['activity', 'date', 'time'],
    sessionChange: true,
  },
  'activities.occurrence_moved': {
    category: 'session_changes',
    template: 'occurrenceMoved',
    params: ['activity', 'to'],
    sessionChange: true,
    // #1136: a restore reads "{activity} · {date}" — no `to`, so no staff-typed venue name.
    variants: {
      'activities.notifications.occurrenceMoved.restoredTitle': {
        template: 'occurrenceRestored',
        params: ['activity', 'date'],
      },
    },
  },
}

/** The allow-list entry of a notification type, or null: a type not on the list is never pushed. */
export function allowListEntry(type: string): AllowListEntry | null {
  return Object.prototype.hasOwnProperty.call(PUSH_ALLOW_LIST, type) ? PUSH_ALLOW_LIST[type] : null
}

/** The entry with the template and parameters of its variant for `titleKey`, or the entry itself. */
export function entryForTitleKey(entry: AllowListEntry, titleKey: string | null | undefined): AllowListEntry {
  const variants = entry.variants
  if (!titleKey || !variants || !Object.prototype.hasOwnProperty.call(variants, titleKey)) return entry
  const variant = variants[titleKey]
  return { ...entry, template: variant.template, params: variant.params }
}

/** The categories of a new preferences row: all on (Q-WP07). */
export function defaultCategories(): PushCategories {
  return { session_changes: true, messages: true, attendance: true, lifts: true, reminders: true }
}

function isCategory(key: string): key is PushCategory {
  return (PUSH_CATEGORIES as readonly string[]).includes(key)
}

/**
 * A stored or submitted categories object merged over the defaults; null when it holds an unknown key or a value that
 * is not a boolean (the route answers 400).
 */
export function mergeCategories(base: PushCategories, input: unknown): PushCategories | null {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return null
  const merged: PushCategories = { ...base }
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (!isCategory(key) || typeof value !== 'boolean') return null
    merged[key] = value
  }
  return merged
}

/** A stored categories value read leniently: unknown keys and non-boolean values fall back to the defaults. */
export function storedCategories(value: unknown): PushCategories {
  const result = defaultCategories()
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return result
  for (const [key, flag] of Object.entries(value as Record<string, unknown>)) {
    if (isCategory(key) && typeof flag === 'boolean') result[key] = flag
  }
  return result
}
