import { expect, test, type APIRequestContext } from '@playwright/test'
import {
  createActivity,
  createEvent,
  deleteActivity,
  getActivity,
  juneThirtiethNextYear,
  safeDay,
  zoneInstant,
} from '../_fixtures/activities'
import { call, calendarDate, createClub } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { createGroup, createSeason } from '../_fixtures/groups'

// #2096 (gap analysis round 4, P43; club start checklist spec step 4a): the required `schedule` line of
// `GET /api/club_core/start-checklist`, owned by `activities`, sits after `groups` and before `families_invited` and
// links the page where a regular activity is added. It reads open while the club has no active group, while a group
// has only a one-off event, and while any active group has no planned series; it turns done once each active group
// has one, and open again when a series is removed. A second club's series never count. The negative criterion (a
// club without `activities` still gets the other lines) is a unit test of the fold
// (`packages/core/src/__tests__/club-start-steps.test.mjs`): the running app cannot switch a module off.
test.describe.configure({ timeout: 300_000 })

const ROUTE = '/api/club_core/start-checklist'

type Line = {
  key: string
  module: string
  state: 'done' | 'open' | 'unknown'
  required: boolean
  href: string
  extraHrefs: string[]
  labelKey: string
  hintKey: string
}
type Checklist = { items: Line[]; requiredDone: number; requiredTotal: number; complete: boolean }

async function checklist(request: APIRequestContext, token: string): Promise<Checklist> {
  const result = await call<Checklist>(request, 'GET', ROUTE, token)
  expect(result.status, JSON.stringify(result.body)).toBe(200)
  return result.body as Checklist
}

async function scheduleState(request: APIRequestContext, token: string): Promise<string | undefined> {
  return (await checklist(request, token)).items.find((line) => line.key === 'schedule')?.state
}

function weekly(groupId: string, placeId: string, name: string, today: string): Record<string, unknown> {
  return {
    groupId,
    name,
    type: 'training',
    placeId,
    recurrenceRule: `FREQ=WEEKLY;BYDAY=TU;UNTIL=${juneThirtiethNextYear(today).until}`,
    startsOn: today,
    startTime: '17:00',
    endTime: '18:30',
  }
}

test('ISSUE-2096 the schedule step is done once each active group has a planned series', async ({ request }) => {
  const club = await createClub(request, 'cs-schedule')
  const other = await createClub(request, 'cs-schedule-b')
  try {
    const token = club.adminToken
    const today = calendarDate()

    // A fresh club: the line is there, required, open, between groups and families invited, with its pages.
    const fresh = await checklist(request, token)
    const keys = fresh.items.map((line) => line.key)
    expect(keys.indexOf('schedule')).toBe(keys.indexOf('groups') + 1)
    expect(keys.indexOf('schedule')).toBeLessThan(keys.indexOf('families_invited'))
    expect(fresh.items.find((line) => line.key === 'schedule')).toEqual({
      key: 'schedule',
      module: 'activities',
      position: 4.5,
      required: true,
      state: 'open',
      href: '/backend/activities/activities/create',
      extraHrefs: ['/backend/activities/activities'],
      labelKey: 'activities.startChecklist.steps.schedule.title',
      hintKey: 'activities.startChecklist.steps.schedule.hint',
    })
    expect(fresh).toMatchObject({ requiredDone: 0, requiredTotal: 9, complete: false })

    const section = await createStructure(request, token, 'sections', { name: 'Akademia' })
    const pitch = await createStructure(request, token, 'places', { name: 'Orlik', kind: 'pitch' })
    await createSeason(request, token, {
      name: 'Sezon bieżący',
      startsOn: calendarDate(-30),
      endsOn: calendarDate(300),
    })
    const zaki = await createGroup(request, token, { sectionId: section, name: 'Żaki', kind: 'team' })
    expect(await scheduleState(request, token)).toBe('open')

    // A one-off event is no schedule.
    const saturday = safeDay('SA')
    const event = await createEvent(request, token, {
      groupId: zaki,
      type: 'tournament',
      name: 'Turniej',
      placeId: pitch,
      startsAt: zoneInstant(saturday, '09:00'),
      endsAt: zoneInstant(saturday, '12:00'),
    })
    expect(event.status, JSON.stringify(event.body)).toBe(201)
    expect(await scheduleState(request, token)).toBe('open')

    // A series of the second club's own group does not count for the first.
    const otherSection = await createStructure(request, other.adminToken, 'sections', { name: 'Akademia B' })
    const otherPitch = await createStructure(request, other.adminToken, 'places', { name: 'Orlik B', kind: 'pitch' })
    const otherGroup = await createGroup(request, other.adminToken, {
      sectionId: otherSection,
      name: 'Żaki B',
      kind: 'team',
    })
    await createActivity(request, other.adminToken, weekly(otherGroup, otherPitch, 'Trening B', today))
    expect(await scheduleState(request, other.adminToken)).toBe('done')
    expect(await scheduleState(request, token)).toBe('open')

    // A weekly series for the only group: done.
    const zakiSeries = await createActivity(request, token, weekly(zaki, pitch, 'Trening Żaków', today))
    expect(await scheduleState(request, token)).toBe('done')

    // A second active group without a series: open again; its own series: done.
    const orliki = await createGroup(request, token, { sectionId: section, name: 'Orliki', kind: 'team' })
    expect(await scheduleState(request, token)).toBe('open')
    await createActivity(request, token, {
      ...weekly(orliki, pitch, 'Trening Orlików', today),
      startTime: '18:30',
      endTime: '20:00',
    })
    expect(await scheduleState(request, token)).toBe('done')

    // A removed series no longer counts.
    const loaded = await getActivity(request, token, zakiSeries.id)
    const removed = await deleteActivity(request, token, zakiSeries.id, loaded.body?.updatedAt)
    expect(removed.status, JSON.stringify(removed.body)).toBe(200)
    expect(await scheduleState(request, token)).toBe('open')
  } finally {
    await other.cleanup()
    await club.cleanup()
  }
})
