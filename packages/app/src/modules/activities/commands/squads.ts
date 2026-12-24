// `activities.squads.set` (match call-up spec *API, Command, and Error Contracts*, DD-SQ05–DD-SQ09; phase 1, #1927;
// Q-SQ02 approved by the owner on PR #1886, 2026-12-22):
// - the session's coach (an assistant with a `coach` grant), the assigned coach of a re-staffed session, the section
//   coordinator or the club administrator — the check-off grants (DD-SQ07) — sends the whole squad of one match,
//   sparring or tournament session; send = save, no draft (DD-SQ05);
// - the session is row-locked, so two first sends run one after the other: the second finds the squad and answers 409
//   `squad_conflict` (as does a change with a stale `updatedAt`, DD-SQ06), with the current squad;
// - every person must be a participant of the session's group on its date (422 `squad_person_not_candidate`, naming
//   them under `field: personIds`); 1–60 persons; only while the session is planned and has not started (409
//   `squad_closed`);
// - the members are replaced as a set; `activities.squad.sent` carries the session, the squad and the ids added and
//   removed (ids only), after the commit;
// - not undoable (DD-SQ09): the notices of phase 2 cannot be taken back; the audit entry holds ids and counts only and
//   no redo input.
import { randomUUID } from 'node:crypto'
import { UniqueConstraintViolationException } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import type { ActingRole } from '@vereino/core'
import { authorizeScoped, trustedScopeOf, type TargetLock } from '@/modules/foundation'
import { activitiesErrors } from '../api/errors'
import { Activity, Occurrence, Squad, SquadMember } from '../data/entities'
import { squadSetSchema } from '../data/validators'
import { squadDiff, squadProblem, squadVersionMatches, uniqueIds } from '../lib/squads'
import { rosterOn } from '../services/directory'
import { sentSquads, squadView, type SquadView } from '../services/squads'
import { CHECK_OFF_KINDS, checkOffRole, checkOffTarget } from './check-off'
import { emitAfterCommit, inWriteTransaction, selfPersonId } from './shared'

export const SQUAD_RESOURCE_KIND = 'activities.squad'

export type SquadSetResult = {
  tenantId: string
  organizationId: string
  occurrenceId: string
  activityId: string
  squadId: string
  actingRole: ActingRole
  added: string[]
  removed: string[]
  memberCount: number
  sentAt: Date
  firstSend: boolean
}

function loadOccurrence(ctx: CommandRuntimeContext) {
  return (em: EntityManager, id: string, lock: TargetLock): Promise<Occurrence | null> => {
    const scope = trustedScopeOf(ctx)
    if (!scope) return Promise.resolve(null)
    return em.findOne(Occurrence, { id, ...scope, deletedAt: null }, lock)
  }
}

/**
 * 409 `squad_conflict` with the session's current squad: read in the command's transaction (a stale version), or on a
 * fresh EntityManager once a racing write has rolled it back (`em` omitted).
 */
async function throwConflict(
  ctx: CommandRuntimeContext,
  occurrence: Pick<Occurrence, 'id' | 'tenantId' | 'organizationId' | 'groupId' | 'occurrenceDate'>,
  txEm?: EntityManager,
): Promise<never> {
  const scope = { tenantId: occurrence.tenantId, organizationId: occurrence.organizationId }
  const em = txEm ?? ctx.container.resolve<EntityManager>('em').fork()
  const current = (await sentSquads(em, scope, [occurrence.id])).get(occurrence.id)
  const squad: SquadView | null = await squadView(ctx.container, scope, occurrence, current, em)
  return activitiesErrors.throw('squad_conflict', { squad })
}

const setCommand: CommandHandler<Record<string, unknown>, SquadSetResult> = {
  id: 'activities.squads.set',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const now = new Date()
    const userId = ctx.auth?.sub
    if (!userId) throw new Error('[internal] activities.squads.set needs a signed-in user')
    const seen: { occurrence?: Occurrence } = {}
    try {
      return await inWriteTransaction(ctx, 'activities.squads.set', async (em) => {
        const load = loadOccurrence(ctx)
        const authorized = await authorizeScoped(
          {
            input: squadSetSchema,
            resourceKind: SQUAD_RESOURCE_KIND,
            allowedKinds: CHECK_OFF_KINDS,
            loadTarget: (parsed, txEm, lock) => load(txEm, parsed.id, lock),
            resolveTarget: (_parsed, entity) => checkOffTarget(entity as Occurrence),
            // The version is the squad's own `updated_at`, compared below; the session is only row-locked.
            lock: 'none',
          },
          rawInput,
          ctx,
          em,
        )
        const occurrence = authorized.entity as Occurrence
        seen.occurrence = occurrence
        const { parsed } = authorized
        const scope = { tenantId: occurrence.tenantId, organizationId: occurrence.organizationId }
        const activity = await em.findOne(Activity, { ...scope, id: occurrence.activityId }, { fields: ['id', 'type'] })
        const roster = await rosterOn(ctx.container, scope, occurrence.groupId, occurrence.occurrenceDate, em)
        const candidateIds = new Set(roster.filter((entry) => entry.role === 'participant').map((e) => e.personId))
        const personIds = uniqueIds(parsed.personIds)
        const problem = squadProblem({
          activityType: activity?.type ?? null,
          session: occurrence,
          personIds,
          candidateIds,
          now,
        })
        if (problem?.code === 'squad_not_allowed' || problem?.code === 'squad_closed') {
          await activitiesErrors.throw(problem.code)
        }
        const existing = await em.findOne(Squad, { ...scope, occurrenceId: occurrence.id, deletedAt: null })
        if (!squadVersionMatches(existing?.updatedAt ?? null, parsed.updatedAt))
          await throwConflict(ctx, occurrence, em)
        if (problem?.code === 'squad_person_not_candidate') {
          await activitiesErrors.throw(problem.code, { field: 'personIds', personIds: problem.personIds })
        }
        if (problem) await activitiesErrors.throw(problem.code)

        const members = existing ? await em.find(SquadMember, { ...scope, squadId: existing.id }) : []
        const { added, removed } = squadDiff(
          members.map((row) => row.personId),
          personIds,
        )
        const squad =
          existing ??
          em.create(Squad, {
            id: randomUUID(),
            ...scope,
            occurrenceId: occurrence.id,
            sentByUserId: userId,
            sentAt: now,
          })
        squad.sentByUserId = userId
        squad.sentByPersonId = selfPersonId(authorized.scope)
        squad.sentAt = now
        squad.updatedAt = now
        em.persist(squad)
        if (removed.length > 0) {
          await em.nativeDelete(SquadMember, { ...scope, squadId: squad.id, personId: { $in: removed } })
        }
        for (const personId of added) {
          em.persist(
            em.create(SquadMember, {
              id: randomUUID(),
              ...scope,
              squadId: squad.id,
              occurrenceId: occurrence.id,
              personId,
            }),
          )
        }
        await em.flush()
        return {
          ...scope,
          occurrenceId: occurrence.id,
          activityId: occurrence.activityId,
          squadId: squad.id,
          actingRole: checkOffRole(authorized.actingRole),
          added,
          removed,
          memberCount: personIds.length,
          sentAt: now,
          firstSend: !existing,
        }
      }).then(async (result) => {
        await emitAfterCommit(
          'activities.squad.sent',
          { tenantId: result.tenantId, organizationId: result.organizationId },
          {
            occurrenceId: result.occurrenceId,
            squadId: result.squadId,
            added: result.added,
            removed: result.removed,
            sentAt: result.sentAt.toISOString(),
          },
        )
        return result
      })
    } catch (error: unknown) {
      // A first send that raced past the row lock (another session's write of the same squad): the same 409.
      if (error instanceof UniqueConstraintViolationException && seen.occurrence) {
        return throwConflict(ctx, seen.occurrence)
      }
      throw error
    }
  },
  buildLog: async ({ result }) => {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('activities.audit.squad.set', 'Send the squad'),
      resourceKind: SQUAD_RESOURCE_KIND,
      resourceId: result.squadId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      parentResourceKind: 'activities.occurrence',
      parentResourceId: result.occurrenceId,
      context: {
        actingRole: result.actingRole,
        firstSend: result.firstSend,
        members: result.memberCount,
        added: result.added.length,
        removed: result.removed.length,
      },
      replayable: false,
    }
  },
}

registerCommand(setCommand)
