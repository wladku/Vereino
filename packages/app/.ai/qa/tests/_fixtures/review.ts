// The outline review tests (season plan and inspection pack spec TEST-SP09…SP13, SP15; #2028): in the TEST-008 family's
// club, Żaki have one training a few days ahead; the coach of Żaki writes its outline. The helpers submit, review and
// read outlines through the routes.
import { expect, type APIRequestContext } from '@playwright/test'
import { addDays, createActivity } from './activities'
import { familyFor, sessionsOf, type Family } from './attendance'
import { call, calendarDate, type Club } from './club'
import { outlineContent } from './inspection'

export const OPTIMISTIC_LOCK = 'x-om-ext-optimistic-lock-expected-updated-at'

export type ReviewStatus = 'draft' | 'submitted' | 'approved' | 'returned'

export type ReviewAnswer = { id?: string; updatedAt?: string; reviewStatus?: ReviewStatus; code?: string }

export type OutlineRead = {
  id: string
  topic: string
  goal: string
  updatedAt: string
  occurrenceId: string | null
  locked: boolean
  review: { status: ReviewStatus; note: string | null; reviewedAt: string | null; reviewerName: string | null }
}

export type ReviewSession = {
  family: Family
  session: { id: string; occurrenceDate: string }
  activityId: string
  /** The coach's outline of the session. */
  outlineId: string
}

/** Żaki's training `daysAhead` days from today and the coach's outline of it (a session outline, `draft`). */
export async function seedReviewSession(
  request: APIRequestContext,
  club: Club,
  options: { daysAhead?: number; topic?: string; family?: Family } = {},
): Promise<ReviewSession> {
  const family = options.family ?? (await familyFor(request, club))
  const activity = await createActivity(request, club.adminToken, {
    groupId: family.zaki,
    name: 'Trening Żaków',
    type: 'training',
    placeId: family.pitch,
    coachPersonId: family.coach.personId,
    startsOn: addDays(calendarDate(), options.daysAhead ?? 4),
    startTime: '17:00',
    endTime: '18:30',
  })
  const session = (await sessionsOf(request, club, activity.id)).at(0)
  if (!session) throw new Error('[test] the training has no session')
  const created = await call<{ id: string }>(request, 'POST', '/api/training/outlines', family.coach.token, {
    data: { ...outlineContent(options.topic ?? 'Rondo – utrzymanie piłki'), occurrenceId: session.id },
  })
  expect(created.status, JSON.stringify(created.body)).toBe(201)
  return {
    family,
    session: { id: session.id, occurrenceDate: String(session.occurrenceDate) },
    activityId: activity.id,
    outlineId: String(created.body?.id),
  }
}

export function submitOutline(request: APIRequestContext, token: string, id: string) {
  return call<ReviewAnswer>(request, 'POST', `/api/training/outlines/${id}/submit`, token, { data: {} })
}

export function reviewOutline(
  request: APIRequestContext,
  token: string,
  id: string,
  data: { decision: 'approve' | 'return'; note?: string | null; updatedAt: string },
) {
  return call<ReviewAnswer>(request, 'POST', `/api/training/outlines/${id}/review`, token, { data })
}

export async function readOutline(request: APIRequestContext, token: string, id: string): Promise<OutlineRead> {
  const read = await call<OutlineRead>(request, 'GET', `/api/training/outlines/${id}`, token)
  expect(read.status, JSON.stringify(read.body)).toBe(200)
  return read.body as OutlineRead
}

/** Changes fields of an outline with its current version. */
export async function editOutline(
  request: APIRequestContext,
  token: string,
  id: string,
  fields: Record<string, unknown>,
): Promise<{ status: number; updatedAt?: string }> {
  const current = await readOutline(request, token, id)
  const saved = await call<{ updatedAt?: string }>(request, 'PUT', '/api/training/outlines', token, {
    data: { id, ...fields },
    headers: { [OPTIMISTIC_LOCK]: current.updatedAt },
  })
  return { status: saved.status, updatedAt: saved.body?.updatedAt }
}

/** Submits the outline and returns the version the reviewer reads. */
export async function submitted(request: APIRequestContext, token: string, id: string): Promise<string> {
  const answer = await submitOutline(request, token, id)
  expect(answer.status, JSON.stringify(answer.body)).toBe(200)
  expect(answer.body?.reviewStatus).toBe('submitted')
  return String(answer.body?.updatedAt)
}
