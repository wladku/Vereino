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

const KEY = 'web_push.push'

/** English fallbacks of the templates; the catalogs hold the translations. */
const TEMPLATES: Readonly<Partial<Record<string, { title: string; body: string }>>> = {
  occurrenceCancelled: { title: 'Session cancelled', body: '{activity} · {date} {time}' },
  occurrenceMoved: { title: 'Session moved', body: '{activity} · now {to}' },
  occurrenceRestored: { title: 'Session takes place after all', body: '{activity} · {date}' },
}

export const GENERIC_COPY = { title: 'Vereino', body: 'You have a new notification in Vereino' }
export const TEST_COPY = { title: 'Vereino', body: 'Push notifications work' }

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

/** The title and body of a push for an allow-listed notification, in the translator's language. */
export function renderPushCopy(
  t: Translate,
  entry: AllowListEntry,
  variables: Record<string, unknown> | null | undefined,
  locale: string,
): { title: string; body: string } {
  const template = TEMPLATES[entry.template]
  const params = template ? templateParams(entry, variables, locale) : null
  if (!template || !params) return genericCopy(t)
  return {
    title: cleanText(t(`${KEY}.${entry.template}.title`, template.title, params), TITLE_MAX),
    body: cleanText(t(`${KEY}.${entry.template}.body`, template.body, params), BODY_MAX),
  }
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

/** The payload as sent, or null when it would exceed `PAYLOAD_MAX_BYTES` (never expected: every text is capped). */
export function serializePayload(payload: PushPayload): string | null {
  const text = JSON.stringify(payload)
  return Buffer.byteLength(text, 'utf8') <= PAYLOAD_MAX_BYTES ? text : null
}
