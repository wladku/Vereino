// The reminders of a pilot's end (pilot register spec *Events, Jobs, Notifications*, REQ-PR08, DD-PR07; #995): enqueued
// through the foundation dispatch in the club's own scope, inside the command's transaction, and published after the
// commit. The club administrators (the people directory's `club_admin` holders on the club's "today") get the in-app
// notice and the e-mail in the club's language (`ClubSettings.default_locale`); the operator gets an e-mail at
// `VEREINO_OPERATOR_EMAIL` (a bare address; unset → skipped and logged). Each dispatch is keyed
// `pilot:<club org>:<end>:<days>[:operator]`, so a retried job sends nothing twice.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { createLogger } from '@open-mercato/shared/lib/logger'
import type { CalendarDate } from '@vereino/core'
import { resolveMembers, type DispatchService } from '@/modules/foundation'
import type { PersonDirectory } from '../../people/services/person-directory'
import {
  OPERATOR_PILOT_ENDING_TEMPLATE,
  PILOT_ENDING_TEMPLATE,
  type OperatorPilotEndingParams,
  type PilotEndingParams,
} from '../emails/templates'
import { reminderKey, type ReminderDays } from '../lib/reminders'
import type { ClubIdentity, ClubScope } from './register'

const FOUNDATION_DISPATCH = 'foundationDispatch'
const PEOPLE_PERSON_DIRECTORY = 'people.personDirectory'
const logger = createLogger('pilot_register').child({ component: 'reminders' })

export type ReminderRequest = {
  pilotId: string
  club: ClubScope
  identity: ClubIdentity
  today: CalendarDate
  days: ReminderDays
  endDate: CalendarDate
  firstPaidMonth: CalendarDate | null
  contactEmail: string | null
  operatorEmail: string | null
  latestCount: number | null
  latestTier: string | null
}

export type ReminderOutcome = {
  dispatchIds: string[]
  /** Club administrators the in-app notice or the e-mail reaches. */
  recipients: number
  /** The operator's copy: enqueued, or skipped because `VEREINO_OPERATOR_EMAIL` is unset. */
  operator: 'enqueued' | 'skipped' | 'exists'
}

/** The person ids of the club's administrators on `today`; none when `people` is absent. */
export async function clubAdminIds(
  container: AwilixContainer,
  club: ClubScope,
  today: CalendarDate,
  em: EntityManager,
): Promise<string[]> {
  if (!container.hasRegistration(PEOPLE_PERSON_DIRECTORY)) return []
  return container.resolve<PersonDirectory>(PEOPLE_PERSON_DIRECTORY).roleHolderIdsOn(club, 'club_admin', today, em)
}

/** Enqueues one reminder (the administrators' and the operator's dispatch) with the transaction's `em`. */
export async function enqueueReminder(
  container: AwilixContainer,
  em: EntityManager,
  request: ReminderRequest,
): Promise<ReminderOutcome> {
  if (!container.hasRegistration(FOUNDATION_DISPATCH)) {
    throw new Error('[internal] pilot_register reminders need the foundation dispatch')
  }
  const dispatch = container.resolve<DispatchService>(FOUNDATION_DISPATCH)
  const ctx = { ...request.club, scope: [{ kind: 'system_job' as const }], em }
  const source = { module: 'pilot_register', type: 'pilot_register:pilot', id: request.pilotId }
  const actor = { userId: null, actingRole: 'system' as const }
  const dispatchIds: string[] = []

  const admins = [...new Set(await clubAdminIds(container, request.club, request.today, em))]
  const audience = admins.length
    ? await resolveMembers(
        admins.map((personId) => ({ personId, reason: 'direct' as const })),
        { container, ...ctx },
      )
    : { recipients: [] }
  // In the club's language, whatever each administrator's own preference (spec *Reminder*).
  const recipients = audience.recipients
    .filter((recipient) => recipient.channels.length > 0)
    .map((recipient) => ({ ...recipient, locale: request.identity.locale }))
  if (recipients.length > 0) {
    const params: PilotEndingParams = {
      endDate: request.endDate,
      days: request.days,
      firstPaidMonth: request.firstPaidMonth,
      contactEmail: request.contactEmail,
    }
    const result = await dispatch.enqueue(
      em,
      {
        template: PILOT_ENDING_TEMPLATE,
        params,
        recipients,
        source,
        idempotencyKey: reminderKey(request.club.organizationId, request.endDate, request.days, 'club'),
        actor,
      },
      ctx,
    )
    if (result.created) dispatchIds.push(result.dispatchId)
  } else {
    logger.warn('Pilot reminder has no club administrator to reach', { pilotId: request.pilotId, days: request.days })
  }

  let operator: ReminderOutcome['operator'] = 'skipped'
  if (request.operatorEmail) {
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
    operator = result.created ? 'enqueued' : 'exists'
    if (result.created) dispatchIds.push(result.dispatchId)
  } else {
    logger.warn('Pilot reminder: operator copy skipped, VEREINO_OPERATOR_EMAIL is not set', {
      pilotId: request.pilotId,
      days: request.days,
    })
  }
  return { dispatchIds, recipients: recipients.length, operator }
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
