import { expect, test } from '@playwright/test'
import { familyFor, readCalendarItem } from '../_fixtures/attendance'
import { createClub, uniqueSuffix } from '../_fixtures/club'
import { competitionSession, plain, readResults, saveResults, sessionVersion } from '../_fixtures/competitions'
import { publish } from '../_fixtures/publication'

// TEST-AD10 (any-discipline spec REQ-AD09, REQ-AD13, AC-AD06, Q-AD07; #1503): the coach records a result for each of the
// three children of Żaki. The guardian of Hania and Kuba reads their two results only; the other family's guardian reads
// only their child's; Kuba with his own account reads his own; the coach of another group, who is not concerned by the
// session, gets 404, as does the administrator of another club; the public session page carries no result.
test.describe.configure({ timeout: 300_000 })

test('TEST-AD10 each family reads only its own children’s results; others get 404; nothing is public', async ({
  request,
}) => {
  const club = await createClub(request, 'test-ad10')
  const other = await createClub(request, 'test-ad10-b')
  try {
    const family = await familyFor(request, club)
    const competition = await competitionSession(request, club, family)
    const hania = family.younger.personId
    const kuba = family.elder.personId
    const stanislaw = family.other.child.personId
    const saved = await saveResults(
      request,
      family.coach.token,
      competition,
      [
        { personId: hania, place: 1, value: '0:41,27' },
        { personId: kuba, place: 2 },
        { personId: stanislaw, value: '0:52,10' },
      ],
      await sessionVersion(request, family.coach.token, competition),
    )
    expect(saved.status, JSON.stringify(saved.body)).toBe(200)
    expect(saved.body?.items).toHaveLength(3)

    const guardian = await readResults(request, family.guardian.token, competition)
    expect(guardian.status, JSON.stringify(guardian.body)).toBe(200)
    expect(guardian.body?.readAs).toBe('member')
    expect(plain(guardian.body?.items)).toEqual(
      [
        { personId: hania, place: 1, value: '0:41,27' },
        { personId: kuba, place: 2, value: null },
      ].sort((a, b) => a.personId.localeCompare(b.personId)),
    )
    const otherGuardian = await readResults(request, family.other.guardian.token, competition)
    expect(otherGuardian.status, JSON.stringify(otherGuardian.body)).toBe(200)
    expect(plain(otherGuardian.body?.items)).toEqual([{ personId: stanislaw, place: null, value: '0:52,10' }])
    const own = await readResults(request, family.elder.token, competition)
    expect(own.status, JSON.stringify(own.body)).toBe(200)
    expect(plain(own.body?.items)).toEqual([{ personId: kuba, place: 2, value: null }])

    // Staff of the session read every result; a coach the session does not concern, and another club, get 404.
    const coordinator = await readResults(request, family.academyCoordinator.token, competition)
    expect(coordinator.status, JSON.stringify(coordinator.body)).toBe(200)
    expect(coordinator.body?.readAs).toBe('staff')
    expect(coordinator.body?.items).toHaveLength(3)
    const instructor = await readResults(request, family.instructor.token, competition)
    expect(instructor.status, JSON.stringify(instructor.body)).toBe(404)
    const foreignClub = await readResults(request, other.adminToken, competition)
    expect(foreignClub.status, JSON.stringify(foreignClub.body)).toBe(404)

    // The guardian's session read is unchanged; the public session page shows no result.
    const sessionRead = await readCalendarItem(request, family.guardian.token, competition, 'as=guardian')
    expect(sessionRead.status, JSON.stringify(sessionRead.body)).toBe(200)
    const slug = `ad10-${uniqueSuffix()}`
    await publish(request, club.adminToken, slug, [])
    const publicPage = await request.get(`/api/activities/public/${slug}/sessions/${competition}`)
    const text = await publicPage.text()
    expect(text).not.toContain('0:41,27')
    expect(text).not.toContain('0:52,10')
    expect(text).not.toContain('"place"')
  } finally {
    await other.cleanup()
    await club.cleanup()
  }
})
