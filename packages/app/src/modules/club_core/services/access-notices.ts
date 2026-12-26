// The club notices of the access state (club access state spec REQ-AS03, DD-AS04; #1529): enqueued through the
// foundation dispatch in the club's own scope, inside `club_core.access_state.set`'s transaction, and published after
// the commit. The club administrators (the people directory's `club_admin` holders on the club's "today"; none
// without `people`) get the in-app notice and the e-mail in the club's language. The dispatch keys are the pilot
// register's (`lib/access-notices.ts`), so a retried day or a notice enqueued before the switch-over sends nothing
// twice. The writer's own copies (the operator's e-mail) are the writer's business.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { createLogger } from '@open-mercato/shared/lib/logger'
import type { CalendarDate } from '@vereino/core'
import { messageVocabulary, resolveMembers, type DispatchService } from '@/modules/foundation'
import type { PersonDirectory } from '../../people/services/person-directory'
import {
  ACCESS_ENDING_TEMPLATE,
  ACCESS_PAYMENT_OVERDUE_TEMPLATE,
  ACCESS_RESTRICTED_TEMPLATE,
  type AccessEndingParams,
  type AccessRestrictedParams,
} from '../emails/templates'
import {
  endingDays,
  endingNoticeKey,
  isEndingNotice,
  restrictionNoticeKey,
  type AccessNoticeKind,
} from '../lib/access-notices'
import { restrictionCauseOf, type StoredAccessState } from '../lib/access-state'

const FOUNDATION_DISPATCH = 'foundationDispatch'
const PEOPLE_PERSON_DIRECTORY = 'people.personDirectory'
const logger = createLogger('club_core').child({ component: 'access-notices' })

export type ClubScope = { tenantId: string; organizationId: string }

export type AccessNoticeRequest = {
  stateId: string
  club: ClubScope
  locale: string
  today: CalendarDate
  kind: AccessNoticeKind
  state: StoredAccessState
}

export type AccessNoticeOutcome = { kind: AccessNoticeKind; recipients: number; dispatchIds: string[] }

async function clubAdminIds(
  container: AwilixContainer,
  club: ClubScope,
  today: CalendarDate,
  em: EntityManager,
): Promise<string[]> {
  if (!container.hasRegistration(PEOPLE_PERSON_DIRECTORY)) return []
  return container.resolve<PersonDirectory>(PEOPLE_PERSON_DIRECTORY).roleHolderIdsOn(club, 'club_admin', today, em)
}

function templateOf(request: AccessNoticeRequest): {
  template: string
  params: AccessEndingParams | AccessRestrictedParams
  key: string
} {
  const { state, kind, club } = request
  if (isEndingNotice(kind)) {
    // `dueAccessNotices` returns an end reminder only with a term end.
    const endDate = state.termEndsOn as CalendarDate
    return {
      template: ACCESS_ENDING_TEMPLATE,
      params: {
        endDate,
        days: endingDays(kind),
        firstPaidMonth: state.firstPaidMonth,
        contactEmail: state.contactEmail,
      },
      key: endingNoticeKey(club.organizationId, endDate, kind),
    }
  }
  // A restriction notice comes only with a restriction (and, for a pilot that ended, a term end).
  const restriction = state.restriction as NonNullable<StoredAccessState['restriction']>
  const cause = restrictionCauseOf(restriction)
  return {
    template: cause === 'payment_overdue' ? ACCESS_PAYMENT_OVERDUE_TEMPLATE : ACCESS_RESTRICTED_TEMPLATE,
    params: {
      notice: kind,
      endDate: cause === 'payment_overdue' ? null : state.termEndsOn,
      readOnlyFrom: restriction.readOnlyFrom,
      deletionDate: restriction.deletionDate,
      contactEmail: state.contactEmail,
    },
    key: restrictionNoticeKey(club.organizationId, restriction.startedOn, kind, cause),
  }
}

/** Enqueues one club notice with the transaction's `em`; no administrator to reach is logged, not an error. */
export async function enqueueAccessNotice(
  container: AwilixContainer,
  em: EntityManager,
  request: AccessNoticeRequest,
): Promise<AccessNoticeOutcome> {
  if (!container.hasRegistration(FOUNDATION_DISPATCH)) {
    throw new Error('[internal] club_core access notices need the foundation dispatch')
  }
  const dispatch = container.resolve<DispatchService>(FOUNDATION_DISPATCH)
  const ctx = { ...request.club, scope: [{ kind: 'system_job' as const }], em }
  const admins = [...new Set(await clubAdminIds(container, request.club, request.today, em))]
  const audience = admins.length
    ? await resolveMembers(
        admins.map((personId) => ({ personId, reason: 'direct' as const })),
        { container, ...ctx },
      )
    : { recipients: [] }
  // In the club's language, whatever each administrator's own preference.
  const recipients = audience.recipients
    .filter((recipient) => recipient.channels.length > 0)
    .map((recipient) => ({ ...recipient, locale: request.locale }))
  if (recipients.length === 0) {
    logger.warn('Club access notice has no club administrator to reach', { kind: request.kind })
    return { kind: request.kind, recipients: 0, dispatchIds: [] }
  }
  const { template, params, key } = templateOf(request)
  // A club-wide notice speaks the club's words (section vocabulary spec REQ-SV03, REQ-SV08, #1683).
  const vocabulary = await messageVocabulary(container, request.club, { club: true })
  const result = await dispatch.enqueue(
    em,
    {
      template,
      params,
      recipients,
      source: { module: 'club_core', type: 'club_core:access_state', id: request.stateId },
      idempotencyKey: key,
      actor: { userId: null, actingRole: 'system' as const },
      vocabulary,
    },
    ctx,
  )
  return { kind: request.kind, recipients: recipients.length, dispatchIds: result.created ? [result.dispatchId] : [] }
}

/** After the commit: publishes the enqueued dispatches; a failure is logged (the dispatch sweeper republishes). */
export async function publishAccessNotices(
  container: AwilixContainer,
  club: ClubScope,
  ids: readonly string[],
): Promise<void> {
  if (ids.length === 0) return
  const dispatch = container.resolve<DispatchService>(FOUNDATION_DISPATCH)
  for (const id of ids) {
    try {
      await dispatch.publish(id, club)
    } catch (error: unknown) {
      logger.warn('Club access notice publish failed; the sweeper republishes it', {
        dispatchId: id,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
}
