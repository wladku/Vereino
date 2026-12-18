// The lock-screen text of a push (web push spec DD-WP04, REQ-WP07, Q-WP09; #1123): only the allow-list entry's
// template and its closed list of parameters, read from the notification's own variables. No other variable (the
// actor's `name`, the free-text `reason`) is ever read, and a template whose parameter is missing falls back to the
// generic text. The payload stays far below the 1 kB the spec allows (`PAYLOAD_MAX_BYTES`).
import type { AllowListEntry, PushCategory } from './categories'

export type Translate = (key: string, fallback: string, params?: Record<string, string>) => string

export type PushPayload = {
  v: 1
  /** The delivery row (the click report names it). */
  id: string
  category: PushCategory | 'test' | 'collapsed'
  title: string
  body: string
  url: string
  tag: string
  urgent: boolean
}

export const PAYLOAD_MAX_BYTES = 1024
const TITLE_MAX = 60
const BODY_MAX = 160
const PARAM_MAX = 80
/** The club's short name in front of a linked person's title (D-054 §3): short enough to leave room for the text. */
const CLUB_MAX = 24

const KEY = 'web_push.push'

/** English fallbacks of the templates; the catalogs hold the translations. */
const TEMPLATES: Readonly<Partial<Record<string, { title: string; body: string }>>> = {
  occurrenceCancelled: { title: 'Session cancelled', body: '{activity} · {date} {time}' },
  occurrenceMoved: { title: 'Session moved', body: '{activity} · now {to}' },
  occurrenceRestored: { title: 'Session takes place after all', body: '{activity} · {date}' },
  // Phase 2 (#1124): fixed texts without any parameter — no sender, no ward, no message text (DD-WP04, REQ-WP07).
  message: { title: 'New message', body: 'You have a new message in Vereino' },
  attendanceRequest: { title: 'Please answer', body: 'Confirm attendance at a session in Vereino' },
  lift: { title: 'Lifts', body: 'There is news about a lift in Vereino' },
  // Absence notices spec REQ-AN09 (#1421): the coach's notice — first name and the session's day and time only.
  absenceReported: { title: 'Absence', body: '{firstName} · {date} {time}' },
  // Coach substitutions spec REQ-CS09 (#1581, #1605) and Q-CS06 (#1636): the activity, day and time only, never the
  // note or a name. A template missing here renders the generic text (#1636 found the cover ones missing).
  coverOffered: { title: 'Cover needed', body: '{activity} · {date} {time}' },
  coverAccepted: { title: 'A colleague takes over a session', body: '{activity} · {date} {time}' },
  coverConfirmed: { title: 'Your session is covered', body: '{activity} · {date} {time}' },
  coverWithdrawn: { title: 'Cover no longer needed', body: '{activity} · {date} {time}' },
  substitutionAssigned: { title: 'You lead a session', body: '{activity} · {date} {time}' },
  // Phase 3 (#1125): reminders. The medical one names neither the person nor the exam (spec *Security* → content
  // minimisation); the SZSP and pilot ones say only that a reminder waits.
  reminder: { title: 'Reminder', body: 'You have a reminder — open Vereino' },
  medicalReminder: { title: 'Reminder', body: 'You have a reminder about documents — open Vereino' },
  // #1697: a club document waits for a confirmation; names neither the document nor a child.
  documentReminder: { title: 'Document to confirm', body: 'The club asks you to confirm a document — open Vereino' },
}

/** A linked person's title: the club's short name in front (D-054 §3). */
export const CLUB_TITLE = '{club}: {title}'
export const GENERIC_COPY = { title: 'Vereino', body: 'You have a new notification in Vereino' }
export const TEST_COPY = { title: 'Vereino', body: 'Push notifications work' }
/** The one notice that stands for the pushes over a person's hourly cap (REQ-WP09). */
export const COLLAPSED_COPY = { title: 'Vereino', body: 'You have new notifications in Vereino' }

/** One line of plain text: control characters removed, whitespace collapsed, cut to `max` characters. */
export function cleanText(value: string, max: number): string {
  const flat = value
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

/** A `YYYY-MM-DD` date as a short day in the locale ("Thu, 3 Dec" / "czw., 3 gru"); any other value unchanged. */
export function shortDate(value: string, locale: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const date = new Date(`${value}T12:00:00Z`)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    date,
  )
}

/** The entry's parameters read from the notification variables, or null when any is missing or blank. */
export function templateParams(
  entry: AllowListEntry,
  variables: Record<string, unknown> | null | undefined,
  locale: string,
): Record<string, string> | null {
  const params: Record<string, string> = {}
  for (const name of entry.params) {
    const raw = variables?.[name]
    if (typeof raw !== 'string' || raw.trim() === '') return null
    params[name] = cleanText(name === 'date' ? shortDate(raw, locale) : raw, PARAM_MAX)
  }
  return params
}

/**
 * The club's short name for a linked person's push (guardian account spec DD-GA12, REQ-GA08; D-054 §3; #1219): read from
 * the title variable `variable` only when the title key is the club variant (ends in `suffix`), cleaned like a parameter;
 * null for every other notification, so an unlinked person's push stays as it was. `suffix` and `variable` are
 * foundation's `CLUB_TITLE_SUFFIX` and `CLUB_TITLE_VARIABLE`.
 */
export function clubForTitle(
  titleKey: string | null | undefined,
  titleVariables: Record<string, unknown> | null | undefined,
  marker: { suffix: string; variable: string },
): string | null {
  if (!titleKey || !titleKey.endsWith(marker.suffix)) return null
  const raw = titleVariables?.[marker.variable]
  if (typeof raw !== 'string') return null
  const club = cleanText(raw, CLUB_MAX)
  return club === '' ? null : club
}

/**
 * The title and body of a push for an allow-listed notification, in the translator's language; with `club` (from
 * `clubForTitle`) the title reads "{club}: {title}", cut to the same 60 characters so the club name always shows.
 */
export function renderPushCopy(
  t: Translate,
  entry: AllowListEntry,
  variables: Record<string, unknown> | null | undefined,
  locale: string,
  club: string | null = null,
): { title: string; body: string } {
  // A registered entry (#1700) brings its own catalogue key and fallbacks; a built-in one reads `web_push.push.*`.
  const template = entry.copy ?? TEMPLATES[entry.template]
  const key = entry.copy ? entry.copy.key : `${KEY}.${entry.template}`
  const params = template ? templateParams(entry, variables, locale) : null
  const copy =
    !template || !params
      ? genericCopy(t)
      : {
          title: cleanText(t(`${key}.title`, template.title, params), TITLE_MAX),
          body: cleanText(t(`${key}.body`, template.body, params), BODY_MAX),
        }
  if (!club) return copy
  return { ...copy, title: cleanText(t(`${KEY}.clubTitle`, CLUB_TITLE, { club, title: copy.title }), TITLE_MAX) }
}

export function genericCopy(t: Translate): { title: string; body: string } {
  return {
    title: t(`${KEY}.generic.title`, GENERIC_COPY.title),
    body: t(`${KEY}.generic.body`, GENERIC_COPY.body),
  }
}

export function testCopy(t: Translate): { title: string; body: string } {
  return { title: t(`${KEY}.test.title`, TEST_COPY.title), body: t(`${KEY}.test.body`, TEST_COPY.body) }
}

export function collapsedCopy(t: Translate): { title: string; body: string } {
  return {
    title: t(`${KEY}.collapsed.title`, COLLAPSED_COPY.title),
    body: t(`${KEY}.collapsed.body`, COLLAPSED_COPY.body),
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Where a tap opens (REQ-WP07): the notification's own link when it is a path of this origin, else the session page of
 * a session notification, else the member home. Never another origin.
 */
export function pushUrl(notification: {
  linkHref?: string | null
  sourceEntityType?: string | null
  sourceEntityId?: string | null
}): string {
  const href = notification.linkHref ?? ''
  if (href.startsWith('/') && !href.startsWith('//') && !href.includes('\\')) return href
  if (notification.sourceEntityType === 'activities:occurrence' && UUID.test(notification.sourceEntityId ?? '')) {
    return `/club/occurrences/${String(notification.sourceEntityId)}`
  }
  return '/club'
}

const SESSION_PAGE = /^\/club\/occurrences\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:[/?#]|$)/i

/**
 * What a push's `Topic` and tag group by (`AllowListEntry.topic`): for `session` the session the notification is about —
 * its source when that is a session, else the session page it links to (a lift or an attendance notice), else its own
 * source; for `source` its own source. Null without any (the row's own id is the tag then).
 */
export function pushTopicKey(
  group: 'session' | 'source',
  notification: { linkHref?: string | null; sourceEntityType?: string | null; sourceEntityId?: string | null },
): string | null {
  const source = notification.sourceEntityId ? notification.sourceEntityId : null
  if (group === 'source') return source
  if (notification.sourceEntityType === 'activities:occurrence' && source) return source
  const linked = SESSION_PAGE.exec(notification.linkHref ?? '')
  return linked ? linked[1].toLowerCase() : source
}

/** The payload as sent, or null when it would exceed `PAYLOAD_MAX_BYTES` (never expected: every text is capped). */
export function serializePayload(payload: PushPayload): string | null {
  const text = JSON.stringify(payload)
  return Buffer.byteLength(text, 'utf8') <= PAYLOAD_MAX_BYTES ? text : null
}
