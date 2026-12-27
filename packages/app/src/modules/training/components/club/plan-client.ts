// The HTTP side of the season plan pages (season plan and inspection pack spec phase 2; #2027): the plan of a team
// group (`GET /api/training/plan`), the coordinator overview (`GET /api/training/plan/overview`) and the writes of a
// week. A group out of reach answers 404, a caller without `training.plan.view` 403; both become a state of the page,
// never a thrown query error, so the platform's "Access denied" toast stays away.
import { useQuery } from '@tanstack/react-query'
import { apiCall, apiCallOrThrow, withScopedApiRequestHeaders } from '@open-mercato/ui/backend/utils/apiCall'
import { buildOptimisticLockHeader } from '@open-mercato/ui/backend/utils/optimisticLock'
import { OWN_FORBIDDEN_HEADERS } from '@vereino/ui'

export const PLAN_HREF = '/club/training/plan'
export const PLAN_OVERVIEW_HREF = '/club/training/plan/overview'

export function planHref(groupId?: string | null): string {
  return groupId ? `${PLAN_HREF}?groupId=${encodeURIComponent(groupId)}` : PLAN_HREF
}

export type PlanCounts = { sessions: number; covered: number; missing: number; cancelled: number }

export type PlanWeekView = {
  id: string
  theme: string
  goal: string
  note: string
  outline: { id: string; topic: string } | null
  updatedAt: string
}

export type PlanWeekRow = { weekStart: string; weekEnd: string; plan: PlanWeekView | null; counts: PlanCounts }

export type SeasonPlan = {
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
  /** The Monday of the current week in the club’s time zone (#2035). */
  currentWeekStart: string | null
  weeks: PlanWeekRow[]
}

export type PlanOverview = {
  weeks: string[]
  groups: {
    id: string
    name: string
    sectionId: string
    weeks: { weekStart: string; planned: boolean; counts: PlanCounts }[]
  }[]
}

export type Load<T> = { status: 'ok'; data: T } | { status: 'not_found' } | { status: 'forbidden' }

export const PLAN_QUERY_KEY = 'training-plan'

async function load<T>(url: string): Promise<Load<T>> {
  const call = await apiCall<T>(url, { headers: OWN_FORBIDDEN_HEADERS })
  if (call.status === 404) return { status: 'not_found' }
  if (call.status === 403) return { status: 'forbidden' }
  if (!call.ok || !call.result) throw new Error(String(call.status))
  return { status: 'ok', data: call.result }
}

export function useSeasonPlan(groupId: string | null) {
  return useQuery({
    queryKey: [PLAN_QUERY_KEY, 'plan', groupId],
    queryFn: () => load<SeasonPlan>(`/api/training/plan${groupId ? `?groupId=${encodeURIComponent(groupId)}` : ''}`),
  })
}

export function usePlanOverview() {
  return useQuery({
    queryKey: [PLAN_QUERY_KEY, 'overview'],
    queryFn: () => load<PlanOverview>('/api/training/plan/overview'),
  })
}

export type PlanWeekInput = { theme: string; goal: string; note: string }

export async function createPlanWeek(
  input: PlanWeekInput & { groupId: string; weekStart: string },
  errorMessage: string,
): Promise<void> {
  await apiCallOrThrow(
    '/api/training/plan/weeks',
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) },
    { errorMessage },
  )
}

export async function updatePlanWeek(
  id: string,
  input: PlanWeekInput,
  lockToken: string,
  errorMessage: string,
): Promise<void> {
  await withScopedApiRequestHeaders(buildOptimisticLockHeader(lockToken), () =>
    apiCallOrThrow(
      `/api/training/plan/weeks/${encodeURIComponent(id)}`,
      { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) },
      { errorMessage },
    ),
  )
}

export async function deletePlanWeek(id: string, lockToken: string, errorMessage: string): Promise<void> {
  await withScopedApiRequestHeaders(buildOptimisticLockHeader(lockToken), () =>
    apiCallOrThrow(`/api/training/plan/weeks/${encodeURIComponent(id)}`, { method: 'DELETE' }, { errorMessage }),
  )
}

/** The field errors a refused write names (`fieldErrors` of the error body), keyed by field. */
export function fieldErrorsOf(error: unknown): Record<string, string> {
  const fieldErrors = (error as { fieldErrors?: unknown } | null)?.fieldErrors
  if (!fieldErrors || typeof fieldErrors !== 'object') return {}
  return Object.fromEntries(
    Object.entries(fieldErrors as Record<string, unknown>).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  )
}

/** "New outline for this week": the outline form for the group, with the week's theme, goal and age category. */
export function newOutlineForWeekHref(input: {
  groupId: string
  topic: string
  goal: string
  ageCategory: string | null
}): string {
  const params = new URLSearchParams({ groupId: input.groupId, topic: input.topic })
  if (input.goal) params.set('goal', input.goal)
  if (input.ageCategory) params.set('ageCategory', input.ageCategory)
  return `/club/training/outlines/new?${params.toString()}`
}

/** A week's days in the reader's locale, "28 Dec – 3 Jan". */
export function weekLabel(weekStart: string, weekEnd: string, locale: string): string {
  const day = (value: string) =>
    new Date(`${value}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short' })
  return `${day(weekStart)} – ${day(weekEnd)}`
}
