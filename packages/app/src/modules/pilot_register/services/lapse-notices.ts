// The operator's copy of the lapse notices (pilot register spec *Events, Jobs, Notifications*, REQ-PR12; #1027; club
// access state spec DD-AS10, #1529): enqueued through the foundation dispatch in the club's own scope, inside the
// command's transaction, and published after the commit (`publishReminder`); an e-mail at `VEREINO_OPERATOR_EMAIL`
// (unset → skipped and logged), keyed `pilot-lapse:<club org>:<lapse start>:<step>:operator`, so a retried job sends
// nothing twice. The club administrators' notice is `club_core`'s (`club_core.access_state.set`).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { createLogger } from '@open-mercato/shared/lib/logger'
import type { CalendarDate } from '@vereino/core'
import { OPERATOR_PILOT_LAPSE_TEMPLATE, type OperatorPilotLapseParams } from '../emails/templates'
import { lapseDates, lapseNoticeKey, type LapseNotice } from '../lib/lapse'
import type { ClubIdentity, ClubScope } from './register'
import { operatorDispatch, type ReminderOutcome } from './reminders'

const logger = createLogger('pilot_register').child({ component: 'lapse-notices' })

export type LapseNoticeRequest = {
  pilotId: string
  club: ClubScope
  identity: ClubIdentity
  notice: LapseNotice
  endDate: CalendarDate
  lapseStartedOn: CalendarDate
  operatorEmail: string | null
}

/** Enqueues the operator's copy of one lapse notice with the transaction's `em`. */
export async function enqueueLapseNotice(
  container: AwilixContainer,
  em: EntityManager,
  request: LapseNoticeRequest,
): Promise<ReminderOutcome> {
  const { dispatch, ctx, source, actor } = operatorDispatch(container, em, request.club, request.pilotId)
  if (!request.operatorEmail) {
    logger.warn('Pilot lapse notice: operator copy skipped, VEREINO_OPERATOR_EMAIL is not set', {
      pilotId: request.pilotId,
      notice: request.notice,
    })
    return { dispatchIds: [], operator: 'skipped' }
  }
  const { readOnlyFrom, deletionDate } = lapseDates(request.lapseStartedOn)
  const params: OperatorPilotLapseParams = {
    notice: request.notice,
    clubName: request.identity.name,
    clubSlug: request.identity.slug,
    endDate: request.endDate,
    readOnlyFrom,
    deletionDate,
  }
  const result = await dispatch.enqueue(
    em,
    {
      template: OPERATOR_PILOT_LAPSE_TEMPLATE,
      params,
      addresses: [{ email: request.operatorEmail, locale: request.identity.locale }],
      source,
      idempotencyKey: lapseNoticeKey(request.club.organizationId, request.lapseStartedOn, request.notice, 'operator'),
      actor,
    },
    ctx,
  )
  return { dispatchIds: result.created ? [result.dispatchId] : [], operator: result.created ? 'enqueued' : 'exists' }
}
