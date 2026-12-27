// The season plan tests (season plan and inspection pack spec TEST-SP04…SP08, SP14; #2027): the plan routes, the club
// setting `trainingPlanAuthor` and a group's season or age category set through the groups API.
import { expect, type APIRequestContext } from '@playwright/test'
import { OPTIMISTIC_LOCK_HEADER, call } from './club'
import { getGroup, updateGroup } from './groups'
import { updateClubSettings } from './members'

export type PlanCounts = { sessions: number; covered: number; missing: number; cancelled: number }

export type PlanBody = {
  groups: { id: string; name: string }[]
  group: {
    id: string
    name: string
    sectionId: string
    ageCategory: string | null
    season: { startsOn: string; endsOn: string } | null
  } | null
  author: 'coach' | 'coordinator'
  canWrite: boolean
  from: string | null
  to: string | null
  currentWeekStart: string | null
  weeks: {
    weekStart: string
    weekEnd: string
    plan: {
      id: string
      theme: string
      goal: string
      note: string
      outline: { id: string; topic: string } | null
      updatedAt: string
    } | null
    counts: PlanCounts
  }[]
  code?: string
}

export type OverviewBody = {
  weeks: string[]
  groups: { id: string; name: string; weeks: { weekStart: string; planned: boolean; counts: PlanCounts }[] }[]
  code?: string
}

export type WrittenWeek = { id: string; weekStart: string; updatedAt: string; code?: string; fieldErrors?: object }

export function planUrl(query: { groupId?: string; from?: string; to?: string } = {}): string {
  const params = new URLSearchParams(query)
  const search = params.toString()
  return `/api/training/plan${search ? `?${search}` : ''}`
}

export function readPlan(request: APIRequestContext, token: string, query: Parameters<typeof planUrl>[0] = {}) {
  return call<PlanBody>(request, 'GET', planUrl(query), token)
}

export function readOverview(request: APIRequestContext, token: string, sectionId?: string) {
  return call<OverviewBody>(
    request,
    'GET',
    `/api/training/plan/overview${sectionId ? `?sectionId=${sectionId}` : ''}`,
    token,
  )
}

export function createWeek(
  request: APIRequestContext,
  token: string,
  data: { groupId: string; weekStart: string; theme: string; goal?: string; note?: string; outlineId?: string | null },
) {
  return call<WrittenWeek>(request, 'POST', '/api/training/plan/weeks', token, { data })
}

export function updateWeek(
  request: APIRequestContext,
  token: string,
  id: string,
  data: Record<string, unknown>,
  lockToken: string | null,
) {
  return call<WrittenWeek>(request, 'PUT', `/api/training/plan/weeks/${id}`, token, {
    data,
    headers: lockToken ? { [OPTIMISTIC_LOCK_HEADER]: lockToken } : {},
  })
}

export function deleteWeek(request: APIRequestContext, token: string, id: string, lockToken: string | null) {
  return call<WrittenWeek>(request, 'DELETE', `/api/training/plan/weeks/${id}`, token, {
    headers: lockToken ? { [OPTIMISTIC_LOCK_HEADER]: lockToken } : {},
  })
}

/** Sets who writes the season plan in the club (`coach` or `coordinator`). */
export async function setPlanAuthor(request: APIRequestContext, adminToken: string, author: 'coach' | 'coordinator') {
  const saved = await updateClubSettings(request, adminToken, { trainingPlanAuthor: author })
  expect(saved.status, JSON.stringify(saved.body)).toBe(200)
}

/** Changes fields of a group (its season, its age category) with its current lock token. */
export async function changeGroup(
  request: APIRequestContext,
  adminToken: string,
  groupId: string,
  fields: Record<string, unknown>,
) {
  const group = await getGroup(request, adminToken, groupId)
  expect(group.status, JSON.stringify(group.body)).toBe(200)
  const lock = (group.body as { updatedAt?: string } | null)?.updatedAt ?? null
  const saved = await updateGroup(request, adminToken, { id: groupId, ...fields }, lock)
  expect(saved.status, JSON.stringify(saved.body)).toBe(200)
}

const DAY_MS = 86_400_000

/** The Monday of the week holding `date` (`YYYY-MM-DD`). */
export function mondayOf(date: string): string {
  const day = new Date(`${date}T00:00:00Z`)
  return new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY_MS).toISOString().slice(0, 10)
}

/** The day `days` after `date`. */
export function plusDays(date: string, days: number): string {
  return new Date(new Date(`${date}T00:00:00Z`).getTime() + days * DAY_MS).toISOString().slice(0, 10)
}
