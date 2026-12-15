// The operator's copy of a pilot's end reminders (pilot register spec *Events, Jobs, Notifications*, REQ-PR08, DD-PR07;
// #995; club access state spec DD-AS10, #1529): enqueued through the foundation dispatch in the club's own scope,
// inside the command's transaction, and published after the commit; an e-mail at `VEREINO_OPERATOR_EMAIL` (a bare
// address; unset → skipped and logged), keyed `pilot:<club org>:<end>:<days>:operator`, so a retried job sends nothing
// twice. The club administrators' reminder is `club_core`'s (`club_core.access_state.set`, from the synced state).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { createLogger } from '@open-mercato/shared/lib/logger'
import type { CalendarDate } from '@vereino/core'
import type { DispatchService } from '@/modules/foundation'
import { OPERATOR_PILOT_ENDING_TEMPLATE, type OperatorPilotEndingParams } from '../emails/templates'
import { reminderKey, type ReminderDays } from '../lib/reminders'
import type { ClubIdentity, ClubScope } from './register'

const FOUNDATION_DISPATCH = 'foundationDispatch'
const logger = createLogger('pilot_register').child({ component: 'reminders' })

export type ReminderRequest = {
  pilotId: string
  club: ClubScope
  identity: ClubIdentity
  days: ReminderDays
  endDate: CalendarDate
  operatorEmail: string | null
  latestCount: number | null
  latestTier: string | null
}

export type ReminderOutcome = {
  dispatchIds: string[]
  /** The operator's copy: enqueued, or skipped because `VEREINO_OPERATOR_EMAIL` is unset. */
  operator: 'enqueued' | 'skipped' | 'exists'
}

/** The dispatch, the job context and the source of an operator copy in the club's scope. */
export function operatorDispatch(container: AwilixContainer, em: EntityManager, club: ClubScope, pilotId: string) {
  if (!container.hasRegistration(FOUNDATION_DISPATCH)) {
    throw new Error('[internal] pilot_register operator copies need the foundation dispatch')
  }
  return {
    dispatch: container.resolve<DispatchService>(FOUNDATION_DISPATCH),
    ctx: { ...club, scope: [{ kind: 'system_job' as const }], em },
    source: { module: 'pilot_register', type: 'pilot_register:pilot', id: pilotId },
    actor: { userId: null, actingRole: 'system' as const },
  }
}

/** Enqueues the operator's copy of one reminder with the transaction's `em`. */
export async function enqueueReminder(
  container: AwilixContainer,
  em: EntityManager,
  request: ReminderRequest,
): Promise<ReminderOutcome> {
  const { dispatch, ctx, source, actor } = operatorDispatch(container, em, request.club, request.pilotId)
  if (!request.operatorEmail) {
    logger.warn('Pilot reminder: operator copy skipped, VEREINO_OPERATOR_EMAIL is not set', {
      pilotId: request.pilotId,
      days: request.days,
    })
    return { dispatchIds: [], operator: 'skipped' }
  }
  const params: OperatorPilotEndingParams = {
    clubName: request.identity.name,
    clubSlug: request.identity.slug,
    endDate: request.endDate,
    days: request.days,
    latestCount: request.latestCount,
    latestTier: request.latestTier,
  }
  const result = await dispatch.enqueue(
    em,
    {
      template: OPERATOR_PILOT_ENDING_TEMPLATE,
      params,
      addresses: [{ email: request.operatorEmail, locale: request.identity.locale }],
      source,
      idempotencyKey: reminderKey(request.club.organizationId, request.endDate, request.days, 'operator'),
      actor,
    },
    ctx,
  )
  return { dispatchIds: result.created ? [result.dispatchId] : [], operator: result.created ? 'enqueued' : 'exists' }
}

/** After the commit: publishes the enqueued dispatches; a failure is logged (the dispatch sweeper republishes). */
export async function publishReminder(
  container: AwilixContainer,
  club: ClubScope,
  ids: readonly string[],
): Promise<void> {
  if (ids.length === 0 || !container.hasRegistration(FOUNDATION_DISPATCH)) return
  const dispatch = container.resolve<DispatchService>(FOUNDATION_DISPATCH)
  for (const id of ids) {
    try {
      await dispatch.publish(id, club)
    } catch (error: unknown) {
      logger.warn('Pilot reminder publish failed; the sweeper republishes it', {
        dispatchId: id,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
}
