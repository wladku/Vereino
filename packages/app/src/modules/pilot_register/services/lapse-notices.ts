// The lapse notices (pilot register spec *Events, Jobs, Notifications* → `pilot_register.pilot_lapse`, REQ-PR12; #1027):
// enqueued through the foundation dispatch in the club's own scope, inside the command's transaction, and published
// after the commit (`publishReminder`). The club administrators get the in-app notice and the e-mail in the club's
// language; the operator gets an e-mail at `VEREINO_OPERATOR_EMAIL` (unset → skipped and logged). Each dispatch is
// keyed `pilot-lapse:<club org>:<lapse start>:<step>[:operator]`, so a retried job sends nothing twice.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { createLogger } from '@open-mercato/shared/lib/logger'
import type { CalendarDate } from '@vereino/core'
import { resolveMembers, type DispatchService } from '@/modules/foundation'
import {
  OPERATOR_PILOT_LAPSE_TEMPLATE,
  PILOT_LAPSE_TEMPLATE,
  type OperatorPilotLapseParams,
  type PilotLapseParams,
} from '../emails/templates'
import { lapseDates, lapseNoticeKey, type LapseNotice } from '../lib/lapse'
import type { ClubIdentity, ClubScope } from './register'
import { clubAdminIds, type ReminderOutcome } from './reminders'

const FOUNDATION_DISPATCH = 'foundationDispatch'
const logger = createLogger('pilot_register').child({ component: 'lapse-notices' })

export type LapseNoticeRequest = {
  pilotId: string
  club: ClubScope
  identity: ClubIdentity
  today: CalendarDate
  notice: LapseNotice
  endDate: CalendarDate
  lapseStartedOn: CalendarDate
  contactEmail: string | null
  operatorEmail: string | null
}

/** Enqueues one lapse notice (the administrators' and the operator's dispatch) with the transaction's `em`. */
export async function enqueueLapseNotice(
  container: AwilixContainer,
  em: EntityManager,
  request: LapseNoticeRequest,
): Promise<ReminderOutcome> {
  if (!container.hasRegistration(FOUNDATION_DISPATCH)) {
    throw new Error('[internal] pilot_register lapse notices need the foundation dispatch')
  }
  const dispatch = container.resolve<DispatchService>(FOUNDATION_DISPATCH)
  const ctx = { ...request.club, scope: [{ kind: 'system_job' as const }], em }
  const source = { module: 'pilot_register', type: 'pilot_register:pilot', id: request.pilotId }
  const actor = { userId: null, actingRole: 'system' as const }
  const { readOnlyFrom, deletionDate } = lapseDates(request.lapseStartedOn)
  const dispatchIds: string[] = []

  const admins = [...new Set(await clubAdminIds(container, request.club, request.today, em))]
  const audience = admins.length
    ? await resolveMembers(
        admins.map((personId) => ({ personId, reason: 'direct' as const })),
        { container, ...ctx },
      )
    : { recipients: [] }
  const recipients = audience.recipients
    .filter((recipient) => recipient.channels.length > 0)
    .map((recipient) => ({ ...recipient, locale: request.identity.locale }))
  if (recipients.length > 0) {
    const params: PilotLapseParams = {
      notice: request.notice,
      endDate: request.endDate,
      readOnlyFrom,
      deletionDate,
      contactEmail: request.contactEmail,
    }
    const result = await dispatch.enqueue(
      em,
      {
        template: PILOT_LAPSE_TEMPLATE,
        params,
        recipients,
        source,
        idempotencyKey: lapseNoticeKey(request.club.organizationId, request.lapseStartedOn, request.notice, 'club'),
        actor,
      },
      ctx,
    )
    if (result.created) dispatchIds.push(result.dispatchId)
  } else {
    logger.warn('Pilot lapse notice has no club administrator to reach', {
      pilotId: request.pilotId,
      notice: request.notice,
    })
  }

  let operator: ReminderOutcome['operator'] = 'skipped'
  if (request.operatorEmail) {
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
    operator = result.created ? 'enqueued' : 'exists'
    if (result.created) dispatchIds.push(result.dispatchId)
  } else {
    logger.warn('Pilot lapse notice: operator copy skipped, VEREINO_OPERATOR_EMAIL is not set', {
      pilotId: request.pilotId,
      notice: request.notice,
    })
  }
  return { dispatchIds, recipients: recipients.length, operator }
}
