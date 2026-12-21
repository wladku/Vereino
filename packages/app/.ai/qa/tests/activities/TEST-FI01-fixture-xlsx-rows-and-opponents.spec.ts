import { expect, test } from '@playwright/test'
import { addDays, getActivity, nextWeekday, scheduleFor } from '../_fixtures/activities'
import { calendarDate, call, createClub } from '../_fixtures/club'
import { ORLIK_HOURS, setOpeningHours } from '../_fixtures/facilities'
import {
  commitFixtures,
  excelSerial,
  fixtureXlsx,
  matchesOf,
  polishDate,
  previewOk,
  rowOf,
} from '../_fixtures/fixture-import'
import { createGroup } from '../_fixtures/groups'

// TEST-FI01 (fixture import spec REQ-FI01, REQ-FI03, REQ-FI04; phase 1, #1853): an XLSX template (serial dates and
// text dates) with an away match whose opponent is written "orzel wolka", a past row, a row without a time, a
// duplicate row, a row at an unknown place and a home row outside the place's opening hours. The preview lists each
// refusal with its row (and column), the closed-hours row is a `conflict`; the commit writes the away match with its
// typed venue against the existing "Orzeł Wólka" and creates the one new opponent once for its two matches.
test.describe.configure({ timeout: 600_000 })

type ExternalTeam = { id: string; name: string }

test('TEST-FI01 XLSX fixtures: away venue, row refusals with columns, closed hours, opponents matched and created once', async ({
  request,
}) => {
  const club = await createClub(request, 'test-fi01')
  try {
    const admin = club.adminToken
    const { academy, pitch, coordinator } = await scheduleFor(request, club)
    await setOpeningHours(request, admin, pitch, ORLIK_HOURS)
    const seniors = await createGroup(request, admin, { sectionId: academy, name: 'Seniorzy', kind: 'team' })
    const existing = await call<{ id?: string }>(request, 'POST', '/api/groups/external-teams', admin, {
      data: { name: 'Orzeł Wólka' },
    })
    expect(existing.status, JSON.stringify(existing.body)).toBe(201)
    const orzelId = String(existing.body?.id)

    const today = calendarDate()
    const first = nextWeekday(addDays(today, 7), 'SA')
    const second = addDays(first, 7)
    const third = addDays(first, 14)
    const fourth = addDays(first, 21)
    const file = await fixtureXlsx([
      /* 2 */ [excelSerial(first), '15:00', 'orzel wolka', 'KS Victoria', 'Stadion Wólka', '1'],
      /* 3 */ [polishDate(addDays(today, -7)), '15:00', 'KS Victoria', 'Sparta Lipno', 'Boisko A', '0'],
      /* 4 */ [excelSerial(second), null, 'KS Victoria', 'Pogoń Dolna', 'Boisko A', '2'],
      /* 5 */ [excelSerial(second), '17:00', 'KS Victoria', 'Wisła Nowa', 'Boisko A', '2'],
      /* 6 */ [excelSerial(second), '17:00', 'KS Victoria', 'Wisła Nowa', 'Boisko A', '2'],
      /* 7 */ [excelSerial(third), '12:00', 'KS Victoria', 'Pogoń Dolna', 'Hala Miejska', '3'],
      /* 8 */ [excelSerial(third), '21:00', 'KS Victoria', 'Start Górka', 'Boisko A', '3'],
      /* 9 */ [polishDate(fourth), '11:00', 'KS Victoria', 'Wisła Nowa', null, '4'],
    ])

    const preview = await previewOk(request, coordinator, file, { groupId: seniors, homePlaceId: pitch })
    expect(preview.ourTeam).toBe('KS Victoria')
    expect(rowOf(preview, 2)).toMatchObject({
      classification: 'new',
      key: `v1|${first}|A|orzel wolka`,
      target: { isAway: true, placeId: null, venueName: 'Stadion Wólka', opponent: 'orzel wolka' },
    })
    expect(rowOf(preview, 3)).toMatchObject({ classification: 'past' })
    expect(rowOf(preview, 4)).toMatchObject({
      classification: 'error',
      error: { code: 'time_missing', column: 'time' },
    })
    expect(rowOf(preview, 5)).toMatchObject({ classification: 'new', target: { placeId: pitch } })
    expect(rowOf(preview, 6)).toMatchObject({
      classification: 'error',
      error: { code: 'duplicate_in_file', column: 'date' },
    })
    expect(rowOf(preview, 7)).toMatchObject({
      classification: 'error',
      error: { code: 'place_unknown', column: 'venue' },
    })
    expect(rowOf(preview, 8)).toMatchObject({
      classification: 'conflict',
      wouldBe: 'new',
      conflict: { kind: 'closed' },
    })
    expect(rowOf(preview, 9)).toMatchObject({ classification: 'new', target: { placeId: pitch } })
    expect(preview.counts).toMatchObject({ new: 3, past: 1, error: 3, conflict: 1 })

    const committed = await commitFixtures(request, coordinator, seniors, preview)
    expect(committed.status, JSON.stringify(committed.body)).toBe(200)
    expect(committed.body).toMatchObject({ created: 3, adopted: 0, updated: 0, moved: 0, opponentsCreated: 1 })
    expect(await matchesOf(request, admin, seniors)).toHaveLength(3)

    const teams = await call<{ items: ExternalTeam[] }>(
      request,
      'GET',
      '/api/groups/external-teams?pageSize=100',
      admin,
    )
    expect(teams.status).toBe(200)
    const names = (teams.body?.items ?? []).map((team) => team.name)
    expect(names.filter((name) => name === 'Orzeł Wólka')).toHaveLength(1)
    expect(names.filter((name) => name === 'Wisła Nowa')).toHaveLength(1)
    expect(names).not.toContain('orzel wolka')
    expect(names).not.toContain('Pogoń Dolna')
    expect(names).not.toContain('Start Górka')
    const wislaId = (teams.body?.items ?? []).find((team) => team.name === 'Wisła Nowa')?.id

    const activities = await Promise.all(
      (committed.body?.activityIds ?? []).map(async (id) => (await getActivity(request, admin, id)).body),
    )
    const away = activities.find((item) => item?.name === 'orzel wolka – KS Victoria') as
      (Record<string, unknown> & { venue?: { name?: string } | null }) | undefined
    expect(away).toMatchObject({ isAway: true, placeId: null, opponentExternalTeamId: orzelId, startsOn: first })
    expect(away?.venue?.name).toBe('Stadion Wólka')
    const home = activities.filter((item) => item?.name === 'KS Victoria – Wisła Nowa') as Record<string, unknown>[]
    expect(home).toHaveLength(2)
    for (const match of home)
      expect(match).toMatchObject({ isAway: false, placeId: pitch, opponentExternalTeamId: wislaId })
    expect(home.map((match) => match.startsOn).sort()).toEqual([second, fourth])
  } finally {
    await club.cleanup()
  }
})
