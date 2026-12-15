// Coach-to-coach cover requests in the integration tests (coach substitutions spec phase 1, TEST-CS01…CS04, CS08;
// #1581): the club of the TEST-008 family (Marek coaches Żaki, Irena the pool group, Krystyna coordinates the academy)
// with two more club coaches, Bartek and Piotr; one-off trainings at a chosen time; and the cover routes.
import { expect, type APIRequestContext } from '@playwright/test'
import { addDays, createActivity, type OccurrenceItem } from './activities'
import { familyFor, sessionsOf, type Family } from './attendance'
import { calendarDate, call, mercato, type Club } from './club'
import { signedInStaff } from './groups'

export type Staff = { personId: string; userId: string; email: string; token: string }

export type CoverClub = Family & { bartek: Staff; piotr: Staff; tomorrow: string }

export type CoverBody = {
  ok?: boolean
  code?: string
  error?: string
  details?: { problem?: string }
  conflicts?: unknown[]
  id?: string
  status?: string
  occurrenceId?: string
  acceptedByPersonId?: string | null
  coachPersonId?: string | null
  substitutionEntryId?: string | null
  updatedAt?: string
  actingRole?: string
}

export type CoverView = {
  id: string
  status: string
  role: string
  rule: string
  note: string | null
  requestedByPersonId: string
  acceptedByPersonId: string | null
  updatedAt: string
  occurrence: { id: string; startAt: string }
}

export async function coverClub(request: APIRequestContext, club: Club): Promise<CoverClub> {
  const family = await familyFor(request, club)
  const bartek = await signedInStaff(request, club, { firstName: 'Bartek', lastName: 'Zastępca', role: 'coach' })
  const piotr = await signedInStaff(request, club, { firstName: 'Piotr', lastName: 'Wolny', role: 'coach' })
  return { ...family, bartek, piotr, tomorrow: addDays(calendarDate(), 1) }
}

/** A one-off training of `groupId` on `date` from `start` to `end` with the given coach; returns its session. */
export async function oneOffTraining(
  request: APIRequestContext,
  club: Club,
  input: {
    groupId: string
    placeId: string
    name: string
    date: string
    coachPersonId: string
    start?: string
    end?: string
  },
): Promise<OccurrenceItem> {
  const { id } = await createActivity(request, club.adminToken, {
    groupId: input.groupId,
    name: input.name,
    type: 'training',
    placeId: input.placeId,
    coachPersonId: input.coachPersonId,
    startsOn: input.date,
    startTime: input.start ?? '17:00',
    endTime: input.end ?? '18:00',
  })
  const session = (await sessionsOf(request, club, id)).at(0)
  if (!session) throw new Error(`[test] the one-off ${input.name} has no session`)
  expect(session.coachPersonId).toBe(input.coachPersonId)
  return session
}

export function askForCover(request: APIRequestContext, token: string, occurrenceId: string, note?: string) {
  return call<CoverBody>(request, 'POST', `/api/activities/occurrences/${occurrenceId}/cover-requests`, token, {
    data: note === undefined ? {} : { note },
  })
}

export function decideCover(
  request: APIRequestContext,
  token: string,
  id: string,
  action: 'accept' | 'confirm' | 'decline' | 'withdraw',
  updatedAt?: string,
) {
  return call<CoverBody>(request, 'POST', `/api/activities/cover-requests/${id}/${action}`, token, {
    data: updatedAt ? { updatedAt } : {},
  })
}

export function readCover(request: APIRequestContext, token: string, id: string) {
  return call<CoverView>(request, 'GET', `/api/activities/cover-requests/${id}`, token)
}

export function listCovers(request: APIRequestContext, token: string, view: 'me' | 'confirm', occurrenceId?: string) {
  const query = new URLSearchParams({ for: view })
  if (occurrenceId) query.set('occurrenceId', occurrenceId)
  return call<{ items?: CoverView[]; total?: number }>(
    request,
    'GET',
    `/api/activities/cover-requests?${query.toString()}`,
    token,
  )
}

/** Opens a request as the session's coach and returns its id (201 expected). */
export async function openCover(request: APIRequestContext, token: string, occurrenceId: string, note?: string) {
  const opened = await askForCover(request, token, occurrenceId, note)
  expect(opened.status, JSON.stringify(opened.body)).toBe(201)
  expect(opened.body?.status).toBe('open')
  return String(opened.body?.id)
}

/** The requester's view of a request: its status. */
export async function coverStatus(request: APIRequestContext, token: string, id: string): Promise<string> {
  const read = await readCover(request, token, id)
  expect(read.status, JSON.stringify(read.body)).toBe(200)
  return String(read.body?.status)
}

/** Runs the `activities:cover-requests` job now, or as of `now`. */
export function settleCovers(club: Club, now?: string): Record<string, number | string> {
  return mercato([
    'activities',
    'settle-cover-requests',
    '--tenant',
    club.tenant.tenantId,
    '--org',
    club.tenant.organizationId,
    ...(now ? ['--now', now] : []),
  ]) as Record<string, number | string>
}
