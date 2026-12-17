// The push allow-list (web push spec *Domain Vocabulary* → Category, Allow-list; REQ-WP05, DD-WP04; #1123). Only an
// in-app notification whose type is listed here is copied to a push; its lock-screen text comes from the entry's
// template and the entry's closed list of parameters (`lib/push-copy.ts`). Phase 1 listed `session_changes`; phase 2
// (#1124) adds `messages`, `attendance` and `lifts`, phase 3 (#1125) `reminders`; their pushes carry no parameter (the
// category's generic text; the medical reminder names neither the person nor the exam; the absence notice to a coach
// names the first name and the session time only, #1421). Every category exists from the
// first day so a person's preferences are complete (Q-WP07: all on).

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
  /**
   * What the push's `Topic` (and the notice's tag) groups by, so a newer push replaces an older one of the same group
   * (`lib/push-copy.ts` `pushTopicKey`): `session` = the session the notification is about (its source, or the session
   * page it links to); `source` = the notification's own source record (a message: the stored notification names no
   * thread, and one tag per category would replace an unread message notice without a sound, as `sw.js` never
   * re-notifies).
   */
  topic: PushTopicGroup
}

export type PushTopicGroup = 'session' | 'source'

/**
 * The lift notices pushed (web push spec *Domain Vocabulary* → Allow-list): every kind except `session_cancelled` and
 * `session_moved`, whose session already has its own push.
 */
export const PUSHED_LIFT_KINDS = [
  'request_new',
  'request_open',
  'agreed',
  'declined',
  'proposed',
  'proposal_declined',
  'withdrawn',
  'ended',
  'returned',
  'changed',
  'confirmed',
  'disabled',
] as const

function liftsEntries(): Record<string, AllowListEntry> {
  const entries: Record<string, AllowListEntry> = {}
  for (const kind of PUSHED_LIFT_KINDS) {
    entries[`lifts.${kind}`] = {
      category: 'lifts',
      template: 'lift',
      params: [],
      sessionChange: false,
      topic: 'session',
    }
  }
  return entries
}

function reminder(template: 'reminder' | 'medicalReminder' | 'documentReminder'): AllowListEntry {
  return { category: 'reminders', template, params: [], sessionChange: false, topic: 'source' }
}

function coverEntry(
  template: 'coverOffered' | 'coverAccepted' | 'coverConfirmed' | 'coverWithdrawn' | 'substitutionAssigned',
): AllowListEntry {
  return {
    category: 'session_changes',
    template,
    params: ['activity', 'date', 'time'],
    sessionChange: false,
    topic: 'session',
  }
}

export const PUSH_ALLOW_LIST: Readonly<Record<string, AllowListEntry>> = {
  'activities.occurrence_cancelled': {
    category: 'session_changes',
    template: 'occurrenceCancelled',
    params: ['activity', 'date', 'time'],
    sessionChange: true,
    topic: 'session',
  },
  'activities.occurrence_moved': {
    category: 'session_changes',
    template: 'occurrenceMoved',
    params: ['activity', 'to'],
    sessionChange: true,
    topic: 'session',
    // #1136: a restore reads "{activity} · {date}" — no `to`, so no staff-typed venue name.
    variants: {
      'activities.notifications.occurrenceMoved.restoredTitle': {
        template: 'occurrenceRestored',
        params: ['activity', 'date'],
      },
    },
  },
  // Coach substitutions spec REQ-CS09 (#1581): "Cover needed · Żaki · 2026-12-15 17:00" — the activity, day and time,
  // never the note or a name; not a session change (the session itself did not move).
  'activities.cover_offered': coverEntry('coverOffered'),
  'activities.cover_accepted': coverEntry('coverAccepted'),
  'activities.cover_confirmed': coverEntry('coverConfirmed'),
  // #1605: the acceptor of a request the requester withdrew — the cover is no longer needed.
  'activities.cover_withdrawn': coverEntry('coverWithdrawn'),
  // Q-CS06 (#1636): the substitute of a session — assigned directly or by a coordinator's confirmation — must know;
  // the same text rule as the cover entries. Never the acting user (the notice already leaves them out).
  'activities.substitution_assigned': coverEntry('substitutionAssigned'),
  'communication.reply': {
    category: 'messages',
    template: 'message',
    params: [],
    sessionChange: false,
    topic: 'source',
  },
  'communication.announcement': {
    category: 'messages',
    template: 'message',
    params: [],
    sessionChange: false,
    topic: 'source',
  },
  'activities.guardian_confirmation_needed': {
    category: 'attendance',
    template: 'attendanceRequest',
    params: [],
    sessionChange: false,
    topic: 'session',
  },
  // Absence notices spec REQ-AN09 (#1421): "Absence · Jan · Tue 17:00" — the first name and the session's day and time,
  // never the surname or the category (D-053).
  'activities.absence_notice_reported': {
    category: 'attendance',
    template: 'absenceReported',
    params: ['firstName', 'date', 'time'],
    sessionChange: false,
    topic: 'session',
  },
  ...liftsEntries(),
  // Phase 3 (#1125): the medical certificate reminders (`people`), the SZSP planning digest (`activities`) and the
  // club's pilot reminder (`pilot_register`; not `operator_pilot_ending`, an e-mail to the operator). Since #1529 the
  // club's end reminder is `club_core`'s club access state notice `club_core.access_ending`; the old type stays listed
  // (registered by `club_core`) for one deprecation window.
  'people.medical_expiring': reminder('medicalReminder'),
  'people.medical_expired': reminder('medicalReminder'),
  'activities.szsp_planning_due': reminder('reminder'),
  // REQ-AN10 (#1421): "is … back?" — the generic reminder text, no name.
  'activities.absence_notice_return_check': reminder('reminder'),
  'pilot_register.pilot_ending': reminder('reminder'),
  'club_core.access_ending': reminder('reminder'),
  // Participation declarations spec *Notifications* (D-066, #1697): "the club asks you to confirm a document" —
  // generic, no child's name and no document title (D-053).
  'club_documents.confirmation_requested': reminder('documentReminder'),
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

/** The categories a person can choose in this club (`GET /api/web_push/config`): `lifts` only while the club has lifts on. */
export function shownCategories(liftsEnabled: boolean): PushCategory[] {
  return PUSH_CATEGORIES.filter((category) => category !== 'lifts' || liftsEnabled)
}
