// The personal calendar feed (calendar subscription feed spec, phase 1, #1827): the member routes
// (`/api/activities/calendar-feed`, `/reissue`) on the shared app, and the sessionless feed read on a club address of
// a second app process (`startClubDomainApp()`): the feed answers only on its own club's address (DD-CF07), which the
// shared app does not have.
import { expect, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { call } from './club'
import type { ClubDomainApp } from './club-domain'
import { getWithHost, type HostResponse } from './host-request'

export type FeedView = {
  id: string
  perspectives: string[]
  showPlace: boolean
  showFirstNames: boolean
  locale: string
  createdAt: string
  expiresAt: string
  lastReadOn: string | null
  updatedAt: string
}

export type FeedState = {
  available: { enabled: boolean; self: boolean; wards: boolean; coach: boolean }
  feed: FeedView | null
}

export type IssuedFeed = { feed: FeedView; address: string; webcalAddress: string; googleAddress: string }

type Coded = { error?: string; code?: string }

const ROUTE = '/api/activities/calendar-feed'

export function feedState(request: APIRequestContext, token: string) {
  return call<FeedState & Coded>(request, 'GET', ROUTE, token)
}

export function createFeed(
  request: APIRequestContext,
  token: string,
  data: { perspectives: string[]; showPlace?: boolean; showFirstNames?: boolean; locale?: string },
) {
  return call<IssuedFeed & Coded>(request, 'POST', ROUTE, token, { data })
}

/** Creates a feed and expects 201; answers the issued feed and its raw token. */
export async function issueFeed(
  request: APIRequestContext,
  token: string,
  data: { perspectives: string[]; showPlace?: boolean; showFirstNames?: boolean; locale?: string },
): Promise<IssuedFeed & { token: string }> {
  const created = await createFeed(request, token, data)
  expect(created.status, JSON.stringify(created.body)).toBe(201)
  const issued = created.body as IssuedFeed
  return { ...issued, token: feedTokenOf(issued.address) }
}

export function updateFeed(
  request: APIRequestContext,
  token: string,
  data: { perspectives: string[]; showPlace: boolean; showFirstNames: boolean; locale: string; updatedAt: string },
) {
  return call<{ feed?: FeedView } & Coded>(request, 'PUT', ROUTE, token, { data })
}

export function reissueFeed(request: APIRequestContext, token: string, updatedAt: string) {
  return call<IssuedFeed & Coded>(request, 'POST', `${ROUTE}/reissue`, token, { data: { updatedAt } })
}

export function revokeFeed(request: APIRequestContext, token: string, updatedAt: string) {
  return call<Coded>(request, 'DELETE', ROUTE, token, { data: { updatedAt } })
}

/** The raw token: the last path segment of the address (`…/api/activities/calendar-feeds/<token>`). */
export function feedTokenOf(address: string): string {
  const match = /\/api\/activities\/calendar-feeds\/([^/?#]+)$/.exec(address)
  if (!match?.[1]) throw new Error(`[test] not a calendar feed address: ${address}`)
  return match[1]
}

export function feedPath(token: string): string {
  return `/api/activities/calendar-feeds/${token}`
}

/** `GET` of a feed on a club's address of the club-domain app (or on any `host`). */
export function readFeed(
  app: ClubDomainApp,
  slug: string,
  token: string,
  options: { host?: string; headers?: Record<string, string> } = {},
): Promise<HostResponse> {
  return getWithHost(app.port, options.host ?? `${slug}.${app.domain}`, feedPath(token), options.headers)
}

/** The S8.6 headers of every answer of the feed route. */
export function expectFeedHeaders(response: HostResponse): void {
  expect(response.headers['cache-control']).toBe('private, no-store')
  expect(response.headers['x-robots-tag']).toBe('noindex')
}

/** The uniform refusal: 404 with one body, never 410. */
export function expectFeedRefused(response: HostResponse, label: string): void {
  expect(response.status, `${label}: ${response.body.slice(0, 200)}`).toBe(404)
  expect(JSON.parse(response.body), label).toEqual({ error: 'Not found' })
  expectFeedHeaders(response)
}

/** Reads a feed that must answer 200 and returns its events. */
export async function feedEvents(app: ClubDomainApp, slug: string, token: string): Promise<IcsDocument> {
  const response = await readFeed(app, slug, token)
  expect(response.status, response.body.slice(0, 300)).toBe(200)
  expect(response.headers['content-type']).toContain('text/calendar')
  expectFeedHeaders(response)
  return parseIcs(response.body)
}

export type IcsEvent = Partial<Record<string, string>>
export type IcsDocument = { raw: string; calendar: Record<string, string>; events: IcsEvent[] }

/** Unfolds the lines (RFC 5545 3.1) and reads each VEVENT's properties by name (parameters dropped). */
export function parseIcs(body: string): IcsDocument {
  expect(body.startsWith('BEGIN:VCALENDAR\r\n'), 'CRLF line ends').toBe(true)
  const lines = body.replace(/\r\n[ \t]/g, '').split('\r\n')
  const calendar: Record<string, string> = {}
  const events: IcsEvent[] = []
  let current: IcsEvent | null = null
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') {
      current = {}
      continue
    }
    if (line === 'END:VEVENT') {
      if (current) events.push(current)
      current = null
      continue
    }
    const colon = line.indexOf(':')
    if (colon < 0) continue
    const name = line.slice(0, colon).split(';')[0] ?? ''
    const value = line.slice(colon + 1)
    if (current) current[name] = value
    else calendar[name] = value
  }
  return { raw: body, calendar, events }
}

/** The session events (the expiry reminder has its own UID). */
export function sessionEvents(document: IcsDocument): IcsEvent[] {
  return document.events.filter((event) => !String(event.UID).startsWith('calendar-feed-expiry-'))
}

/** The UID of a session's event. */
export function uidOf(occurrenceId: string): string {
  return `${occurrenceId}@vereino`
}

/** The calendar feed rows of a user (live and revoked). */
export async function feedRows(
  tenantId: string,
  where: { userId?: string; id?: string } = {},
): Promise<
  { id: string; user_id: string; deleted_at: string | null; last_read_on: string | null; updated_at: string }[]
> {
  return withClient(async (client) => {
    const { rows } = await client.query<{
      id: string
      user_id: string
      deleted_at: string | null
      last_read_on: string | null
      updated_at: string
    }>(
      `select id, user_id, deleted_at::text as deleted_at, last_read_on::text as last_read_on, updated_at::text as updated_at
         from activities_calendar_feeds
        where tenant_id = $1 and ($2::uuid is null or user_id = $2::uuid) and ($3::uuid is null or id = $3::uuid)
        order by created_at`,
      [tenantId, where.userId ?? null, where.id ?? null],
    )
    return rows
  })
}
