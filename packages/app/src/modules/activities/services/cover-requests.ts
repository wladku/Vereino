// Reads of coach-to-coach cover requests (coach substitutions spec phase 1: REQ-CS01, REQ-CS02, *Users, Permissions,
// and Scope*, DD-CS06; #1581): who a request is offered to (the free coach candidates of the club on the session date),
// how the caller reads one request (the requester, a candidate while it is open, the acceptor, a coordinator of the
// session's section or an administrator; anyone else gets 404), and the lists `for=me` (own requests, offers, accepted
// ones) and `for=confirm` (accepted requests the caller confirms; 403 without a coordinator or administrator grant).
// Candidate status is recomputed at every read (*Security*). The note is decrypted only for a reader of the request.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { notFound } from '@open-mercato/shared/lib/crud/errors'
import { findOneWithDecryption, findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { findActingRole, type Scope, type ScopeTarget } from '@vereino/core'
import { foundationErrors, scopeContract } from '@/modules/foundation'
import { Activity, CoverRequest, Occurrence } from '../data/entities'
import {
  ACTIVE_COVER_STATUSES,
  coverConfirmationRule,
  coverDeadline,
  coverViewerRole,
  freeCoverCandidates,
  type CoverConfirmationRule,
  type CoverRequestStatus,
} from '../lib/cover-requests'
import { coverRequestBusyOf } from './substitution-writes'
import { busySessionsOf } from './substitutions'
import {
  coachCandidateIds,
  coverConfirmationSetting,
  findGroups,
  findPersons,
  findPlaces,
  findSections,
  type ActivitiesScope,
} from './directory'

/** A coordinator of the session's section or an administrator confirms and declines. */
const CONFIRM_KINDS = ['coordinator', 'club_admin'] as const

export type CoverViewerRole = 'requester' | 'acceptor' | 'confirmer' | 'candidate'

/** The session as a scope target: its section matches a coordinator's grant. */
function sessionTarget(
  row: Pick<Occurrence, 'id' | 'tenantId' | 'organizationId' | 'sectionId' | 'groupId'>,
): ScopeTarget {
  return {
    id: row.id,
    tenantId: row.tenantId,
    organizationId: row.organizationId,
    sectionId: row.sectionId,
    groupId: row.groupId,
  }
}

/** Whether the caller's grants confirm requests of this session (a section coordinator or an administrator). */
export function confirmsFor(
  grants: Scope,
  row: Pick<Occurrence, 'id' | 'tenantId' | 'organizationId' | 'sectionId' | 'groupId'>,
) {
  return findActingRole(grants, CONFIRM_KINDS, sessionTarget(row))
}

/** The person the caller is (their `self` grant), or null. */
export function selfOf(grants: Scope): string | null {
  return grants.find((grant) => grant.kind === 'self')?.ids?.[0] ?? null
}

/** The club setting `cover_confirmation` (DD-CS04; `coordinator` by default). */
export async function coverConfirmationOf(
  ctx: Pick<CommandRuntimeContext, 'container'>,
  scope: ActivitiesScope,
  em?: EntityManager,
): Promise<CoverConfirmationRule> {
  return coverConfirmationRule(await coverConfirmationSetting(ctx.container, scope, em))
}

/**
 * The free coach candidates of a session (DD-CS06): coach candidates of the club on the session date, without the
 * requester and without those busy then (planned sessions and accepted, unconfirmed cover requests).
 */
export async function freeCandidatesOf(
  ctx: Pick<CommandRuntimeContext, 'container'>,
  em: EntityManager,
  scope: ActivitiesScope,
  occurrence: Occurrence,
  requesterPersonId: string,
  exceptRequestId: string | null,
): Promise<string[]> {
  const candidates = await coachCandidateIds(ctx.container, scope, occurrence.occurrenceDate, em)
  const busy = (await busySessionsOf(em, scope, occurrence, candidates)).map((session) => session.coachPersonId)
  const free = freeCoverCandidates(candidates, busy, requesterPersonId)
  const result: string[] = []
  for (const personId of free) {
    if ((await coverRequestBusyOf(em, scope, occurrence, personId, exceptRequestId)).length === 0) result.push(personId)
  }
  return result
}

/** Whether `personId` is a free candidate of the request's session now (BR-CS2). */
export async function isFreeCandidate(
  ctx: Pick<CommandRuntimeContext, 'container'>,
  em: EntityManager,
  scope: ActivitiesScope,
  occurrence: Occurrence,
  request: Pick<CoverRequest, 'id' | 'requestedByPersonId'>,
  personId: string,
): Promise<boolean> {
  if (personId === request.requestedByPersonId) return false
  const candidates = await coachCandidateIds(ctx.container, scope, occurrence.occurrenceDate, em)
  if (!candidates.includes(personId)) return false
  if ((await busySessionsOf(em, scope, occurrence, [personId])).length > 0) return false
  return (await coverRequestBusyOf(em, scope, occurrence, personId, request.id)).length === 0
}

export type CoverRequestItem = {
  id: string
  occurrenceId: string
  status: CoverRequestStatus
  note: string | null
  requestedByPersonId: string
  requestedByName: string | null
  acceptedByPersonId: string | null
  acceptedByName: string | null
  acceptedAt: string | null
  decidedAt: string | null
  role: CoverViewerRole
  rule: CoverConfirmationRule
  deadline: string
  createdAt: string
  updatedAt: string
  occurrence: {
    id: string
    status: string
    activityName: string | null
    groupName: string | null
    sectionName: string | null
    placeName: string | null
    occurrenceDate: string
    startAt: string
    endAt: string
  }
}

type ReadContext = {
  ctx: Pick<CommandRuntimeContext, 'container'>
  em: EntityManager
  scope: ActivitiesScope
  grants: Scope
  selfPersonId: string | null
}

/** The caller's role for one request, recomputing candidate status; null = not a reader (404). */
async function roleOf(
  read: ReadContext,
  request: CoverRequest,
  occurrence: Occurrence,
): Promise<CoverViewerRole | null> {
  const isConfirmer = confirmsFor(read.grants, occurrence) !== null
  const known = coverViewerRole(request, { personId: read.selfPersonId, isCandidate: false, isConfirmer: false })
  if (known) return known
  const isCandidate =
    request.status === 'open' && read.selfPersonId !== null
      ? await isFreeCandidate(read.ctx, read.em, read.scope, occurrence, request, read.selfPersonId)
      : false
  return coverViewerRole(request, { personId: read.selfPersonId, isCandidate, isConfirmer })
}

async function itemsOf(
  read: ReadContext,
  rows: Array<{ request: CoverRequest; occurrence: Occurrence; role: CoverViewerRole }>,
): Promise<CoverRequestItem[]> {
  if (rows.length === 0) return []
  const { ctx, em, scope } = read
  const occurrences = rows.map((row) => row.occurrence)
  const [activities, groups, sections, places, persons, rule] = await Promise.all([
    em.find(
      Activity,
      { ...scope, id: { $in: [...new Set(occurrences.map((row) => row.activityId))] } },
      { fields: ['id', 'name'] },
    ),
    findGroups(ctx.container, scope, [...new Set(occurrences.map((row) => row.groupId))], em),
    findSections(ctx.container, scope, [...new Set(occurrences.map((row) => row.sectionId))], em),
    findPlaces(
      ctx.container,
      scope,
      [...new Set(occurrences.flatMap((row) => (row.placeId ? [row.placeId] : [])))],
      em,
    ),
    findPersons(
      ctx.container,
      scope,
      [
        ...new Set(rows.flatMap(({ request }) => [request.requestedByPersonId, request.acceptedByPersonId ?? null])),
      ].filter((id): id is string => typeof id === 'string'),
      em,
    ),
    coverConfirmationOf(ctx, scope, em),
  ])
  const activityNames = new Map(activities.map((row) => [row.id, row.name]))
  const name = (id: string | null | undefined): string | null => {
    const person = id ? persons.get(id) : undefined
    return person ? `${person.firstName} ${person.lastName}` : null
  }
  return rows.map(({ request, occurrence, role }) => ({
    id: request.id,
    occurrenceId: request.occurrenceId,
    status: request.status,
    note: request.note ?? null,
    requestedByPersonId: request.requestedByPersonId,
    requestedByName: name(request.requestedByPersonId),
    acceptedByPersonId: request.acceptedByPersonId ?? null,
    acceptedByName: name(request.acceptedByPersonId),
    acceptedAt: request.acceptedAt?.toISOString() ?? null,
    decidedAt: request.decidedAt?.toISOString() ?? null,
    role,
    rule,
    deadline: coverDeadline(occurrence.startAt).toISOString(),
    createdAt: request.createdAt.toISOString(),
    updatedAt: request.updatedAt.toISOString(),
    occurrence: {
      id: occurrence.id,
      status: occurrence.status,
      activityName: activityNames.get(occurrence.activityId) ?? null,
      groupName: groups.get(occurrence.groupId)?.name ?? null,
      sectionName: sections.get(occurrence.sectionId)?.name ?? null,
      placeName: occurrence.placeId ? (places.get(occurrence.placeId)?.name ?? null) : (occurrence.venueName ?? null),
      occurrenceDate: occurrence.occurrenceDate,
      startAt: occurrence.startAt.toISOString(),
      endAt: occurrence.endAt.toISOString(),
    },
  }))
}

async function readContext(ctx: CommandRuntimeContext, scope: ActivitiesScope): Promise<ReadContext> {
  const grants = await scopeContract.resolve(ctx)
  return {
    ctx,
    em: ctx.container.resolve<EntityManager>('em').fork(),
    scope,
    grants,
    selfPersonId: selfOf(grants),
  }
}

/** One request as the caller reads it, or 404 (also for a request of another club, D-034). */
export async function readCoverRequest(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  id: string,
): Promise<CoverRequestItem> {
  const read = await readContext(ctx, scope)
  const request = await findOneWithDecryption(read.em, CoverRequest, { ...scope, id, deletedAt: null }, {}, scope)
  const occurrence = request
    ? await read.em.findOne(Occurrence, { ...scope, id: request.occurrenceId, deletedAt: null })
    : null
  const role = request && occurrence ? await roleOf(read, request, occurrence) : null
  if (!request || !occurrence || !role) {
    const { translate } = await resolveTranslations()
    throw notFound(translate('foundation.errors.not_found', 'Not found'))
  }
  return (await itemsOf(read, [{ request, occurrence, role }]))[0]
}

export type CoverRequestListQuery = {
  for: 'me' | 'confirm'
  occurrenceId?: string
  page: number
  pageSize: number
}

export type CoverRequestPage = {
  items: CoverRequestItem[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

/** A club rarely has more open requests than this at once; the list reads them whole and pages in memory. */
const MAX_ACTIVE_REQUESTS = 500

/**
 * `for=me`: the caller's own active requests, the open ones offered to them and the ones they accepted; `for=confirm`:
 * the accepted requests of the sections they coordinate (every one for an administrator), 403 without such a grant.
 * Only requests that still hold a planned session, soonest session first.
 */
export async function listCoverRequests(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  query: CoverRequestListQuery,
): Promise<CoverRequestPage> {
  const read = await readContext(ctx, scope)
  if (
    query.for === 'confirm' &&
    !read.grants.some((grant) => grant.kind === 'coordinator' || grant.kind === 'club_admin')
  ) {
    return foundationErrors.throw('scope_denied')
  }
  const requests = await findWithDecryption(
    read.em,
    CoverRequest,
    {
      ...scope,
      deletedAt: null,
      status: query.for === 'confirm' ? 'accepted' : { $in: [...ACTIVE_COVER_STATUSES] },
      ...(query.occurrenceId ? { occurrenceId: query.occurrenceId } : {}),
    },
    { limit: MAX_ACTIVE_REQUESTS, orderBy: { createdAt: 'asc', id: 'asc' } },
    scope,
  )
  const occurrences = requests.length
    ? await read.em.find(Occurrence, {
        ...scope,
        deletedAt: null,
        status: 'planned',
        id: { $in: [...new Set(requests.map((row) => row.occurrenceId))] },
      })
    : []
  const byId = new Map(occurrences.map((row) => [row.id, row]))
  const visible: Array<{ request: CoverRequest; occurrence: Occurrence; role: CoverViewerRole }> = []
  for (const request of requests) {
    const occurrence = byId.get(request.occurrenceId)
    if (!occurrence) continue
    const role = await roleOf(read, request, occurrence)
    if (!role) continue
    if (query.for === 'confirm' ? role !== 'confirmer' : role === 'confirmer') continue
    visible.push({ request, occurrence, role })
  }
  visible.sort(
    (a, b) =>
      a.occurrence.startAt.getTime() - b.occurrence.startAt.getTime() || a.request.id.localeCompare(b.request.id),
  )
  const total = visible.length
  const start = (query.page - 1) * query.pageSize
  return {
    items: await itemsOf(read, visible.slice(start, start + query.pageSize)),
    total,
    page: query.page,
    pageSize: query.pageSize,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  }
}
