import { expect, test } from '@playwright/test'
import { addDays, createActivity, createEvent, postActivity, zoneInstant } from '../_fixtures/activities'
import { declare, familyFor, listPolicies, readAttendanceList, readCalendarItem } from '../_fixtures/attendance'
import { calendarDate, call, createClub } from '../_fixtures/club'
import { clubEventId, partIds } from '../_fixtures/club-events'
import { updateSection } from '../_fixtures/disciplines'
import { updateClubSettings } from '../_fixtures/members'

// TEST-AD08 (any-discipline spec REQ-AD07, DD-AD06, DD-AD07, DD-AD11; #1503): the pool section of the Dev Academy
// example becomes swimming, which seeds the `competition` attendance policy row (guardian_confirm) once; the coach's
// event options carry each group's discipline. A series, a one-off event and a club event part of type `competition`
// are created for the pool group; an opponent on a competition is refused with 422 `opponent_not_applicable` (a
// tournament still takes one); the PZPN schedule export of Żaki shows a competition as "Inne". The club settings carry
// a declaration kind for `competition` (default `confirm`; #1637): once the administrator saves `absence_only`, the
// competition's calendar entry and attendance list read it and a guardian's "yes" is refused.
test.describe.configure({ timeout: 300_000 })

test('TEST-AD08 a swimming section takes competitions without an opponent; the policy row is seeded once; PZPN reads Inne', async ({
  request,
}) => {
  const club = await createClub(request, 'test-ad08')
  try {
    const family = await familyFor(request, club)
    const admin = club.adminToken
    const competitionPolicies = async () =>
      (await listPolicies(request, admin)).items.filter((row) => row.activityType === 'competition')

    // A football club has no competition policy row (REQ-AD01).
    expect(await competitionPolicies()).toEqual([])
    const changed = await updateSection(request, admin, { id: family.pool, discipline: 'swimming' })
    expect(changed.status, JSON.stringify(changed.body)).toBe(200)
    const seeded = await competitionPolicies()
    expect(seeded).toHaveLength(1)
    expect(seeded[0]).toMatchObject({ scope: 'activity_type', minorDeclarationMode: 'guardian_confirm' })
    // A second swimming section seeds nothing new.
    const second = await call<{ id?: string }>(request, 'POST', '/api/club_core/sections', admin, {
      data: { name: 'Basen 2', discipline: 'swimming' },
    })
    expect(second.status, JSON.stringify(second.body)).toBe(201)
    expect(await competitionPolicies()).toHaveLength(1)

    // The instructor's event options name the pool group's discipline (the form offers its types).
    const options = await call<{ groups?: { id: string; discipline: string | null }[] }>(
      request,
      'GET',
      '/api/activities/events/options',
      family.instructor.token,
    )
    expect(options.status, JSON.stringify(options.body)).toBe(200)
    expect(options.body?.groups?.find((group) => group.id === family.poolGroup)?.discipline).toBe('swimming')
    const coachOptions = await call<{ groups?: { id: string; discipline: string | null }[] }>(
      request,
      'GET',
      '/api/activities/events/options',
      family.coach.token,
    )
    expect(coachOptions.body?.groups?.find((group) => group.id === family.zaki)?.discipline).toBe('football')

    // A series of competitions for the pool group (a class group).
    const nextWeek = addDays(calendarDate(), 7)
    const series = await createActivity(request, family.poolCoordinator.token, {
      groupId: family.poolGroup,
      placeId: family.poolPlace,
      name: 'Zawody pływackie',
      type: 'competition',
      startsOn: nextWeek,
      startTime: '09:00',
      endTime: '12:00',
    })
    expect(series.sessionsCreated).toBe(1)

    // A one-off competition by the instructor; with an opponent it is refused, a tournament still takes one.
    const team = await call<{ id?: string }>(request, 'POST', '/api/groups/external-teams', admin, {
      data: { name: 'UKS Delfin', clubName: 'UKS Delfin' },
    })
    expect(team.status, JSON.stringify(team.body)).toBe(201)
    const day = addDays(calendarDate(), 10)
    const event = {
      groupId: family.poolGroup,
      type: 'competition',
      name: 'Mityng Delfinka',
      placeId: family.poolPlace,
      startsAt: zoneInstant(day, '09:00'),
      endsAt: zoneInstant(day, '12:00'),
    }
    const withOpponent = await createEvent(request, family.instructor.token, {
      ...event,
      opponentExternalTeamId: team.body?.id,
    })
    expect(withOpponent.status, JSON.stringify(withOpponent.body)).toBe(422)
    expect(withOpponent.body?.code).toBe('opponent_not_applicable')
    const created = await createEvent(request, family.instructor.token, event)
    expect(created.status, JSON.stringify(created.body)).toBe(201)

    // The club settings choose the declaration kind of a competition (#1637): `confirm` by default, then `absence_only`.
    type KindsBody = { declarationKinds?: Record<string, string> }
    const readKinds = async () =>
      (await call<KindsBody>(request, 'GET', '/api/club_core/settings', admin)).body?.declarationKinds
    expect((await readKinds())?.competition).toBe('confirm')
    const competitionId = String(created.body?.occurrenceId)
    const before = await readCalendarItem(request, family.guardian.token, competitionId, 'as=guardian')
    expect(before.status, JSON.stringify(before.body)).toBe(200)
    expect(before.body?.declarationKind).toBe('confirm')
    const savedKind = await updateClubSettings(request, admin, { declarationKinds: { competition: 'absence_only' } })
    expect(savedKind.status, JSON.stringify(savedKind.body)).toBe(200)
    expect(await readKinds()).toMatchObject({ competition: 'absence_only', tournament: 'confirm', match: 'confirm' })
    const after = await readCalendarItem(request, family.guardian.token, competitionId, 'as=guardian')
    expect(after.body?.declarationKind).toBe('absence_only')
    const list = await readAttendanceList(request, family.instructor.token, competitionId)
    expect(list.status, JSON.stringify(list.body)).toBe(200)
    expect(list.body?.declarationKind).toBe('absence_only')
    const yes = await declare(request, family.guardian.token, {
      occurrenceId: competitionId,
      personId: family.younger.personId,
      declared: 'yes',
    })
    expect(yes.status, JSON.stringify(yes.body)).toBe(422)
    expect(yes.body?.code).toBe('declaration_kind_absence_only')
    const seriesWithOpponent = await postActivity(request, family.poolCoordinator.token, {
      groupId: family.poolGroup,
      placeId: family.poolPlace,
      name: 'Zawody z rywalem',
      type: 'competition',
      opponentExternalTeamId: team.body?.id,
      startsOn: nextWeek,
      startTime: '13:00',
      endTime: '14:00',
    })
    expect(seriesWithOpponent.status, JSON.stringify(seriesWithOpponent.body)).toBe(422)
    expect(seriesWithOpponent.body?.code).toBe('opponent_not_applicable')
    const tournament = await createEvent(request, family.coach.token, {
      groupId: family.zaki,
      type: 'tournament',
      name: 'Turniej z rywalem',
      placeId: family.pitch,
      opponentExternalTeamId: team.body?.id,
      startsAt: zoneInstant(addDays(day, 1), '09:00'),
      endsAt: zoneInstant(addDays(day, 1), '12:00'),
    })
    expect(tournament.status, JSON.stringify(tournament.body)).toBe(201)

    // A club event part of type competition for the pool group.
    const eventId = await clubEventId(request, family.poolCoordinator.token, {
      name: 'Dzień pływania',
      sectionId: family.pool,
      placeId: family.poolPlace,
    })
    const part = await partIds(request, family.poolCoordinator.token, eventId, {
      title: 'Zawody 25 m',
      type: 'competition',
      groupId: family.poolGroup,
      startsAt: zoneInstant(addDays(day, 2), '10:00'),
      endsAt: zoneInstant(addDays(day, 2), '11:00'),
    })
    expect(part.occurrenceId).toBeTruthy()

    // PZPN's schedule has no competition type: a competition of Żaki reads "Inne".
    const pzpnDay = addDays(calendarDate(), 3)
    await createActivity(request, family.academyCoordinator.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Zawody sprawnościowe',
      type: 'competition',
      startsOn: pzpnDay,
      startTime: '10:00',
      endTime: '11:00',
    })
    const params = new URLSearchParams({ groupId: family.zaki, from: pzpnDay, to: pzpnDay, format: 'csv' })
    const csv = await request.get(`/api/activities/reports/pzpn-schedule?${params.toString()}`, {
      headers: { authorization: `Bearer ${admin}`, cookie: 'locale=pl' },
    })
    expect(csv.status()).toBe(200)
    const line = (await csv.text()).split('\r\n').find((entry) => entry.includes('Zawody sprawnościowe'))
    expect(line).toBeDefined()
    expect(line).toContain('Inne')
  } finally {
    await club.cleanup()
  }
})
