// The month of the inspection pack tests (season plan and inspection pack spec TEST-SP01…SP03; #2026): in the TEST-008
// family's club, Żaki train weekly on four sessions of one future month, plus one extra training. The academy coordinator
// attaches a series outline (every session gets its own copy), then:
// - session 1 keeps its copy (covered, own outline);
// - session 2 loses its copy (covered "from the series");
// - session 3 is cancelled (listed apart, counted neither way);
// - session 4 gets its own topic (covered, own outline);
// - the extra training has no outline (missing).
// Expected: 4 sessions, 3 with an outline, 1 without, 1 cancelled.
import { expect, type APIRequestContext } from '@playwright/test'
import { addDays, cancelOccurrence, createActivity, weekdayOf } from './activities'
import { familyFor, sessionsOf, type Family } from './attendance'
import { call, calendarDate, type Club } from './club'

const LOCK = 'x-om-ext-optimistic-lock-expected-updated-at'

export type InspectionMonth = {
  family: Family
  /** The calendar month, `YYYY-MM`, about six weeks ahead. */
  month: string
  seriesOutlineId: string
  seriesTopic: string
  /** The weekly sessions in order, and the extra training's session. */
  sessions: { id: string; occurrenceDate: string }[]
  extra: { id: string; occurrenceDate: string }
  /** The own copies of sessions 1 and 4 (session 4's with its own topic). */
  firstCopyId: string
  lastCopy: { id: string; topic: string }
}

const exercise = (name: string, minutes: number, organisation = '', coachingPoints = '') => ({
  name,
  minutes,
  organisation,
  coachingPoints,
})

export const outlineContent = (topic: string) => ({
  language: 'pl',
  topic,
  goal: 'Utrzymanie piłki pod presją',
  specificGoals: 'Ustawienie ciała przy przyjęciu',
  ageCategory: 'U9',
  durationMinutes: 60,
  playersCount: 12,
  equipment: 'Pachołki, 6 piłek',
  parts: {
    warm_up: [exercise('Berek z piłką', 10, 'Kwadrat 15×15 m', 'Głowa w górze')],
    main: [exercise('Rondo 5×2', 35, 'Koło 10 m', 'Szybkie podania')],
    cool_down: [exercise('Rozciąganie', 5)],
  },
})

type Item = { id: string; topic: string; occurrenceId: string | null; updatedAt: string }

async function copyOf(request: APIRequestContext, token: string, occurrenceId: string): Promise<Item> {
  const listed = await call<{ items?: Item[] }>(
    request,
    'GET',
    `/api/training/outlines?occurrenceId=${occurrenceId}`,
    token,
  )
  expect(listed.status, JSON.stringify(listed.body)).toBe(200)
  const copy = listed.body?.items?.at(0)
  if (!copy) throw new Error(`[test] the session ${occurrenceId} has no copy`)
  return copy
}

export async function seedInspectionMonth(request: APIRequestContext, club: Club): Promise<InspectionMonth> {
  const family = await familyFor(request, club)
  const month = calendarDate(42).slice(0, 7)
  const first = `${month}-02`
  const coordinator = family.academyCoordinator.token
  const activity = await createActivity(request, club.adminToken, {
    groupId: family.zaki,
    name: 'Trening Żaków',
    type: 'training',
    placeId: family.pitch,
    coachPersonId: family.coach.personId,
    recurrenceRule: `FREQ=WEEKLY;BYDAY=${weekdayOf(first)};UNTIL=${addDays(first, 21).replace(/-/g, '')}`,
    startsOn: first,
    startTime: '17:00',
    endTime: '18:00',
  })
  const weekly = await sessionsOf(request, club, activity.id)
  expect(weekly.map((session) => session.occurrenceDate)).toEqual([0, 7, 14, 21].map((days) => addDays(first, days)))
  const extraDay = `${month}-26`
  const extra = await createActivity(request, club.adminToken, {
    groupId: family.zaki,
    name: 'Trening dodatkowy',
    type: 'training',
    placeId: family.pitch,
    coachPersonId: family.coach.personId,
    startsOn: extraDay,
    startTime: '10:00',
    endTime: '11:30',
  })
  const extraSession = (await sessionsOf(request, club, extra.id)).at(0)
  if (!extraSession) throw new Error('[test] the extra training has no session')

  const seriesTopic = 'Rondo – utrzymanie piłki'
  const series = await call<{ id: string; copyIds: string[] }>(request, 'POST', '/api/training/outlines', coordinator, {
    data: { ...outlineContent(seriesTopic), activityId: activity.id },
  })
  expect(series.status, JSON.stringify(series.body)).toBe(201)
  expect(series.body?.copyIds).toHaveLength(4)
  const [s1, s2, s3, s4] = weekly

  // Session 2 loses its copy: the series outline covers it.
  const secondCopy = await copyOf(request, coordinator, s2.id)
  const deleted = await call(request, 'DELETE', `/api/training/outlines?id=${secondCopy.id}`, coordinator, {
    headers: { [LOCK]: secondCopy.updatedAt },
  })
  expect(deleted.status, JSON.stringify(deleted.body)).toBe(200)
  // Session 3 is cancelled.
  const cancelled = await cancelOccurrence(request, club.adminToken, s3.id, 'Boisko zamknięte', s3.updatedAt)
  expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200)
  // Session 4's copy gets its own topic.
  const lastCopy = await copyOf(request, coordinator, s4.id)
  const lastTopic = 'Gra 4×4 – pressing po stracie'
  const edited = await call(request, 'PUT', '/api/training/outlines', coordinator, {
    data: { id: lastCopy.id, topic: lastTopic },
    headers: { [LOCK]: lastCopy.updatedAt },
  })
  expect(edited.status, JSON.stringify(edited.body)).toBe(200)

  return {
    family,
    month,
    seriesOutlineId: String(series.body?.id),
    seriesTopic,
    sessions: weekly.map((session) => ({ id: session.id, occurrenceDate: String(session.occurrenceDate) })),
    extra: { id: extraSession.id, occurrenceDate: String(extraSession.occurrenceDate) },
    firstCopyId: (await copyOf(request, coordinator, s1.id)).id,
    lastCopy: { id: lastCopy.id, topic: lastTopic },
  }
}

export type PackBody = {
  groups: { id: string; name: string }[]
  group: { id: string; name: string } | null
  month: string
  clubName: string | null
  counts: { sessions: number; covered: number; missing: number; cancelled: number }
  rows: { session: { id: string; status: string }; outline: { id: string; topic: string; source: string } | null }[]
  cancelled: { id: string; status: string }[]
  sheets?: Array<Record<string, unknown> & { id: string; topic: string; source: string; session: { id: string } }>
}

export function packUrl(groupId: string | null, month: string | null, sheets = false): string {
  const params = new URLSearchParams()
  if (groupId) params.set('groupId', groupId)
  if (month) params.set('month', month)
  if (sheets) params.set('sheets', '1')
  return `/api/training/inspection?${params.toString()}`
}
