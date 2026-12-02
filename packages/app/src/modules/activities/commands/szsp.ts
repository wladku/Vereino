// `activities.szsp.mark` (SZSP copy view spec REQ-SZ03, DD-SZ06…DD-SZ09; #1020): the coach of the group, the section's
// coordinator or the club administrator ticks school sessions as "planned in SZSP" after entering them in PZPN's
// system, or removes the tick. One request names 1–100 sessions; every one must be a school session within the
// caller's grant, else the whole request answers 404 `szsp_session_not_found` and writes nothing.
//
// A tick carries the fingerprint the view showed (DD-SZ08): the command recomputes it, and a session whose values
// changed since is refused — a single-session request with 409 `szsp_mark_stale`, a bulk request by listing it in its
// results while the others are marked. The mark records who (the caller's own person) and when. The columns are
// written with a plain update that leaves the session's `updated_at` as it is, so an open session edit form gets no
// 409 because of a tick. `copied` belongs to phase 3 and answers 400 `szsp_mark_unavailable`. Undo writes the marks
// back as they were. Nothing is sent to SZSP (REQ-SZ11).
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { grantContaining, type ActingRole, type Scope } from '@vereino/core'
import { foundationErrors, scopeContract, trustedScopeOf } from '@/modules/foundation'
import { activitiesErrors } from '../api/errors'
import { Occurrence } from '../data/entities'
import { szspMarkSchema } from '../data/validators'
import { clubPzpnSchool, findGroups, type ActivitiesScope, type ClubPzpnSchool } from '../services/directory'
import type { SzspLevel } from '../lib/szsp'
import { isSchoolTeam, szspSessionItems } from '../services/szsp-view'
import { OCCURRENCE_RESOURCE_KIND } from './occurrences'
import { COACH_KINDS, activitiesLog, inWriteTransaction, scheduleTarget, selfPersonId } from './shared'

/** One session's planned mark as stored. */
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
  scope: ActivitiesScope
  actingRole: ActingRole
  byPersonId: string | null
  results: SzspMarkOutcome[]
  before: SzspPlannedMark[]
  after: SzspPlannedMark[]
}

function markOf(row: Occurrence): SzspPlannedMark {
  return {
    occurrenceId: row.id,
    at: row.szspPlannedAt ? row.szspPlannedAt.toISOString() : null,
    byPersonId: row.szspPlannedByPersonId ?? null,
    fingerprint: row.szspPlannedFingerprint ?? null,
  }
}

/** Writes one session's mark without touching `updated_at` (DD-SZ08). */
async function writeMark(em: EntityManager, scope: ActivitiesScope, mark: SzspPlannedMark): Promise<void> {
  await em.execute(
    `update "activities_occurrences" set "szsp_planned_at" = ?, "szsp_planned_by_person_id" = ?, "szsp_planned_fingerprint" = ? where "id" = ? and "tenant_id" = ? and "organization_id" = ?`,
    [mark.at, mark.byPersonId, mark.fingerprint, mark.occurrenceId, scope.tenantId, scope.organizationId],
  )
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
    if (input.mark === 'copied') return activitiesErrors.throw('szsp_mark_unavailable')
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
          ).map((item) => [item.occurrenceId, item.plannedFingerprint]),
        )
      : new Map<string, string>()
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
        before.push(markOf(session))
        after.push(next)
        await writeMark(em, scope, next)
        results.push({ occurrenceId, ok: true, at: next.at })
      }
      const refused = results.find((outcome) => !outcome.ok)
      if (input.sessions.length === 1 && refused) {
        return activitiesErrors.throw('szsp_mark_stale', { occurrenceId: refused.occurrenceId })
      }
      return { scope, actingRole, byPersonId, results, before, after }
    })
  },
  async buildLog({ result }) {
    const first = result.after[0]?.occurrenceId ?? result.results[0]?.occurrenceId ?? result.scope.organizationId
    return activitiesLog({
      result: {
        entity: { id: first, ...result.scope },
        actingRole: result.actingRole,
        before: { sessions: result.before },
      },
      resourceKind: OCCURRENCE_RESOURCE_KIND,
      labelKey: 'activities.audit.szsp.mark',
      fallback: 'Mark sessions as planned in SZSP',
      after: { sessions: result.after },
      context: { mark: 'planned', occurrenceIds: result.after.map((mark) => mark.occurrenceId) },
    })
  },
  async undo({ logEntry, ctx }) {
    const before = (logEntry.snapshotBefore as { sessions?: SzspPlannedMark[] } | null)?.sessions ?? []
    if (before.length === 0) return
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
    for (const mark of before) await writeMark(em, scope, mark)
  },
}

registerCommand(szspMarkCommand)
