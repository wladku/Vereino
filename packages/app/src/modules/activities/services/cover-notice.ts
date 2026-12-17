// The notices of coach-to-coach cover requests (coach substitutions spec *Events, Jobs, Notifications*, REQ-CS09,
// J-CS01, J-CS02; #1581), sent after commit by the `activities.cover_request.*` subscribers and by the deadline job:
// - `activities.cover_offered` — the free coach candidates of an opened request (push, `session_changes`);
// - `activities.cover_accepted` — under `coordinator`, the section's coordinators (the administrators when it has none)
//   to confirm, and the requester (push);
// - `activities.cover_confirmed` — the requester: a colleague covers the session (push);
// - `activities.cover_declined` — the requester and the acceptor;
// - `activities.cover_withdrawn` — the acceptor of a request the requester withdrew (push; #1605);
// - `activities.cover_still_open` — the coordinators, once, 24 hours before a session whose request is still open.
// Never the user who acted; nothing when the request moved on meanwhile. Grouped by request and type, so a retried
// delivery refreshes the same notice. The note is never put in a notice (it is read on the request's page).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { buildBatchNotificationFromType } from '@open-mercato/core/modules/notifications/lib/notificationBuilder'
import { createClubNotificationBatch, messageVocabulary } from '@/modules/foundation'
import { Activity, CoverRequest, Occurrence } from '../data/entities'
import { wallTimeInZone } from '../lib/activities-rules'
import type { CoverRequestStatus } from '../lib/cover-requests'
import notificationTypes from '../notifications'
import { coverConfirmationOf, freeCandidatesOf } from './cover-requests'
import { clubClock, coachNeededHandlerIds, findPersons, findUserIds, type ActivitiesScope } from './directory'

export const COVER_NOTICE_TYPES = {
  offered: 'activities.cover_offered',
  accepted: 'activities.cover_accepted',
  confirmed: 'activities.cover_confirmed',
  declined: 'activities.cover_declined',
  withdrawn: 'activities.cover_withdrawn',
  stillOpen: 'activities.cover_still_open',
} as const

/** The page of one request (offer, confirmation), where every reader acts on it. */
export function coverRequestHref(id: string): string {
  return `/club/cover-requests/${id}`
}

type Loaded = { request: CoverRequest; occurrence: Occurrence; em: EntityManager }

async function load(
  container: AwilixContainer,
  scope: ActivitiesScope,
  requestId: string,
  statuses: readonly CoverRequestStatus[],
): Promise<Loaded | null> {
  const em = container.resolve<EntityManager>('em').fork()
  const request = await em.findOne(CoverRequest, { ...scope, id: requestId, deletedAt: null })
  if (!request || !statuses.includes(request.status)) return null
  const occurrence = await em.findOne(Occurrence, { ...scope, id: request.occurrenceId, deletedAt: null })
  if (!occurrence || occurrence.status !== 'planned') return null
  return { request, occurrence, em }
}

async function send(
  container: AwilixContainer,
  scope: ActivitiesScope,
  loaded: Loaded,
  notice: { type: string; personIds: readonly string[]; actorUserId: string | null; linkHref?: string },
): Promise<string[]> {
  const type = notificationTypes.find((entry) => entry.type === notice.type)
  if (!type) throw new Error('[internal] the notification type is not declared: ' + notice.type)
  const userIds = await findUserIds(container, scope, [...new Set(notice.personIds)])
  const recipientUserIds = [...new Set(userIds.values())].filter((userId) => userId !== notice.actorUserId).sort()
  if (recipientUserIds.length === 0) return []
  const { request, occurrence, em } = loaded
  const activity = await em.findOne(Activity, { id: occurrence.activityId, ...scope }, { fields: ['id', 'name'] })
  const { timeZone } = await clubClock(container, scope)
  const named = [request.requestedByPersonId, request.acceptedByPersonId].filter(
    (id): id is string => typeof id === 'string',
  )
  const persons = await findPersons(container, scope, named)
  const fullName = (id: string | null | undefined): string => {
    const person = id ? persons.get(id) : undefined
    return person ? `${person.firstName} ${person.lastName}` : ''
  }
  const variables = {
    activity: activity?.name ?? '',
    date: occurrence.occurrenceDate,
    time: wallTimeInZone(occurrence.startAt, timeZone).slice(0, 5),
    coach: fullName(request.requestedByPersonId),
    substitute: fullName(request.acceptedByPersonId),
  }
  await createClubNotificationBatch(
    container,
    buildBatchNotificationFromType(type, {
      recipientUserIds,
      sourceEntityType: 'activities:occurrence',
      sourceEntityId: occurrence.id,
      linkHref: notice.linkHref ?? coverRequestHref(request.id),
      groupKey: `${type.type}:${request.id}`,
      titleVariables: variables,
      bodyVariables: variables,
    }),
    scope,
    undefined,
    await messageVocabulary(container, scope, { sectionId: occurrence.sectionId ?? null }),
  )
  return recipientUserIds
}

/** The coordinators who confirm a request of this session (or the administrators when its section has none). */
async function confirmerIds(container: AwilixContainer, scope: ActivitiesScope, occurrence: Occurrence) {
  const { today } = await clubClock(container, scope)
  return coachNeededHandlerIds(container, scope, occurrence.sectionId, today)
}

/** Offers an opened request to the free candidates (REQ-CS01); returns the notified users. */
export async function notifyCoverOffered(
  container: AwilixContainer,
  scope: ActivitiesScope,
  requestId: string,
  actorUserId: string | null,
): Promise<string[]> {
  const loaded = await load(container, scope, requestId, ['open'])
  if (!loaded) return []
  const candidates = await freeCandidatesOf(
    { container },
    loaded.em,
    scope,
    loaded.occurrence,
    loaded.request.requestedByPersonId,
    loaded.request.id,
  )
  return send(container, scope, loaded, { type: COVER_NOTICE_TYPES.offered, personIds: candidates, actorUserId })
}

/**
 * After an acceptance under `coordinator`, the confirmers are asked and the requester told (J-CS01 step 4); under
 * `automatic` the request is already confirmed and the confirmation notice tells the requester.
 */
export async function notifyCoverAccepted(
  container: AwilixContainer,
  scope: ActivitiesScope,
  requestId: string,
  actorUserId: string | null,
): Promise<string[]> {
  const loaded = await load(container, scope, requestId, ['accepted'])
  if (!loaded || (await coverConfirmationOf({ container }, scope, loaded.em)) !== 'coordinator') return []
  const confirmers = await confirmerIds(container, scope, loaded.occurrence)
  const toConfirmers = await send(container, scope, loaded, {
    type: COVER_NOTICE_TYPES.accepted,
    personIds: confirmers.filter((id) => id !== loaded.request.requestedByPersonId),
    actorUserId,
  })
  const toRequester = confirmers.includes(loaded.request.requestedByPersonId)
    ? []
    : await send(container, scope, loaded, {
        type: COVER_NOTICE_TYPES.accepted,
        personIds: [loaded.request.requestedByPersonId],
        actorUserId,
        linkHref: `/club/occurrences/${loaded.occurrence.id}?as=coach`,
      })
  return [...new Set([...toConfirmers, ...toRequester])].sort()
}

/** Tells the requester that a colleague covers the session (J-CS01 step 5). */
export async function notifyCoverConfirmed(
  container: AwilixContainer,
  scope: ActivitiesScope,
  requestId: string,
  actorUserId: string | null,
): Promise<string[]> {
  const loaded = await load(container, scope, requestId, ['confirmed'])
  if (!loaded) return []
  return send(container, scope, loaded, {
    type: COVER_NOTICE_TYPES.confirmed,
    personIds: [loaded.request.requestedByPersonId],
    actorUserId,
    linkHref: `/club/occurrences/${loaded.occurrence.id}`,
  })
}

/** Tells the requester and the acceptor that a confirmer declined (BR-CS4). */
export async function notifyCoverDeclined(
  container: AwilixContainer,
  scope: ActivitiesScope,
  requestId: string,
  actorUserId: string | null,
): Promise<string[]> {
  const loaded = await load(container, scope, requestId, ['declined'])
  if (!loaded) return []
  const personIds = [loaded.request.requestedByPersonId, loaded.request.acceptedByPersonId].filter(
    (id): id is string => typeof id === 'string',
  )
  return send(container, scope, loaded, { type: COVER_NOTICE_TYPES.declined, personIds, actorUserId })
}

/**
 * Tells the colleague who accepted that the requester withdrew the request (#1605): the cover is no longer needed.
 * Nothing for a request withdrawn while still open (nobody accepted it).
 */
export async function notifyCoverWithdrawn(
  container: AwilixContainer,
  scope: ActivitiesScope,
  requestId: string,
  actorUserId: string | null,
): Promise<string[]> {
  const loaded = await load(container, scope, requestId, ['withdrawn'])
  const acceptor = loaded?.request.acceptedByPersonId
  if (!loaded || !acceptor) return []
  return send(container, scope, loaded, { type: COVER_NOTICE_TYPES.withdrawn, personIds: [acceptor], actorUserId })
}

/** Tells the coordinators about a request still open 24 hours before (BR-CS5; the job marks it once). */
export async function notifyCoverStillOpen(
  container: AwilixContainer,
  scope: ActivitiesScope,
  requestId: string,
): Promise<string[]> {
  const loaded = await load(container, scope, requestId, ['open'])
  if (!loaded) return []
  return send(container, scope, loaded, {
    type: COVER_NOTICE_TYPES.stillOpen,
    personIds: await confirmerIds(container, scope, loaded.occurrence),
    actorUserId: null,
    // J-CS02: the coordinator can assign a coach directly on the panel's session record.
    linkHref: `/backend/activities/occurrences/${loaded.occurrence.id}`,
  })
}
