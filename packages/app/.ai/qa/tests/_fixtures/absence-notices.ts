// Absence notices (absence notices spec, D-059; #1420): the routes as the tests call them, and the attendance rows a
// notice wrote, read from the database (the `source` and `absence_notice_id` columns no route shows in full).
import type { APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { call, type Club } from './club'

export type NoticeWrite = {
  id?: string
  status?: string
  updatedAt?: string
  coveredSessions?: string[]
  skippedStarted?: number
  code?: string
  error?: string
}

export type NoticeView = {
  id: string
  personId: string
  reportedAs: string
  kind: string
  startsOn: string
  endsOn: string | null
  expectedReturnOn: string | null
  category: string | null
  hasNote: boolean
  status: string
  open: boolean
  updatedAt: string
  note?: string | null
  code?: string
}

const API = '/api/activities/absence-notices'

export function createNotice(request: APIRequestContext, token: string, data: Record<string, unknown>) {
  return call<NoticeWrite>(request, 'POST', API, token, { data })
}

export function updateNotice(request: APIRequestContext, token: string, id: string, data: Record<string, unknown>) {
  return call<NoticeWrite>(request, 'PUT', `${API}/${id}`, token, { data })
}

export function endNotice(request: APIRequestContext, token: string, id: string, data: Record<string, unknown>) {
  return call<NoticeWrite>(request, 'POST', `${API}/${id}/end`, token, { data })
}

export function withdrawNotice(request: APIRequestContext, token: string, id: string, data: Record<string, unknown>) {
  return call<NoticeWrite>(request, 'POST', `${API}/${id}/withdraw`, token, { data })
}

export function readNotice(request: APIRequestContext, token: string, id: string, occurrenceId?: string) {
  const query = occurrenceId ? `?occurrenceId=${occurrenceId}` : ''
  return call<NoticeView>(request, 'GET', `${API}/${id}${query}`, token)
}

export function listNotices(request: APIRequestContext, token: string, query = '') {
  return call<{ items?: NoticeView[]; total?: number; code?: string }>(request, 'GET', `${API}?${query}`, token)
}

export function previewNotice(request: APIRequestContext, token: string, query: Record<string, string>) {
  return call<{ sessions?: { id: string; occurrenceDate: string }[]; skippedStarted?: number; code?: string }>(
    request,
    'GET',
    `${API}/preview?${new URLSearchParams(query).toString()}`,
    token,
  )
}

export type AttendanceDbRow = {
  occurrence_id: string
  declared: string
  declaration_status: string
  source: string
  absence_notice_id: string | null
  declared_at: Date | null
}

/** The person's live attendance rows of the given sessions, from the database. */
export async function attendanceRowsOf(club: Club, personId: string, occurrenceIds: readonly string[]) {
  return withClient(async (client) => {
    const result = await client.query<AttendanceDbRow>(
      `select occurrence_id, declared, declaration_status, source, absence_notice_id, declared_at
         from activities_attendances
        where tenant_id = $1 and person_id = $2 and occurrence_id = any($3::uuid[]) and deleted_at is null`,
      [club.tenant.tenantId, personId, [...occurrenceIds]],
    )
    return new Map(result.rows.map((row) => [row.occurrence_id, row]))
  })
}

/** How many notices of the tenant (optionally of one person) the database holds. */
export async function noticeCount(tenantId: string, personId?: string): Promise<number> {
  return withClient(async (client) => {
    const result = await client.query<{ count: string }>(
      `select count(*) from activities_absence_notices where tenant_id = $1 ${personId ? 'and person_id = $2' : ''}`,
      personId ? [tenantId, personId] : [tenantId],
    )
    return Number(result.rows[0]?.count ?? 0)
  })
}

/** The stored note of a notice as the database holds it (encrypted at rest: never the plain text). */
export async function storedNote(tenantId: string, id: string): Promise<string | null> {
  return withClient(async (client) => {
    const result = await client.query<{ note: string | null }>(
      `select note from activities_absence_notices where tenant_id = $1 and id = $2`,
      [tenantId, id],
    )
    return result.rows[0]?.note ?? null
  })
}
