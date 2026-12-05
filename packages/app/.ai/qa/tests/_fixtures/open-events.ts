// Fixtures of the open tournaments sign-up (open tournaments spec phase 2, #1112): a published club with a public club
// event and its sign-up settings, the public calls of the form, the e-mailed links, the organiser's list and decisions,
// and the retention jobs through the CLI.
import { expect, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays, zoneInstant } from './activities'
import { calendarDate, call, mercato, uniqueSuffix, type Club } from './club'
import { addPart, clubEventId, examplePlaces } from './club-events'
import { create as createStructure } from './club-structure'
import { awaitEmails, emailsTo } from './communication'
import { publicCall, type PublicResult } from './declaration-links'
import type { CapturedMessage } from './messaging'
import { publish } from './publication'

export const formApi = (clubSlug: string, eventSlug: string): string =>
  `/api/open_events/public/${encodeURIComponent(clubSlug)}/events/${encodeURIComponent(eventSlug)}/form`

export const submitApi = (clubSlug: string, eventSlug: string): string =>
  `/api/open_events/public/${encodeURIComponent(clubSlug)}/events/${encodeURIComponent(eventSlug)}/entries`

export const boardApi = (clubSlug: string, eventSlug: string): string =>
  `/api/open_events/public/${encodeURIComponent(clubSlug)}/events/${encodeURIComponent(eventSlug)}/board`

export const publicEntriesApi = (clubSlug: string, action: string): string =>
  `/api/open_events/public/${encodeURIComponent(clubSlug)}/entries/${action}`

export type Category = {
  name: string
  kind: 'team' | 'individual'
  birthYearFrom: number
  birthYearTo: number
  places?: number | null
  feeStandard: number
  feeMember?: number | null
  feePartner?: number | null
}

export type OpenEventFixture = {
  clubSlug: string
  eventSlug: string
  clubEventId: string
  sectionId: string
  /** The day of the event (its only part runs 10:00–16:00 club time). */
  day: string
  categories: { id: string; name: string; kind: string }[]
  partnerClubs: { id: string; name: string }[]
  signupClosesAt: string
  updatedAt: string
}

type Detail = {
  openEvent?: { updatedAt: string; partnerClubs: { id: string; name: string }[] } | null
  categories?: { id: string; name: string; kind: string }[]
}

/** Saves the sign-up settings of a club event (`PUT /api/open_events/events/{id}`). */
export function saveOpenEvent(request: APIRequestContext, token: string, id: string, data: Record<string, unknown>) {
  return call<Detail & { code?: string }>(request, 'PUT', `/api/open_events/events/${id}`, token, { data })
}

/**
 * Publishes the club's events block and creates a public club event `daysAhead` days ahead with one open part, then
 * switches sign-up on with `categories` (deadline: the day before at 20:00) and a partner club.
 */
export async function openEventWithSignup(
  request: APIRequestContext,
  club: Club,
  input: { slugPrefix: string; categories: Category[]; daysAhead?: number; token?: string; sectionId?: string },
): Promise<OpenEventFixture> {
  const admin = club.adminToken
  const token = input.token ?? admin
  const tag = uniqueSuffix()
  const clubSlug = `${input.slugPrefix}-${tag}`
  await publish(request, admin, clubSlug, ['events'])
  const sectionId =
    input.sectionId ?? (await createStructure(request, admin, 'sections', { name: `Sekcja turniejowa ${tag}` }))
  const { hall } = await examplePlaces(request, club)
  const day = addDays(calendarDate(), input.daysAhead ?? 10)
  const eventSlug = `turniej-${tag}`
  const id = await clubEventId(request, token, {
    name: `Turniej Mikołajkowy ${tag}`,
    publicSlug: eventSlug,
    sectionId,
    placeId: hall,
    isPublic: true,
  })
  const part = await addPart(request, token, id, {
    title: 'Turniej otwarty',
    groupId: null,
    startsAt: zoneInstant(day, '10:00'),
    endsAt: zoneInstant(day, '16:00'),
  })
  expect(part.status, JSON.stringify(part.body)).toBe(201)
  const signupClosesAt = zoneInstant(addDays(day, -1), '20:00')
  const saved = await saveOpenEvent(request, token, id, {
    signupEnabled: true,
    signupClosesAt,
    contactName: 'Tomasz Organizator',
    contactPhone: '+48600700800',
    partnerClubs: [{ name: `KS Partner ${tag}` }],
    categories: input.categories,
    updatedAt: null,
  })
  expect(saved.status, JSON.stringify(saved.body)).toBe(200)
  return {
    clubSlug,
    eventSlug,
    clubEventId: id,
    sectionId,
    day,
    categories: saved.body?.categories ?? [],
    partnerClubs: saved.body?.openEvent?.partnerClubs ?? [],
    signupClosesAt,
    updatedAt: String(saved.body?.openEvent?.updatedAt),
  }
}

/** A team entry: "Orlik <tag>" of "KS Wola", 10 players; English e-mails. */
export function teamEntry(
  categoryId: string,
  email: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    kind: 'team',
    categoryId,
    teamName: `Orlik ${uniqueSuffix()}`,
    clubName: 'KS Wola',
    contactFirstName: 'Marek',
    contactLastName: 'Trener',
    email,
    phone: '601 234 567',
    playersCount: 10,
    feeTierClaim: 'standard',
    note: '',
    rulesAccepted: true,
    privacyAcknowledged: true,
    website: '',
    locale: 'en',
    ...overrides,
  }
}

/** A child's entry: Zosia born 2015, her guardian Anna; English e-mails. */
export function childEntry(
  categoryId: string,
  email: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    kind: 'individual',
    categoryId,
    childFirstName: 'Zosia',
    childLastName: `Kowalska${uniqueSuffix()}`,
    birthYear: 2015,
    childClubName: '',
    contactFirstName: 'Anna',
    contactLastName: 'Kowalska',
    email,
    phone: '602 345 678',
    guardianStatement: true,
    feeTierClaim: 'standard',
    note: '',
    rulesAccepted: true,
    privacyAcknowledged: true,
    website: '',
    locale: 'en',
    ...overrides,
  }
}

export function submitEntry(clubSlug: string, eventSlug: string, body: Record<string, unknown>) {
  return publicCall('POST', submitApi(clubSlug, eventSlug), body)
}

/** The raw token at the end of an `/entries/<page>/<token>` link of a captured e-mail. */
export function tokenFrom(message: CapturedMessage, page: 'confirm' | 'status'): string {
  const link = message.links.find((href) => href.includes(`/entries/${page}/`))
  if (!link) throw new Error(`[internal] no ${page} link in "${message.subject}"`)
  return decodeURIComponent(new URL(link).pathname.split('/').pop() ?? '')
}

export const CONFIRM_SUBJECT = 'Confirm your entry'
export const RECEIVED_SUBJECT = 'Entry received'
export const NEW_LINK_SUBJECT = 'Your entry link'

/** Waits for the `count`-th confirmation e-mail to `address` and returns its token. */
export async function confirmToken(address: string, count = 1): Promise<string> {
  const messages = await awaitEmails(address, CONFIRM_SUBJECT, count)
  return tokenFrom(messages[messages.length - 1], 'confirm')
}

/** Waits for the `count`-th e-mail with `subject` and a status link to `address` and returns its token. */
export async function statusToken(address: string, subject = RECEIVED_SUBJECT, count = 1): Promise<string> {
  const messages = await awaitEmails(address, subject, count)
  return tokenFrom(messages[messages.length - 1], 'status')
}

export function confirmEntry(clubSlug: string, token: string): Promise<PublicResult> {
  return publicCall('POST', publicEntriesApi(clubSlug, 'confirm'), { token })
}

export function entryStatus(clubSlug: string, token: string): Promise<PublicResult> {
  return publicCall('POST', publicEntriesApi(clubSlug, 'status'), { token })
}

export function withdrawEntry(clubSlug: string, token: string): Promise<PublicResult> {
  return publicCall('POST', publicEntriesApi(clubSlug, 'withdraw'), { token })
}

/** Sends and confirms an entry; returns the status token and the confirmation answer. */
export async function confirmedEntry(
  clubSlug: string,
  eventSlug: string,
  body: Record<string, unknown>,
): Promise<{ statusToken: string; confirmed: PublicResult }> {
  const email = String(body.email)
  const before = emailsTo(email, CONFIRM_SUBJECT).length
  const sent = await submitEntry(clubSlug, eventSlug, body)
  expect(sent.status, sent.text).toBe(202)
  const token = await confirmToken(email, before + 1)
  const received = emailsTo(email, RECEIVED_SUBJECT).length
  const confirmed = await confirmEntry(clubSlug, token)
  expect(confirmed.status, confirmed.text).toBe(200)
  return { statusToken: await statusToken(email, RECEIVED_SUBJECT, received + 1), confirmed }
}

export type EntryItem = {
  id: string
  categoryId: string
  state: string
  tab: string | null
  title: string
  subtitle: string | null
  waitingNumber: number | null
  updatedAt: string
}

export type EntryList = {
  items: EntryItem[]
  total: number
  categories: { id: string; name: string; places: number | null; taken: number; waiting: number; new: number }[]
  code?: string
}

export function listEntries(request: APIRequestContext, token: string, query: Record<string, string> = {}) {
  const search = new URLSearchParams({ pageSize: '200', ...query })
  return call<EntryList>(request, 'GET', `/api/open_events/entries?${search.toString()}`, token)
}

/** The entry titled `title` (a team name or a child's name) of the event, as the caller sees it. */
export async function entryTitled(
  request: APIRequestContext,
  token: string,
  clubEventId: string,
  title: string,
): Promise<EntryItem | undefined> {
  const list = await listEntries(request, token, { clubEventId })
  expect(list.status, JSON.stringify(list.body)).toBe(200)
  return list.body?.items.find((item) => item.title === title)
}

export type DecideAnswer = {
  ok?: boolean
  state?: string
  updatedAt?: string
  waitingNumber?: number | null
  code?: string
}

export function decideEntry(
  request: APIRequestContext,
  token: string,
  id: string,
  action: 'accept' | 'waiting' | 'reject' | 'withdraw',
  data: Record<string, unknown>,
) {
  return call<DecideAnswer>(request, 'POST', `/api/open_events/entries/${id}/${action}`, token, { data })
}

export function addEntry(request: APIRequestContext, token: string, data: Record<string, unknown>) {
  return call<{ id?: string; state?: string; code?: string }>(request, 'POST', '/api/open_events/entries', token, {
    data,
  })
}

/** Runs `yarn mercato open_events <job>` for the club as of `nowIso`. */
export function runOpenEventsJob(
  club: Club,
  job: 'expire-unconfirmed' | 'daily',
  nowIso?: string,
): { now: string; deleted: number; retired: number; linksPurged: number; cancelled: number; placesFreed: number } {
  const result = mercato([
    'open_events',
    job,
    '--tenant',
    club.tenant.tenantId,
    '--org',
    club.tenant.organizationId,
    ...(nowIso ? ['--now', nowIso] : []),
  ]) as {
    now: string
    deleted: number
    retired: number
    linksPurged: number
    cancelled: number
    placesFreed: number
  } | null
  if (!result) throw new Error(`[internal] open_events ${job} printed no result`)
  return result
}

/** Runs `yarn mercato open_events entrant-data` for an address of the club. */
export function entrantData(club: Club, email: string, erase = false): Record<string, unknown> {
  const result = mercato([
    'open_events',
    'entrant-data',
    '--tenant',
    club.tenant.tenantId,
    '--org',
    club.tenant.organizationId,
    '--email',
    email,
    ...(erase ? ['--erase'] : []),
  ]) as Record<string, unknown> | null
  if (!result) throw new Error('[internal] open_events entrant-data printed no result')
  return result
}

export type EntryRow = { id: string; state: string; contact_email: string; team_name: string | null; created_at: Date }

/** The stored rows of the club's entries (encrypted columns as stored). */
export function entryRows(club: Club): Promise<EntryRow[]> {
  return withClient(async (client) => {
    const { rows } = await client.query<EntryRow>(
      `select id, state, contact_email, team_name, created_at from open_events_entries where organization_id = $1`,
      [club.tenant.organizationId],
    )
    return rows
  })
}

/** Moves the club's entries' creation time back (the 24-hour rule without waiting). */
export function ageEntries(club: Club, hours: number): Promise<void> {
  return withClient(async (client) => {
    await client.query(
      `update open_events_entries set created_at = created_at - make_interval(hours => $2) where organization_id = $1`,
      [club.tenant.organizationId, hours],
    )
  })
}

/** The stats rows of the club (DD-OE14; `players_checked_in` since phase 4, #1114). */
export function statsRows(club: Club): Promise<
  {
    category_id: string
    entries_confirmed: number
    entries_accepted: number
    entries_withdrawn: number
    players_checked_in: number
  }[]
> {
  return withClient(async (client) => {
    const { rows } = await client.query<{
      category_id: string
      entries_confirmed: number
      entries_accepted: number
      entries_withdrawn: number
      players_checked_in: number
    }>(
      `select category_id, entries_confirmed, entries_accepted, entries_withdrawn, players_checked_in
         from open_events_category_stats where organization_id = $1`,
      [club.tenant.organizationId],
    )
    return rows
  })
}

/** Counts the club's standings rows (phase 4, #1114). */
export function standingsCount(club: Club): Promise<number> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ count: string }>(
      `select count(*) from open_events_standings where organization_id = $1`,
      [club.tenant.organizationId],
    )
    return Number(rows[0]?.count ?? 0)
  })
}

/** Counts the club's link rows (both kinds). */
export function linkCount(club: Club): Promise<number> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ count: string }>(
      `select (select count(*) from open_events_confirmation_links where organization_id = $1)
            + (select count(*) from open_events_entry_links where organization_id = $1) as count`,
      [club.tenant.organizationId],
    )
    return Number(rows[0]?.count ?? 0)
  })
}

/** The club's `open_events` notifications whose stored title, body or variables mention `text` (privacy checks). */
export function notificationsMentioning(club: Club, text: string): Promise<number> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ count: string }>(
      `select count(*) from notifications where organization_id = $1 and type like 'open_events.%'
          and (coalesce(body, '') ilike $2 or coalesce(title, '') ilike $2 or coalesce(body_variables::text, '') ilike $2)`,
      [club.tenant.organizationId, `%${text}%`],
    )
    return Number(rows[0]?.count ?? 0)
  })
}

/** The open_events notifications of a type in the club. */
export function notificationsOfType(club: Club, type: string): Promise<number> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ count: string }>(
      `select count(*) from notifications where organization_id = $1 and type = $2`,
      [club.tenant.organizationId, type],
    )
    return Number(rows[0]?.count ?? 0)
  })
}
