// The personal calendar subscription feed (calendar subscription feed spec, E56; phase 1 #1827): the pure rules and the
// iCalendar (RFC 5545) writer. The feed window (DD-CF05, Q-CF05), the perspectives a phase accepts, the address forms
// (`https://…`, `webcal://…`, Google's "add by URL" link), the event title, status and description rules (DD-CF06,
// DD-CF10, *Domain Vocabulary*), the expiry reminder (DD-CF04, Q-CF07), and the document itself: text escaping, CRLF
// line ends and lines folded at 75 octets. No dependency (Q-CF12): every line here is unit-tested.
import { addCalendarDays, type CalendarDate } from '@vereino/core'

/** DI token of the `activities_calendar_feeds` token-link service (`di.ts`, DD-CF03). */
export const ACTIVITIES_CALENDAR_FEEDS = 'activities.calendarFeeds'

/** Days before today the feed still lists (Q-CF05). */
export const CALENDAR_FEED_DAYS_BACK = 14
/** Days after today the feed lists (Q-CF05): today plus 62 days ahead. */
export const CALENDAR_FEED_DAYS_AHEAD = 62
/** Time to live of a feed address (Q-CF07): 365 days; renewing it means reissuing it. */
export const CALENDAR_FEED_TTL_MS = 365 * 24 * 60 * 60 * 1000
/** During the last days of its life the feed carries one reminder event (DD-CF04). */
export const CALENDAR_FEED_REMINDER_DAYS = 14
/** A fixed domain of every `UID`, so a change of the club's address keeps every event's identity (DD-CF10). */
export const CALENDAR_FEED_UID_DOMAIN = 'vereino'
/** How often the feed asks a client to refresh (`REFRESH-INTERVAL`, `X-PUBLISHED-TTL`). */
export const CALENDAR_FEED_REFRESH = 'PT2H'

/** `VEREINO_CALENDAR_FEEDS` (DD-CF08): only `on` (any case) turns the feed on; unset means off. */
export function calendarFeedsEnabled(env: Record<string, string | undefined>): boolean {
  return (env.VEREINO_CALENDAR_FEEDS ?? '').trim().toLowerCase() === 'on'
}

/** Every perspective of the data model; `coach` is accepted since phase 2 (#1852). */
export const CALENDAR_FEED_PERSPECTIVES = ['self', 'wards', 'coach'] as const
export type CalendarFeedPerspective = (typeof CALENDAR_FEED_PERSPECTIVES)[number]
/** The perspectives create and update accept: all three since phase 2 (#1852); `coach` also needs `activities.coach`. */
export const CALENDAR_FEED_PHASE_PERSPECTIVES: readonly CalendarFeedPerspective[] = CALENDAR_FEED_PERSPECTIVES
/** The feature the `coach` perspective needs on create, on update and on every read (REQ-CF03). */
export const CALENDAR_FEED_COACH_FEATURE = 'activities.coach'

/** The club-zone dates the feed covers around `today` (Q-CF05): 77 days, today included. */
export function calendarFeedWindow(today: CalendarDate): { from: CalendarDate; to: CalendarDate } {
  return {
    from: addCalendarDays(today, -CALENDAR_FEED_DAYS_BACK),
    to: addCalendarDays(today, CALENDAR_FEED_DAYS_AHEAD),
  }
}

/**
 * The perspectives as stored: unique, in the fixed order of `CALENDAR_FEED_PERSPECTIVES`, or null when the list is
 * empty or names one the phase does not accept (422 `calendar_feed_perspectives_invalid`).
 */
export function normalizedPerspectives(
  values: readonly string[],
  accepted: readonly CalendarFeedPerspective[] = CALENDAR_FEED_PHASE_PERSPECTIVES,
): CalendarFeedPerspective[] | null {
  if (values.length === 0) return null
  if (values.some((value) => !(accepted as readonly string[]).includes(value))) return null
  return CALENDAR_FEED_PERSPECTIVES.filter((perspective) => values.includes(perspective))
}

/**
 * The perspectives a member may keep in the profile form: those stored, without `coach` once the member no longer
 * holds `activities.coach` (an option the user cannot use is not shown, and a save drops it).
 */
export function usablePerspectives(
  perspectives: readonly CalendarFeedPerspective[],
  available: { coach: boolean },
): CalendarFeedPerspective[] {
  return perspectives.filter((perspective) => perspective !== 'coach' || available.coach)
}

/**
 * The default perspectives of a new feed (*UI*): `wards` with wards, `self` when taking part; `self` when neither.
 * `coach` is never ticked by default, even for a coach (*UI* → Behavior).
 */
export function defaultPerspectives(available: { self: boolean; wards: boolean }): CalendarFeedPerspective[] {
  const chosen: CalendarFeedPerspective[] = []
  if (available.self) chosen.push('self')
  if (available.wards) chosen.push('wards')
  return chosen.length > 0 ? chosen : ['self']
}

/** The path of the feed route for a raw token. */
export function calendarFeedPath(rawToken: string): string {
  return `/api/activities/calendar-feeds/${encodeURIComponent(rawToken)}`
}

/** The feed's three address forms on the club's base URL (*UI*: "Add to iPhone or Outlook", "Add to Google Calendar"). */
export function calendarFeedAddresses(
  baseUrl: string,
  rawToken: string,
): { address: string; webcalAddress: string; googleAddress: string } {
  const address = `${baseUrl.replace(/\/+$/, '')}${calendarFeedPath(rawToken)}`
  const webcalAddress = address.replace(/^https?:\/\//, 'webcal://')
  return {
    address,
    webcalAddress,
    googleAddress: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcalAddress)}`,
  }
}

/** Whether the feed carries its expiry reminder at `now` (DD-CF04): in the last 14 days before `expiresAt`. */
export function expiryReminderDue(expiresAt: Date, now: Date): boolean {
  const left = expiresAt.getTime() - now.getTime()
  return left > 0 && left <= CALENDAR_FEED_REMINDER_DAYS * 24 * 60 * 60 * 1000
}

export type FeedEventStatus = 'CONFIRMED' | 'CANCELLED' | 'TENTATIVE'

/** *Domain Vocabulary* → Event status: cancelled, a session to reschedule, else confirmed (planned and done). */
export function feedEventStatus(status: string, needsReschedule: boolean): FeedEventStatus {
  if (status === 'cancelled') return 'CANCELLED'
  if (needsReschedule) return 'TENTATIVE'
  return 'CONFIRMED'
}

export type FeedTitleInput = {
  groupName: string | null
  /** The activity's own name, or null when it has none. */
  activityName: string | null
  /** The localized activity type, used when the activity has no name. */
  typeLabel: string
  /** The club event's name for a part session, else null. */
  clubEventName: string | null
  cancelled: boolean
  /** The concerned wards' first names, only with `show_first_names`. */
  firstNames: readonly string[]
}

/**
 * *Domain Vocabulary* → Event title: `{group} · {activity name or type}`, the club event's name for a part session,
 * the wards' first names in brackets (in alphabetical order) when chosen, and the localized "Cancelled: " prefix of a
 * cancelled session (DD-CF06). Never another person's name.
 */
export function feedEventTitle(input: FeedTitleInput, cancelledPrefix: string): string {
  const what = input.activityName?.trim() || input.typeLabel
  const base = input.clubEventName?.trim() || (input.groupName?.trim() ? `${input.groupName.trim()} · ${what}` : what)
  const names = input.firstNames
    .map((name) => name.trim())
    .filter((name) => name.length > 0)
    .sort((a, b) => a.localeCompare(b))
  const titled = names.length > 0 ? `${base} (${names.join(', ')})` : base
  return input.cancelled ? `${cancelledPrefix}${titled}` : titled
}

/** `LOCATION` with `show_place`: the place name and its address, never coordinates; null when nothing is known. */
export function feedEventLocation(placeName: string | null, placeAddress: string | null): string | null {
  const parts = [placeName, placeAddress].map((part) => part?.trim() ?? '').filter((part) => part.length > 0)
  return parts.length > 0 ? parts.join(', ') : null
}

/** RFC 5545 §3.3.11: backslash, semicolon and comma escaped; every line break becomes `\n`. */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n')
}

const encoder = new TextEncoder()

/** RFC 5545 §3.1: a content line longer than 75 octets continues on lines that start with one space. */
export function foldIcsLine(line: string): string {
  const parts: string[] = []
  let current = ''
  let octets = 0
  let limit = 75
  for (const char of line) {
    const size = encoder.encode(char).length
    if (octets + size > limit) {
      parts.push(current)
      current = ''
      octets = 0
      // A continuation line starts with a space, which counts towards its 75 octets.
      limit = 74
    }
    current += char
    octets += size
  }
  parts.push(current)
  return parts.join('\r\n ')
}

/** A UTC date-time in the basic form (`20261220T170000Z`). */
export function icsDateTime(value: Date): string {
  return value
    .toISOString()
    .replace(/\.\d{3}Z$/, 'Z')
    .replace(/[-:]/g, '')
}

/** A date in the basic form (`20261220`). */
export function icsDate(value: CalendarDate): string {
  return value.replace(/-/g, '')
}

export type FeedEvent = {
  /** The session id; the `UID` is `{id}@vereino`. */
  id: string
  start: Date
  end: Date
  updatedAt: Date
  summary: string
  description: string
  url: string
  status: FeedEventStatus
  location: string | null
}

export type FeedReminder = {
  /** The feed id, for a stable `UID`. */
  feedId: string
  /** The club-zone date the address stops working. */
  date: CalendarDate
  summary: string
  description: string
  stamp: Date
}

export type FeedDocument = {
  calendarName: string
  events: readonly FeedEvent[]
  reminder: FeedReminder | null
}

function property(name: string, value: string): string {
  return foldIcsLine(`${name}:${value}`)
}

function eventLines(event: FeedEvent): string[] {
  return [
    'BEGIN:VEVENT',
    property('UID', `${event.id}@${CALENDAR_FEED_UID_DOMAIN}`),
    property('DTSTAMP', icsDateTime(event.updatedAt)),
    property('LAST-MODIFIED', icsDateTime(event.updatedAt)),
    property('DTSTART', icsDateTime(event.start)),
    property('DTEND', icsDateTime(event.end)),
    property('SUMMARY', escapeIcsText(event.summary)),
    property('DESCRIPTION', escapeIcsText(event.description)),
    property('URL', event.url),
    property('STATUS', event.status),
    ...(event.location ? [property('LOCATION', escapeIcsText(event.location))] : []),
    'END:VEVENT',
  ]
}

function reminderLines(reminder: FeedReminder): string[] {
  return [
    'BEGIN:VEVENT',
    property('UID', `calendar-feed-expiry-${reminder.feedId}@${CALENDAR_FEED_UID_DOMAIN}`),
    property('DTSTAMP', icsDateTime(reminder.stamp)),
    property('DTSTART;VALUE=DATE', icsDate(reminder.date)),
    property('DTEND;VALUE=DATE', icsDate(addCalendarDays(reminder.date, 1))),
    property('SUMMARY', escapeIcsText(reminder.summary)),
    property('DESCRIPTION', escapeIcsText(reminder.description)),
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
  ]
}

/** The whole `text/calendar` body, CRLF-terminated (*API* → The feed document). */
export function renderCalendarFeed(document: FeedDocument): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Vereino//Calendar feed//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    property('X-WR-CALNAME', escapeIcsText(document.calendarName)),
    `REFRESH-INTERVAL;VALUE=DURATION:${CALENDAR_FEED_REFRESH}`,
    `X-PUBLISHED-TTL:${CALENDAR_FEED_REFRESH}`,
    ...document.events.flatMap(eventLines),
    ...(document.reminder ? reminderLines(document.reminder) : []),
    'END:VCALENDAR',
  ]
  return `${lines.join('\r\n')}\r\n`
}
