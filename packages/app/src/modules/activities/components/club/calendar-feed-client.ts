'use client'
// The member's own calendar feed, as the profile section and the calendar page read and change it (calendar
// subscription feed spec *UI*; #1827): `GET /api/activities/calendar-feed` (answered for every member; `enabled: false`
// while the switch is off, so the section hides) and the four writes. The address appears only in the answer of a
// create or a reissue, and lives only in the section's state until the page is left. A write may answer 403 by design
// (`coach` after the member lost `activities.coach`, phase 2 #1852): the writes send `OWN_FORBIDDEN_HEADERS`, so the
// refusal comes back as `forbidden` instead of the platform's thrown error and toast.
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { errorCodeOf } from '@vereino/core'
import { OWN_FORBIDDEN_HEADERS } from '@vereino/ui'

export type FeedPerspective = 'self' | 'wards' | 'coach'

export type CalendarFeed = {
  id: string
  perspectives: FeedPerspective[]
  showPlace: boolean
  showFirstNames: boolean
  locale: string
  createdAt: string
  expiresAt: string
  lastReadOn: string | null
  updatedAt: string
}

export type CalendarFeedState = {
  available: { enabled: boolean; self: boolean; wards: boolean; coach: boolean }
  feed: CalendarFeed | null
}

export type IssuedFeed = { feed: CalendarFeed; address: string; webcalAddress: string; googleAddress: string }

export type FeedOptions = { perspectives: FeedPerspective[]; showPlace: boolean; showFirstNames: boolean }

/**
 * A failed write: a stale version (`conflict`), a live feed already there (`exists`), a perspective problem
 * (`perspectives`), a perspective the member may no longer use (`forbidden`, 403), or anything else.
 */
export type FeedWriteFailure = {
  ok: false
  reason: 'conflict' | 'perspectives' | 'exists' | 'forbidden' | 'error'
}

const CALENDAR_FEED_PATH = '/api/activities/calendar-feed'
const JSON_HEADERS = { 'content-type': 'application/json', ...OWN_FORBIDDEN_HEADERS }

export async function fetchCalendarFeed(): Promise<CalendarFeedState | null> {
  const call = await apiCall<CalendarFeedState>(CALENDAR_FEED_PATH, { headers: { ...OWN_FORBIDDEN_HEADERS } })
  return call.ok && call.result ? call.result : null
}

function failure(status: number, body: unknown): FeedWriteFailure {
  const code = errorCodeOf(body)
  if (status === 409 && code === 'calendar_feed_exists') return { ok: false, reason: 'exists' }
  if (status === 409) return { ok: false, reason: 'conflict' }
  if (status === 403) return { ok: false, reason: 'forbidden' }
  if (code === 'calendar_feed_perspectives_invalid') return { ok: false, reason: 'perspectives' }
  return { ok: false, reason: 'error' }
}

async function send(
  path: string,
  method: 'POST' | 'PUT' | 'DELETE',
  body: Record<string, unknown>,
): Promise<{ ok: true; result: unknown } | FeedWriteFailure> {
  const call = await apiCall<unknown>(path, { method, headers: JSON_HEADERS, body: JSON.stringify(body) })
  if (call.ok) return { ok: true, result: call.result ?? null }
  return failure(call.status, call.result)
}

/** An issued feed (create, reissue): the answer must carry the feed and its address. */
function issuedOf(result: unknown): { ok: true; issued: IssuedFeed } | FeedWriteFailure {
  const issued = result as IssuedFeed | null
  return issued?.feed && issued.address ? { ok: true, issued } : { ok: false, reason: 'error' }
}

export async function createCalendarFeed(
  options: FeedOptions,
  locale: string,
): Promise<{ ok: true; issued: IssuedFeed } | FeedWriteFailure> {
  const sent = await send(CALENDAR_FEED_PATH, 'POST', { ...options, locale })
  return sent.ok ? issuedOf(sent.result) : sent
}

export async function updateCalendarFeed(
  options: FeedOptions,
  locale: string,
  updatedAt: string,
): Promise<{ ok: true; feed: CalendarFeed } | FeedWriteFailure> {
  const sent = await send(CALENDAR_FEED_PATH, 'PUT', { ...options, locale, updatedAt })
  if (!sent.ok) return sent
  const feed = (sent.result as { feed?: CalendarFeed } | null)?.feed
  return feed ? { ok: true, feed } : { ok: false, reason: 'error' }
}

export async function reissueCalendarFeed(
  updatedAt: string,
): Promise<{ ok: true; issued: IssuedFeed } | FeedWriteFailure> {
  const sent = await send(`${CALENDAR_FEED_PATH}/reissue`, 'POST', { updatedAt })
  return sent.ok ? issuedOf(sent.result) : sent
}

export async function revokeCalendarFeed(updatedAt: string): Promise<{ ok: true } | FeedWriteFailure> {
  const sent = await send(CALENDAR_FEED_PATH, 'DELETE', { updatedAt })
  return sent.ok ? { ok: true } : sent
}

/** The id of the profile section, for the jump list and the calendar page's link. */
export const CALENDAR_FEED_SECTION_ID = 'club-profile-section-calendar-feed'
