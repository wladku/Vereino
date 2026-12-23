// The coach block's squad read (match call-up spec, `GET /api/activities/occurrences/{id}/squad`; phase 1, #1927): the
// session's sent squad, whether the session takes one and whether it is closed, for the same people as the attendance
// list — the check-off grants (DD-SQ07). Null for an unknown session or one of another club (404); 403 `scope_denied`
// for a coach of another group.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { assertInScope, scopeContract } from '@/modules/foundation'
import { CHECK_OFF_KINDS, checkOffTarget } from '../commands/check-off'
import { Activity, Occurrence } from '../data/entities'
import { isSquadActivityType, squadClosed } from '../lib/squads'
import type { ActivitiesScope } from './directory'
import { sentSquads, squadView, type SquadView } from './squads'

export type SquadRead = { squad: SquadView | null; allowed: boolean; closed: boolean }

export async function readSquad(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  id: string,
  now: Date = new Date(),
): Promise<SquadRead | null> {
  const em = ctx.container.resolve<EntityManager>('em').fork()
  const occurrence = await em.findOne(Occurrence, { id, ...scope, deletedAt: null })
  if (!occurrence) return null
  await assertInScope(await scopeContract.resolve(ctx), CHECK_OFF_KINDS, checkOffTarget(occurrence))
  const activity = await em.findOne(Activity, { ...scope, id: occurrence.activityId }, { fields: ['id', 'type'] })
  const squad = (await sentSquads(em, scope, [occurrence.id])).get(occurrence.id)
  return {
    squad: await squadView(ctx.container, scope, occurrence, squad, em),
    allowed: isSquadActivityType(activity?.type ?? null),
    closed: squadClosed(occurrence, now),
  }
}
