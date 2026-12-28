// Raw SQL of `activities` (engineering standards S5.8: raw SQL lives in a module's data/queries.ts and takes the
// organization explicitly).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { lockOccupancy } from '@/modules/foundation'
import { CalendarFeed, CompetitionResult } from './entities'
import type { DeclarationStatus, Declared } from '../lib/policy'

/**
 * Serializes every session write of one organization (a new series, a series edit, a moved session, a one-off event,
 * the generator) until the caller's transaction ends, so two writes cannot each pass the conflict check and overbook a
 * place or a coach together (`.ai/review-checklist.md`: an availability decision that races takes a lock). It is the
 * organization's one occupancy lock (facilities spec DD-43), so a session write and a facility rental or closure
 * serialize too.
 */
export async function lockSchedule(em: EntityManager, organizationId: string): Promise<void> {
  await lockOccupancy(em, organizationId)
}

/**
 * Sets `needs_reschedule` on the `planned` sessions of the given places that overlap `start`–`end` and are not flagged
 * yet (facilities spec, `facilities.closure.created`; DD-20, DD-43): one conditional update, so a repeated call flags
 * nothing twice and needs no schedule lock. Returns the ids it flagged.
 */
export async function flagSessionsForReschedule(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
  placeIds: readonly string[],
  window: { start: Date; end: Date },
): Promise<string[]> {
  if (placeIds.length === 0) return []
  const placeholders = placeIds.map(() => '?').join(', ')
  const rows = await em.execute<{ id: string }[]>(
    `update activities_occurrences
     set needs_reschedule = true, updated_at = now()
     where tenant_id = ? and organization_id = ? and deleted_at is null and status = 'planned'
       and needs_reschedule = false and place_id in (${placeholders}) and start_at < ? and end_at > ?
     returning id`,
    [scope.tenantId, scope.organizationId, ...placeIds, window.end, window.start],
  )
  return rows.map((row) => row.id)
}

/**
 * The planned club events of the organization whose every live part has ended before `now` (club events spec B-T1
 * views "Upcoming" / "Past"): a part with a group ends with its live session, an open part with its own `ends_at`. An
 * event without a live part is never past.
 */
export async function pastClubEventIds(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
  now: Date,
): Promise<string[]> {
  const rows = await em.execute<{ id: string }[]>(
    `select e.id
     from activities_club_events e
     where e.tenant_id = ? and e.organization_id = ? and e.deleted_at is null and e.status = 'planned'
       and exists (
         select 1 from activities_club_event_parts p
         where p.club_event_id = e.id and p.organization_id = e.organization_id and p.deleted_at is null
       )
       and not exists (
         select 1
         from activities_club_event_parts p
         left join activities_occurrences o
           on o.activity_id = p.activity_id and o.organization_id = p.organization_id and o.deleted_at is null
         where p.club_event_id = e.id and p.organization_id = e.organization_id and p.deleted_at is null
           and coalesce(o.end_at, p.ends_at) >= ?
       )`,
    [scope.tenantId, scope.organizationId, now],
  )
  return rows.map((row) => row.id)
}

/** The live participant results of a competition session, oldest first (any-discipline spec REQ-AD08, #1503). */
export async function liveResults(
  em: EntityManager,
  occurrence: { id: string; tenantId: string; organizationId: string },
): Promise<CompetitionResult[]> {
  return em.find(
    CompetitionResult,
    {
      tenantId: occurrence.tenantId,
      organizationId: occurrence.organizationId,
      occurrenceId: occurrence.id,
      deletedAt: null,
    },
    { orderBy: { createdAt: 'asc' } },
  )
}

/** A coach's mark on a settled session as the attendance statistics read it (#1706). */
export type SettledMarkRow = {
  occurrenceId: string
  personId: string
  actual: 'present' | 'late' | 'absent'
  declared: Declared
  declarationStatus: DeclarationStatus
  declaredAt: Date | null
}

/**
 * The live marks (`actual` set) on the given sessions of one organization, as plain rows (attendance statistics,
 * TEST-ST10, #1706): a coach with 15 groups reads about 45 000 of them for a season, which entity hydration made take
 * seconds. One statement per call; the caller passes the settled training sessions it already read in its scope. With
 * `personId`, only that person's marks (the guardian's and the member's view, #1707).
 */
export async function settledMarksOf(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
  occurrenceIds: readonly string[],
  personId?: string,
): Promise<SettledMarkRow[]> {
  if (occurrenceIds.length === 0) return []
  const rows = await em.execute<
    {
      occurrence_id: string
      person_id: string
      actual: SettledMarkRow['actual']
      declared: Declared
      declaration_status: DeclarationStatus
      declared_at: Date | string | null
    }[]
  >(
    `select a.occurrence_id, a.person_id, a.actual, a.declared, a.declaration_status, a.declared_at
       from activities_attendances a
      where a.tenant_id = ? and a.organization_id = ? and a.occurrence_id = any(?::uuid[])
        and a.deleted_at is null and a.actual is not null${personId ? ' and a.person_id = ?' : ''}`,
    [scope.tenantId, scope.organizationId, `{${occurrenceIds.join(',')}}`, ...(personId ? [personId] : [])],
  )
  return rows.map((row) => ({
    occurrenceId: row.occurrence_id,
    personId: row.person_id,
    actual: row.actual,
    declared: row.declared,
    declarationStatus: row.declaration_status,
    declaredAt: row.declared_at === null ? null : new Date(row.declared_at),
  }))
}

/**
 * Deletes a user's calendar feeds in one club, live or dead (calendar subscription feed spec REQ-CF08, #1827): the
 * anonymisation's erase step and the closed account's subscriber. Returns the rows deleted.
 */
export function deleteCalendarFeedsOfUser(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
  userId: string,
): Promise<number> {
  return em.nativeDelete(CalendarFeed, { tenantId: scope.tenantId, organizationId: scope.organizationId, userId })
}

/**
 * Revokes every live calendar feed of a user in one club (calendar subscription feed spec REQ-CF09, owner decision on
 * #1954): the holder's password was changed, reset or copied from a linked club. Sets `deleted_at` (as
 * `activities.calendar_feed.revoke` does), so each old address answers 404 at once; the user issues a new one. Only
 * that user's rows: other people's feeds of the same child stay. Returns the rows revoked.
 */
export function revokeCalendarFeedsOfUserIn(
  container: AwilixContainer,
  scope: { tenantId: string; organizationId: string },
  userId: string,
  now: Date = new Date(),
): Promise<number> {
  return container
    .resolve<EntityManager>('em')
    .fork()
    .nativeUpdate(
      CalendarFeed,
      { tenantId: scope.tenantId, organizationId: scope.organizationId, userId, deletedAt: null },
      { deletedAt: now, updatedAt: now },
    )
}

/** The same with a fresh entity manager of the container (the `people.person.account_closed` subscriber). */
export function deleteCalendarFeedsOfUserIn(
  container: AwilixContainer,
  scope: { tenantId: string; organizationId: string },
  userId: string,
): Promise<number> {
  return deleteCalendarFeedsOfUser(container.resolve<EntityManager>('em').fork(), scope, userId)
}

/**
 * The club's earliest session that has attendance rows, is not cancelled and started by `now` (the
 * `first_session_with_attendance` milestone, #1950); deleted sessions and rows included. At most one row: the scope,
 * the start and the status, no id.
 */
export async function earliestSessionWithAttendance(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
  now: Date,
): Promise<Array<{ tenantId: string; organizationId: string; startAt: Date | string; status: string }>> {
  const rows = await em.execute<
    Array<{ tenant_id: string; organization_id: string; start_at: Date | string; status: string }>
  >(
    `select o.tenant_id, o.organization_id, o.start_at, o.status
       from activities_occurrences o
      where o.tenant_id = ? and o.organization_id = ?
        and o.status <> 'cancelled'
        and o.start_at <= ?
        and exists (
          select 1
            from activities_attendances a
           where a.tenant_id = o.tenant_id and a.organization_id = o.organization_id
             and a.occurrence_id = o.id
        )
      order by o.start_at asc
      limit 1`,
    [scope.tenantId, scope.organizationId, now],
  )
  return rows.map((row) => ({
    tenantId: row.tenant_id,
    organizationId: row.organization_id,
    startAt: row.start_at,
    status: row.status,
  }))
}

/**
 * The group's last session with a live sent squad that starts before `before`, other than `exceptId` (match call-up
 * spec phase 3a, "Copy the last squad", REQ-SQ07; #2057): the latest by start, of any status (a cancelled match's
 * squad is still the coach's last one). Null when the group has none.
 */
export async function lastSquadSessionOfGroup(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
  input: { groupId: string; before: Date; exceptId: string },
): Promise<{ occurrenceId: string; startAt: Date } | null> {
  const rows = await em.execute<{ occurrence_id: string; start_at: Date | string }[]>(
    `select o.id as occurrence_id, o.start_at
     from activities_squads s
     join activities_occurrences o
       on o.id = s.occurrence_id and o.tenant_id = s.tenant_id and o.organization_id = s.organization_id
     where s.tenant_id = ? and s.organization_id = ? and s.deleted_at is null
       and o.deleted_at is null and o.group_id = ? and o.start_at < ? and o.id <> ?
     order by o.start_at desc, o.id desc
     limit 1`,
    [scope.tenantId, scope.organizationId, input.groupId, input.before, input.exceptId],
  )
  const row = rows[0]
  return row ? { occurrenceId: row.occurrence_id, startAt: new Date(row.start_at) } : null
}
