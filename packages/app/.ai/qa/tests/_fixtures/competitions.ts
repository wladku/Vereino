// Helpers of the competition tests (any-discipline spec phase 3, TEST-AD08…AD10, TEST-AD13; #1503): a competition
// session of a group that has started, and the read and the save of its participant results.
import { expect, type APIRequestContext } from '@playwright/test'
import { addDays, createActivity } from './activities'
import { readCalendarItem, sessionsOf, startNow, type Family } from './attendance'
import { OPTIMISTIC_LOCK_HEADER, calendarDate, call, type Club } from './club'

export type ResultItem = {
  personId: string
  personName: string | null
  place: number | null
  value: string | null
  updatedAt: string
}

export type ResultsRead = { readAs: 'staff' | 'member'; occurrenceUpdatedAt: string; items: ResultItem[] }

/**
 * A one-off competition of Żaki tomorrow (coach Marek, the pitch), created by the academy coordinator; with
 * `started` (the default) the session is moved to start now. Returns the session id.
 */
export async function competitionSession(
  request: APIRequestContext,
  club: Club,
  family: Family,
  options: { name?: string; started?: boolean; type?: string; startTime?: string } = {},
): Promise<string> {
  const startTime = options.startTime ?? '10:00'
  const activity = await createActivity(request, family.academyCoordinator.token, {
    groupId: family.zaki,
    placeId: family.pitch,
    name: options.name ?? 'Mityng Żaków',
    type: options.type ?? 'competition',
    coachPersonId: family.coach.personId,
    startsOn: addDays(calendarDate(), 1),
    startTime,
    endTime: `${String(Number(startTime.slice(0, 2)) + 1).padStart(2, '0')}:30`,
  })
  const id = (await sessionsOf(request, club, activity.id)).at(0)?.id
  if (!id) throw new Error('[test] the competition has no session')
  if (options.started !== false) await startNow(request, club, id)
  return id
}

/** `GET /api/activities/occurrences/{id}/results` as `token`. */
export function readResults(request: APIRequestContext, token: string, id: string) {
  return call<ResultsRead & { code?: string }>(request, 'GET', `/api/activities/occurrences/${id}/results`, token)
}

/** The session version the coach's page shows (the lock token of a save). */
export async function sessionVersion(request: APIRequestContext, token: string, id: string): Promise<string> {
  const item = await readCalendarItem(request, token, id, 'as=coach')
  expect(item.status, JSON.stringify(item.body)).toBe(200)
  return String((item.body as { occurrence?: { updatedAt?: string } } | null)?.occurrence?.updatedAt)
}

/** `PUT /api/activities/occurrences/{id}/results` against `version` (no header when null). */
export function saveResults(
  request: APIRequestContext,
  token: string,
  id: string,
  items: Array<{ personId: string; place?: number | null; value?: string | null }>,
  version: string | null,
) {
  return call<ResultsRead & { code?: string; error?: string }>(
    request,
    'PUT',
    `/api/activities/occurrences/${id}/results`,
    token,
    { data: { items }, headers: version ? { [OPTIMISTIC_LOCK_HEADER]: version } : {} },
  )
}

/** A result row as the tests compare it: person, place and value. */
export function plain(items: readonly ResultItem[] | undefined) {
  return (items ?? [])
    .map((item) => ({ personId: item.personId, place: item.place, value: item.value }))
    .sort((a, b) => a.personId.localeCompare(b.personId))
}
