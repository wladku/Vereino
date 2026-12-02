// `activities.szsp.mark` (SZSP copy view spec REQ-SZ03, DD-SZ06…DD-SZ09; #1020): the coach of the group, the section's
// coordinator or the club administrator ticks school sessions as "planned in SZSP" after entering them in PZPN's
// system, or removes the tick. One request names 1–100 sessions; every one must be a school session within the
// caller's grant, else the whole request answers 404 `szsp_session_not_found` and writes nothing.
//
// A tick carries the fingerprint the view showed (DD-SZ08): the command recomputes it, and a session whose values
// changed since is refused — a single-session request with 409 `szsp_mark_stale`, a bulk request by listing it in its
// results while the others are marked. The mark records who (the caller's own person) and when. The columns are
// written with a plain update that leaves the session's `updated_at` as it is, so an open session edit form gets no
// 409 because of a tick. Undo writes the marks back as they were. Nothing is sent to SZSP (REQ-SZ11).
//
// `copied` (phase 3, REQ-SZ08; #1022) ticks a session's attendance as copied into SZSP the same way: its fingerprint
// is the hash of the players' SZSP statuses the view showed (`copiedFingerprint`), and it is stored in the session's
// `szsp_copied_*` columns. A cancelled session has no attendance to copy: ticking it answers 404 like a session
// outside the grant.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { RbacService } from '@open-mercato/core/modules/auth/services/rbacService'
import { enforceCommandOptimisticLock } from '@open-mercato/shared/lib/crud/optimistic-lock-command'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { grantContaining, type ActingRole, type Scope } from '@vereino/core'
import { foundationErrors, scopeContract, trustedScopeOf } from '@/modules/foundation'
import { activitiesErrors } from '../api/errors'
import { Attendance, Occurrence } from '../data/entities'
import { szspAttendanceOverrideSchema, szspMarkSchema } from '../data/validators'
import type { SzspLevel } from '../lib/szsp'
import type { SzspAttendanceStatus } from '../lib/szsp-attendance'
import { REPORTS_VIEW_FEATURE } from '../services/coach-units'
import { clubPzpnSchool, findGroups, type ActivitiesScope, type ClubPzpnSchool } from '../services/directory'
import { isSchoolTeam, szspSessionItems } from '../services/szsp-view'
import { ATTENDANCE_RESOURCE_KIND } from './attendance'
import { OCCURRENCE_RESOURCE_KIND } from './occurrences'
import { COACH_KINDS, PLAN_KINDS, activitiesLog, inWriteTransaction, scheduleTarget, selfPersonId } from './shared'

export type SzspMarkKind = 'planned' | 'copied'

/** One session's planned or copied mark as stored. */
export type SzspPlannedMark = {
  occurrenceId: string
  at: string | null
  byPersonId: string | null
  fingerprint: string | null
}

export type SzspMarkOutcome =
  | { occurrenceId: string; ok: true; at: string | null }
  | {
      occurrenceId: string
      ok: false
      error: 'szsp_mark_stale'
    }

export type SzspMarkResult = {
  mark: SzspMarkKind
  scope: ActivitiesScope
  actingRole: ActingRole
  byPersonId: string | null
  results: SzspMarkOutcome[]
  before: SzspPlannedMark[]
  after: SzspPlannedMark[]
}

function markOf(row: Occurrence, kind: SzspMarkKind): SzspPlannedMark {
  const [at, byPersonId, fingerprint] =
    kind === 'copied'
      ? [row.szspCopiedAt, row.szspCopiedByPersonId, row.szspCopiedFingerprint]
      : [row.szspPlannedAt, row.szspPlannedByPersonId, row.szspPlannedFingerprint]
  return {
    occurrenceId: row.id,
    at: at ? at.toISOString() : null,
    byPersonId: byPersonId ?? null,
    fingerprint: fingerprint ?? null,
  }
}

const MARK_UPDATES: Readonly<Record<SzspMarkKind, string>> = {
  planned: `update "activities_occurrences" set "szsp_planned_at" = ?, "szsp_planned_by_person_id" = ?, "szsp_planned_fingerprint" = ? where "id" = ? and "tenant_id" = ? and "organization_id" = ?`,
  copied: `update "activities_occurrences" set "szsp_copied_at" = ?, "szsp_copied_by_person_id" = ?, "szsp_copied_fingerprint" = ? where "id" = ? and "tenant_id" = ? and "organization_id" = ?`,
}

/** Writes one session's mark without touching `updated_at` (DD-SZ08). */
async function writeMark(
  em: EntityManager,
  scope: ActivitiesScope,
  kind: SzspMarkKind,
  mark: SzspPlannedMark,
): Promise<void> {
  await em.execute(MARK_UPDATES[kind], [
    mark.at,
    mark.byPersonId,
    mark.fingerprint,
    mark.occurrenceId,
    scope.tenantId,
    scope.organizationId,
  ])
}

/**
 * The live sessions among `ids` when every one is a school session within the caller's coach, coordinator or
 * administrator grant; otherwise 404 `szsp_session_not_found`. Returns them with the most privileged role used.
 */
async function authorizedSessions(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: ActivitiesScope,
  grants: Scope,
  ids: readonly string[],
): Promise<{ sessions: Occurrence[]; actingRole: ActingRole; school: ClubPzpnSchool }> {
  const unique = [...new Set(ids)]
  const sessions = await em.find(
    Occurrence,
    { id: { $in: unique }, ...scope, deletedAt: null },
    { orderBy: { id: 'asc' } },
  )
  if (sessions.length !== unique.length) return activitiesErrors.throw('szsp_session_not_found')
  const kinds = new Set<string>()
  for (const session of sessions) {
    const grant = grantContaining(grants, COACH_KINDS, scheduleTarget(session, session.id))
    if (!grant) return activitiesErrors.throw('szsp_session_not_found')
    kinds.add(grant.kind)
  }
  const school = await clubPzpnSchool(ctx.container, scope, em)
  const groups = await findGroups(ctx.container, scope, [...new Set(sessions.map((row) => row.groupId))], em)
  for (const session of sessions) {
    const group = groups.get(session.groupId)
    if (!group || !isSchoolTeam(school, group)) return activitiesErrors.throw('szsp_session_not_found')
  }
  const actingRole = COACH_KINDS.filter((kind) => kinds.has(kind)).at(-1) as ActingRole
  return { sessions, actingRole, school }
}

async function callerGrants(ctx: CommandRuntimeContext): Promise<{ scope: ActivitiesScope; grants: Scope }> {
  const scope = trustedScopeOf(ctx)
  if (!scope || !ctx.auth?.sub) return foundationErrors.throw('scope_denied')
  return { scope, grants: await scopeContract.resolve(ctx) }
}

const szspMarkCommand: CommandHandler<Record<string, unknown>, SzspMarkResult> = {
  id: 'activities.szsp.mark',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const input = szspMarkSchema.parse(rawInput)
    const kind: SzspMarkKind = input.mark
    const { scope, grants } = await callerGrants(ctx)
    const byPersonId = selfPersonId(grants)
    const now = new Date()
    const requested = input.sessions.map((entry) => entry.occurrenceId)
    // The values the view shows are read before the write transaction: they need the names and topics of other
    // modules' services, which read on their own connections (#728); the write then only updates the mark columns.
    const readEm = ctx.container.resolve<EntityManager>('em').fork()
    const checked = await authorizedSessions(ctx, readEm, scope, grants, requested)
    const level = checked.school.level as SzspLevel
    const current = input.value
      ? new Map(
          (
            await szspSessionItems(
              ctx.container,
              scope,
              checked.sessions,
              { level, timeZone: checked.school.timeZone },
              readEm,
            )
          ).map((item) => [item.occurrenceId, kind === 'copied' ? item.copiedFingerprint : item.plannedFingerprint]),
        )
      : new Map<string, string>()
    // A cancelled session has no attendance to copy (#1022).
    if (kind === 'copied' && input.value && checked.sessions.some((row) => row.status === 'cancelled')) {
      return activitiesErrors.throw('szsp_session_not_found')
    }
    return inWriteTransaction(ctx, 'activities.szsp.mark', async (em) => {
      const { sessions, actingRole } = await authorizedSessions(ctx, em, scope, grants, requested)
      const sent = new Map(input.sessions.map((entry) => [entry.occurrenceId, entry.fingerprint]))
      const byId = new Map(sessions.map((row) => [row.id, row]))
      const results: SzspMarkOutcome[] = []
      const before: SzspPlannedMark[] = []
      const after: SzspPlannedMark[] = []
      for (const occurrenceId of [...new Set(input.sessions.map((entry) => entry.occurrenceId))]) {
        const session = byId.get(occurrenceId) as Occurrence
        const fingerprint = current.get(occurrenceId) ?? null
        if (input.value && sent.get(occurrenceId) !== fingerprint) {
          results.push({ occurrenceId, ok: false, error: 'szsp_mark_stale' })
          continue
        }
        const next: SzspPlannedMark = input.value
          ? { occurrenceId, at: now.toISOString(), byPersonId, fingerprint }
          : { occurrenceId, at: null, byPersonId: null, fingerprint: null }
        before.push(markOf(session, kind))
        after.push(next)
        await writeMark(em, scope, kind, next)
        results.push({ occurrenceId, ok: true, at: next.at })
      }
      const refused = results.find((outcome) => !outcome.ok)
      if (input.sessions.length === 1 && refused) {
        return activitiesErrors.throw('szsp_mark_stale', { occurrenceId: refused.occurrenceId })
      }
      return { mark: kind, scope, actingRole, byPersonId, results, before, after }
    })
  },
  async buildLog({ result }) {
    const first = result.after[0]?.occurrenceId ?? result.results[0]?.occurrenceId ?? result.scope.organizationId
    return activitiesLog({
      result: {
        entity: { id: first, ...result.scope },
        actingRole: result.actingRole,
        before: { mark: result.mark, sessions: result.before },
      },
      resourceKind: OCCURRENCE_RESOURCE_KIND,
      labelKey: result.mark === 'copied' ? 'activities.audit.szsp.markCopied' : 'activities.audit.szsp.mark',
      fallback: result.mark === 'copied' ? 'Mark attendance as copied to SZSP' : 'Mark sessions as planned in SZSP',
      after: { mark: result.mark, sessions: result.after },
      context: { mark: result.mark, occurrenceIds: result.after.map((mark) => mark.occurrenceId) },
    })
  },
  async undo({ logEntry, ctx }) {
    const snapshot = logEntry.snapshotBefore as { mark?: SzspMarkKind; sessions?: SzspPlannedMark[] } | null
    const before = snapshot?.sessions ?? []
    if (before.length === 0) return
    // A log entry written before phase 3 holds planned marks only and names no mark.
    const kind: SzspMarkKind = snapshot?.mark === 'copied' ? 'copied' : 'planned'
    const em = ctx.transactionalEm
    if (!em) throw new Error('[internal] the SZSP mark undo needs the replay transaction')
    const { scope, grants } = await callerGrants(ctx)
    await authorizedSessions(
      ctx,
      em,
      scope,
      grants,
      before.map((mark) => mark.occurrenceId),
    )
    for (const mark of before) await writeMark(em, scope, kind, mark)
  },
}

registerCommand(szspMarkCommand)

// `activities.szsp.attendance_override` (SZSP copy view spec REQ-SZ07, DD-SZ12, Q-SZ02; #1022): the section's coordinator
// or the club administrator sets one player's SZSP status at one school session — "excused" for a parent who called the
// coach before the session — or clears it (null) to show the mapped status again. Needs `activities.reports.view` on
// top of the route's `activities.coach`, so a coach (who holds `view_own` only) is refused 403 `scope_denied`; a session
// outside the coordinator or administrator grant, or no school session, answers 404 `szsp_session_not_found`; a player
// without an attendance row at the session 404 `szsp_attendance_not_found`. `updatedAt` is the attendance row's version
// (409 `optimistic_lock_conflict`); the override bumps it, so a second open view is refused too. Vereino's own
// attendance (`actual`, `declared`) never changes. Undoable while the row is what the command wrote.

type OverrideSnapshot = { status: SzspAttendanceStatus | null; updatedAt: string }

export type SzspOverrideResult = {
  scope: ActivitiesScope
  actingRole: ActingRole
  attendanceId: string
  occurrenceId: string
  personId: string
  status: SzspAttendanceStatus | null
  updatedAt: string
  before: OverrideSnapshot
  after: OverrideSnapshot
}

/** The live school session within the caller's coordinator or administrator grant, else 404. */
async function overrideSession(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: ActivitiesScope,
  grants: Scope,
  occurrenceId: string,
): Promise<{ session: Occurrence; actingRole: ActingRole }> {
  const session = await em.findOne(Occurrence, { id: occurrenceId, ...scope, deletedAt: null })
  if (!session) return activitiesErrors.throw('szsp_session_not_found')
  const grant = grantContaining(grants, PLAN_KINDS, scheduleTarget(session, session.id))
  if (!grant) return activitiesErrors.throw('szsp_session_not_found')
  const school = await clubPzpnSchool(ctx.container, scope, em)
  const group = (await findGroups(ctx.container, scope, [session.groupId], em)).get(session.groupId)
  if (!group || !isSchoolTeam(school, group)) return activitiesErrors.throw('szsp_session_not_found')
  return { session, actingRole: grant.kind as ActingRole }
}

async function assertReportsView(ctx: CommandRuntimeContext, scope: ActivitiesScope): Promise<void> {
  const userId = ctx.auth?.sub
  const rbac = ctx.container.resolve<RbacService>('rbacService')
  if (!userId || !(await rbac.userHasAllFeatures(userId, [REPORTS_VIEW_FEATURE], scope))) {
    await foundationErrors.throw('scope_denied')
  }
}

const szspAttendanceOverrideCommand: CommandHandler<Record<string, unknown>, SzspOverrideResult> = {
  id: 'activities.szsp.attendance_override',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const input = szspAttendanceOverrideSchema.parse(rawInput)
    const { scope, grants } = await callerGrants(ctx)
    await assertReportsView(ctx, scope)
    return inWriteTransaction(ctx, 'activities.szsp.attendance_override', async (em) => {
      const { session, actingRole } = await overrideSession(ctx, em, scope, grants, input.occurrenceId)
      const row = await em.findOne(Attendance, {
        ...scope,
        occurrenceId: session.id,
        personId: input.personId,
        deletedAt: null,
      })
      if (!row) return activitiesErrors.throw('szsp_attendance_not_found')
      enforceCommandOptimisticLock({
        resourceKind: ATTENDANCE_RESOURCE_KIND,
        resourceId: row.id,
        current: row.updatedAt,
        expected: input.updatedAt,
      })
      const before: OverrideSnapshot = {
        status: row.szspStatusOverride ?? null,
        updatedAt: row.updatedAt.toISOString(),
      }
      row.szspStatusOverride = input.status
      row.updatedAt = new Date()
      await em.flush()
      const after: OverrideSnapshot = { status: input.status, updatedAt: row.updatedAt.toISOString() }
      return {
        scope,
        actingRole,
        attendanceId: row.id,
        occurrenceId: session.id,
        personId: row.personId,
        status: input.status,
        updatedAt: after.updatedAt,
        before,
        after,
      }
    })
  },
  async buildLog({ result }) {
    return activitiesLog({
      result: {
        entity: { id: result.attendanceId, ...result.scope },
        actingRole: result.actingRole,
        before: result.before,
      },
      resourceKind: ATTENDANCE_RESOURCE_KIND,
      labelKey: 'activities.audit.szsp.attendanceOverride',
      fallback: 'Change a player’s SZSP status',
      after: result.after,
      parent: { resourceKind: OCCURRENCE_RESOURCE_KIND, resourceId: result.occurrenceId },
      context: { occurrenceId: result.occurrenceId, personId: result.personId, status: result.status },
    })
  },
  async undo({ logEntry, ctx }) {
    const before = logEntry.snapshotBefore as OverrideSnapshot | null
    const after = logEntry.snapshotAfter as OverrideSnapshot | null
    const attendanceId = logEntry.resourceId
    if (!before || !attendanceId) return
    const em = ctx.transactionalEm
    if (!em) throw new Error('[internal] the SZSP override undo needs the replay transaction')
    const { scope, grants } = await callerGrants(ctx)
    await assertReportsView(ctx, scope)
    const row = await em.findOne(Attendance, { id: attendanceId, ...scope, deletedAt: null })
    if (!row) return activitiesErrors.throw('szsp_attendance_not_found')
    await overrideSession(ctx, em, scope, grants, row.occurrenceId)
    if (after?.updatedAt) {
      enforceCommandOptimisticLock({
        resourceKind: ATTENDANCE_RESOURCE_KIND,
        resourceId: row.id,
        current: row.updatedAt,
        expected: after.updatedAt,
      })
    }
    row.szspStatusOverride = before.status
    row.updatedAt = new Date()
    await em.flush()
  },
}

registerCommand(szspAttendanceOverrideCommand)
