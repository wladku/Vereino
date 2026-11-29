// lifts records of the cross-club isolation guard (#628; parent lifts spec REQ-LF13, #922): the club switches lifts on,
// the guardian of Kuba (a child of Żaki) joins lifts and acknowledges the notice, the coach of Żaki offers seats on a
// session of Żaki's own and the guardian asks for a seat for Kuba to that offer.
import { addDays, safeDay, weekdayOf } from '../activities'
import { OPTIMISTIC_LOCK_HEADER } from '../club'
import type { ModuleSeed } from './seed'

type Created = { id?: string; updatedAt?: string; ids?: string[] }

export const seedLifts: ModuleSeed = async ({ seeded, api }) => {
  const { refs, tokens } = seeded
  const settings = await api<{ updatedAt?: string | null }>('GET', '/api/club_core/settings')
  await api('PUT', '/api/club_core/settings', {
    data: { liftsEnabled: true },
    headers: settings.body?.updatedAt ? { [OPTIMISTIC_LOCK_HEADER]: settings.body.updatedAt } : {},
  })
  const day = safeDay(undefined, 5)
  const series = await api<Created>('POST', '/api/activities/activities', {
    data: {
      groupId: refs.group,
      name: 'Mecz z przewozami',
      type: 'match',
      placeId: refs.place,
      coachPersonId: refs.coachPerson,
      recurrenceRule: `FREQ=WEEKLY;BYDAY=${weekdayOf(day)};UNTIL=${addDays(day, 1).replace(/-/g, '')}`,
      startsOn: day,
      startTime: '16:00',
      endTime: '17:30',
    },
    status: 201,
  })
  const sessions = await api<{ items?: { id: string }[] }>(
    'GET',
    `/api/activities/occurrences?pageSize=5&sortField=occurrenceDate&sortDir=asc&activityId=${String(series.body?.id)}`,
  )
  refs.liftOccurrence = String(sessions.body?.items?.[0]?.id)
  const me = await api<{ person?: { updatedAt?: string } }>('GET', '/api/people/me', { token: tokens.guardian })
  await api('PUT', '/api/people/me', {
    token: tokens.guardian,
    data: { joinLifts: true },
    headers: { [OPTIMISTIC_LOCK_HEADER]: String(me.body?.person?.updatedAt) },
  })
  const notice = await api<{ version?: string }>('GET', `/api/lifts/occurrences/${refs.liftOccurrence}`, {
    token: tokens.guardian,
  })
  const version = String((notice.body as { noticeVersion?: string } | undefined)?.noticeVersion)
  await api('POST', '/api/lifts/notice', { token: tokens.guardian, data: { version } })
  await api('POST', '/api/lifts/notice', { token: tokens.coach, data: { version } })
  const offer = await api<Created>('POST', '/api/lifts/offers', {
    token: tokens.coach,
    data: {
      occurrenceId: refs.liftOccurrence,
      direction: 'to',
      seats: 3,
      pickupPlace: 'Parking przy szkole',
      pickupTime: '15:30',
    },
    status: 201,
  })
  refs.liftOffer = String(offer.body?.id)
  refs.liftOfferUpdatedAt = String(offer.body?.updatedAt)
  const request = await api<Created>('POST', '/api/lifts/requests', {
    token: tokens.guardian,
    data: {
      occurrenceId: refs.liftOccurrence,
      direction: 'to',
      passengerPersonIds: [refs.childPerson],
      pickupPlace: 'Brama szkoły',
      targetOfferId: refs.liftOffer,
    },
    status: 201,
  })
  refs.liftRequest = String(request.body?.id)
  refs.liftRequestUpdatedAt = String(request.body?.updatedAt)
}
