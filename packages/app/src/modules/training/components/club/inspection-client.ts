// The HTTP side of the inspection pack pages (season plan and inspection pack spec, phase 1; #2026): the pack of a
// group and a month (`GET /api/training/inspection`), with the print sheets for the print page. A group the caller
// does not reach answers 404, a caller without `training.inspection.view` 403; both become a state of the page, never
// a thrown query error, so the platform's "Access denied" toast stays away.
import { useQuery } from '@tanstack/react-query'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { OWN_FORBIDDEN_HEADERS } from '@vereino/ui'
import type { OutlineReviewStatus } from '../../lib/review'
import type { PrintableOutline } from './OutlinePrintPage'

export const INSPECTION_HREF = '/club/training/inspection'

/** The pack page, or its print page, of a group and a month. */
export function inspectionHref(target: { groupId?: string | null; month?: string | null; print?: boolean }): string {
  const params = new URLSearchParams()
  if (target.groupId) params.set('groupId', target.groupId)
  if (target.month) params.set('month', target.month)
  const query = params.toString()
  return `${INSPECTION_HREF}${target.print ? '/print' : ''}${query ? `?${query}` : ''}`
}

export type InspectionSession = {
  id: string
  activityId: string
  activityName: string | null
  type: string
  status: string
  occurrenceDate: string
  startAt: string
  endAt: string
  placeLabel: string | null
  coachName: string | null
}

export type InspectionRow = {
  session: InspectionSession
  /** `reviewStatus`: the coordinator's review, the card's badge (#2028). */
  outline: { id: string; topic: string; source: 'session' | 'series'; reviewStatus?: OutlineReviewStatus } | null
}

export type InspectionSheet = PrintableOutline & { source: 'session' | 'series'; session: InspectionSession }

export type InspectionPack = {
  groups: { id: string; name: string }[]
  group: { id: string; name: string } | null
  month: string
  clubName: string | null
  counts: { sessions: number; covered: number; missing: number; cancelled: number }
  rows: InspectionRow[]
  cancelled: InspectionSession[]
  sheets?: InspectionSheet[]
}

export type InspectionLoad = { status: 'ok'; pack: InspectionPack } | { status: 'not_found' } | { status: 'forbidden' }

/** The month's name and year in the reader's locale. */
export function monthLabel(month: string, locale: string): string {
  return new Date(`${month}-01T12:00:00`).toLocaleDateString(locale, { month: 'long', year: 'numeric' })
}

/** The session's day and time in the reader's locale. */
export function sessionWhen(session: InspectionSession, locale: string): string {
  const day = new Date(`${session.occurrenceDate}T12:00:00`).toLocaleDateString(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
  const time = (value: string) => new Date(value).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
  return `${day}, ${time(session.startAt)}–${time(session.endAt)}`
}

export const INSPECTION_QUERY_KEY = 'training-inspection'

export function inspectionUrl(query: { groupId?: string | null; month?: string | null; sheets?: boolean }): string {
  const params = new URLSearchParams()
  if (query.groupId) params.set('groupId', query.groupId)
  if (query.month) params.set('month', query.month)
  if (query.sheets) params.set('sheets', '1')
  const search = params.toString()
  return `/api/training/inspection${search ? `?${search}` : ''}`
}

export function useInspectionPack(query: { groupId?: string | null; month?: string | null; sheets?: boolean }) {
  return useQuery({
    queryKey: [INSPECTION_QUERY_KEY, query.groupId ?? null, query.month ?? null, Boolean(query.sheets)],
    queryFn: async (): Promise<InspectionLoad> => {
      const call = await apiCall<InspectionPack>(inspectionUrl(query), { headers: OWN_FORBIDDEN_HEADERS })
      if (call.status === 404) return { status: 'not_found' }
      if (call.status === 403) return { status: 'forbidden' }
      if (!call.ok || !call.result) throw new Error(String(call.status))
      return { status: 'ok', pack: call.result }
    },
  })
}
