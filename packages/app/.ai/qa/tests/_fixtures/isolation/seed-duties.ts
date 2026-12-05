// duties records of the cross-club isolation guard (#628; volunteer duty spec REQ-VD08, #1126): the club switches duties
// on, the coach of Żaki puts a duty slot on a session of Żaki's own and the guardian of Kuba (a child of Żaki) signs up;
// the administrator prepares a duty template of the section (phase 2, #1127); phase 5 (REQ-VD16, #1130): a club event
// with a part for Żaki and a duty slot on the event as a whole.
import { addDays, safeDay, weekdayOf, zoneInstant } from '../activities'
import type { ModuleSeed } from './seed'

type Created = { id?: string; updatedAt?: string }

export const seedDuties: ModuleSeed = async ({ seeded, api }) => {
  const { refs, tokens } = seeded
  await api('PUT', '/api/duties/settings', { data: { enabled: true, withdrawCutoffHours: 24 } })
  const day = safeDay(undefined, 6)
  const series = await api<Created>('POST', '/api/activities/activities', {
    data: {
      groupId: refs.group,
      name: 'Mecz z dyżurami',
      type: 'match',
      placeId: refs.place,
      coachPersonId: refs.coachPerson,
      recurrenceRule: `FREQ=WEEKLY;BYDAY=${weekdayOf(day)};UNTIL=${addDays(day, 1).replace(/-/g, '')}`,
      startsOn: day,
      startTime: '10:00',
      endTime: '12:00',
    },
    status: 201,
  })
  const sessions = await api<{ items?: { id: string }[] }>(
    'GET',
    `/api/activities/occurrences?pageSize=5&sortField=occurrenceDate&sortDir=asc&activityId=${String(series.body?.id)}`,
  )
  refs.dutyOccurrence = String(sessions.body?.items?.[0]?.id)
  const slot = await api<Created>('POST', '/api/duties/slots', {
    token: tokens.coach,
    data: { occurrenceId: refs.dutyOccurrence, name: 'Bufet', capacity: 2, audience: 'group' },
    status: 201,
  })
  refs.dutySlot = String(slot.body?.id)
  refs.dutySlotUpdatedAt = String(slot.body?.updatedAt)
  const signup = await api<Created>('POST', `/api/duties/slots/${refs.dutySlot}/sign-up`, {
    token: tokens.guardian,
    data: {},
    status: 201,
  })
  refs.dutySignup = String(signup.body?.id)
  refs.dutySignupUpdatedAt = String(signup.body?.updatedAt)
  const template = await api<Created>('POST', '/api/duties/templates', {
    data: {
      sectionId: refs.section,
      name: 'Mecz domowy',
      items: [{ name: 'Bufet', capacity: 2, startOffsetMinutes: -60, durationMinutes: 240, audience: 'group' }],
    },
    status: 201,
  })
  refs.dutyTemplate = String(template.body?.id)
  refs.dutyTemplateUpdatedAt = String(template.body?.updatedAt)
  const event = await api<Created>('POST', '/api/activities/club-events', {
    data: { name: 'Turniej z dyżurami', sectionId: refs.section, placeId: refs.place },
    status: 201,
  })
  refs.dutyClubEvent = String(event.body?.id)
  const partDay = addDays(day, 1)
  await api('POST', `/api/activities/club-events/${refs.dutyClubEvent}/parts`, {
    data: {
      title: 'Turniej Żaków',
      groupId: refs.group,
      startsAt: zoneInstant(partDay, '10:00'),
      endsAt: zoneInstant(partDay, '12:00'),
    },
    status: 201,
  })
  await api('POST', '/api/duties/slots', {
    data: { clubEventId: refs.dutyClubEvent, name: 'Kiosk', capacity: 2, audience: 'event' },
    status: 201,
  })
}
