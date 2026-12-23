import { expect, test } from '@playwright/test'
import { addDays, nextWeekday, scheduleFor } from '../_fixtures/activities'
import { calendarDate, createClub } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import {
  commitFixtures,
  fixtureCsv,
  matchesOf,
  polishDate,
  previewFixtures,
  previewOk,
  type FixturePreview,
} from '../_fixtures/fixture-import'
import { addMembership, createGroup, signedInStaff } from '../_fixtures/groups'

// TEST-FI02 (fixture import spec REQ-FI01, DD-FI10; phase 1, #1853): the fixture import is the coordinator's or the
// club administrator's. Another club's team or place answers 404 like an unknown id; the coach of the team gets 403;
// the coordinator of another section gets 403 `scope_denied`; none of them writes anything, on preview or commit.
test.describe.configure({ timeout: 600_000 })

test('TEST-FI02 fixture import: foreign ids answer 404, the coach and another section are refused, nothing written', async ({
  request,
}) => {
  const clubA = await createClub(request, 'test-fi02-a')
  const clubB = await createClub(request, 'test-fi02-b')
  try {
    const admin = clubA.adminToken
    const { academy, pitch, coordinator } = await scheduleFor(request, clubA)
    const seniors = await createGroup(request, admin, { sectionId: academy, name: 'Seniorzy', kind: 'team' })
    const otherSection = await createStructure(request, admin, 'sections', { name: 'Sekcja siatkówki' })
    const otherCoordinator = await signedInStaff(request, clubA, {
      firstName: 'Olga',
      lastName: 'Siatkarska',
      role: 'coordinator',
      sectionId: otherSection,
    })
    const coach = await signedInStaff(request, clubA, { firstName: 'Marek', lastName: 'Trener', role: 'coach' })
    await addMembership(request, admin, {
      groupId: seniors,
      personId: coach.personId,
      role: 'coach',
      validFrom: addDays(calendarDate(), -30),
    })
    const b = await scheduleFor(request, clubB)
    const foreignTeam = await createGroup(request, clubB.adminToken, {
      sectionId: b.academy,
      name: 'Seniorzy B',
      kind: 'team',
    })

    const day = nextWeekday(addDays(calendarDate(), 7), 'SA')
    const file = fixtureCsv([[polishDate(day), '16:00', 'KS Victoria', 'Sparta Lipno', 'Boisko A', '1']])

    // Another club's team or place: 404, like an unknown id.
    const foreignGroup = await previewFixtures(request, coordinator, file, { groupId: foreignTeam })
    expect(foreignGroup.status, JSON.stringify(foreignGroup.body)).toBe(404)
    const foreignPlace = await previewFixtures(request, coordinator, file, { groupId: seniors, homePlaceId: b.pitch })
    expect(foreignPlace.status, JSON.stringify(foreignPlace.body)).toBe(404)

    // The coach of the team and the coordinator of another section are refused.
    const byCoach = await previewFixtures(request, coach.token, file, { groupId: seniors })
    expect(byCoach.status, JSON.stringify(byCoach.body)).toBe(403)
    const byOtherSection = await previewFixtures(request, otherCoordinator.token, file, { groupId: seniors })
    expect(byOtherSection.status, JSON.stringify(byOtherSection.body)).toBe(403)
    expect(byOtherSection.body?.code).toBe('scope_denied')

    // A valid preview of the section's coordinator, then commits by each refused caller and with foreign ids.
    const preview = await previewOk(request, coordinator, file, {
      groupId: seniors,
      homePlaceId: pitch,
      ourTeam: 'KS Victoria',
    })
    expect(preview.counts).toMatchObject({ new: 1 })
    const commitByCoach = await commitFixtures(request, coach.token, seniors, preview)
    expect(commitByCoach.status, JSON.stringify(commitByCoach.body)).toBe(403)
    const commitByOtherSection = await commitFixtures(request, otherCoordinator.token, seniors, preview)
    expect(commitByOtherSection.status, JSON.stringify(commitByOtherSection.body)).toBe(403)
    expect(commitByOtherSection.body?.code).toBe('scope_denied')
    const commitForeignGroup = await commitFixtures(request, coordinator, foreignTeam, preview)
    expect(commitForeignGroup.status, JSON.stringify(commitForeignGroup.body)).toBe(404)
    const withForeignPlace: FixturePreview = { ...preview, homePlaceId: b.pitch }
    const commitForeignPlace = await commitFixtures(request, coordinator, seniors, withForeignPlace)
    expect(commitForeignPlace.status, JSON.stringify(commitForeignPlace.body)).toBe(404)

    // Nothing was written in either club.
    expect(await matchesOf(request, admin, seniors)).toEqual([])
    expect(await matchesOf(request, clubB.adminToken, foreignTeam)).toEqual([])
  } finally {
    await clubB.cleanup()
    await clubA.cleanup()
  }
})
