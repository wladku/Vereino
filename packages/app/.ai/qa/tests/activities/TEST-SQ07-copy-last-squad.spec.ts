import { expect, test } from '@playwright/test'
import { familyFor, oneOff } from '../_fixtures/attendance'
import { expectNoPageOverflow } from '../_fixtures/axe'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { endMembership, roster } from '../_fixtures/groups'
import { getSquad, putSquad } from '../_fixtures/squads'

// Match call-up spec phase 3a (#2057; REQ-SQ07, J-SQ05, AC-SQ07): TEST-SQ07 — the squad read of a match names the
// group's last sent squad before it (not a later one, not its own); a player of that squad who left the group is left
// out and counted. On a phone the coach taps "Copy the last call-up": the ticks become the copied players, the block
// says how many were left out, and nothing is sent until the coach sends. The first match of the group has nothing to
// copy, a training takes no squad, and a started match offers no copy.
test.describe.configure({ timeout: 420_000 })

test('TEST-SQ07 the coach copies the last squad of the group; players who left are left out and counted; nothing is sent until the coach sends', async ({
  page,
  request,
}) => {
  test.setTimeout(420_000)
  const club = await createClub(request, 'test-sq07')
  try {
    const family = await familyFor(request, club)
    const admin = club.adminToken
    const younger = family.younger.personId
    const elder = family.elder.personId
    const otherChild = family.other.child.personId
    const match = (name: string, fromDaysAhead: number) =>
      oneOff(request, club, admin, {
        groupId: family.zaki,
        placeId: family.pitch,
        name,
        type: 'match',
        weekday: 'SA',
        fromDaysAhead,
        start: '10:00',
        end: '11:30',
      })
    // Four Saturdays in a row: the first two and the last have a squad; the third is the one the coach prepares.
    const first = await match('Mecz SQ07 1', 2)
    const second = await match('Mecz SQ07 2', 9)
    const third = await match('Mecz SQ07 3', 16)
    const fourth = await match('Mecz SQ07 4', 23)
    for (const [session, ids] of [
      [first, [otherChild]],
      [second, [younger, elder]],
      [fourth, [otherChild]],
    ] as const) {
      const sent = await putSquad(request, admin, session.session.id, [...ids], null)
      expect(sent.status, JSON.stringify(sent.body)).toBe(200)
    }

    // The group's first match has nothing earlier to copy; the third names the second's squad, not the later fourth's.
    expect((await getSquad(request, admin, first.session.id)).body?.lastSquad).toBeNull()
    const offered = await getSquad(request, admin, third.session.id)
    expect(offered.status, JSON.stringify(offered.body)).toBe(200)
    expect(offered.body?.squad).toBeNull()
    expect(offered.body?.lastSquad).toMatchObject({
      occurrenceId: second.session.id,
      personIds: [younger, elder].sort(),
      leftOut: 0,
    })

    // The elder leaves the group: the copy leaves him out and counts him.
    const zakiRoster = await roster(request, admin, family.zaki)
    const elderMembership = zakiRoster.items.find((item) => item.personId === elder && item.role === 'participant')
    if (!elderMembership) throw new Error(`[test] the elder's membership: ${JSON.stringify(zakiRoster.items)}`)
    const left = await endMembership(request, admin, elderMembership.id, elderMembership.updatedAt, calendarDate())
    expect(left.status, JSON.stringify(left.body)).toBe(200)
    const afterLeave = await getSquad(request, admin, third.session.id)
    expect(afterLeave.body?.lastSquad).toMatchObject({
      occurrenceId: second.session.id,
      personIds: [younger],
      leftOut: 1,
    })

    // A training takes no squad and offers no copy.
    const training = await oneOff(request, club, admin, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening SQ07',
      type: 'training',
      weekday: 'TU',
      fromDaysAhead: 16,
      start: '17:00',
      end: '18:00',
    })
    expect((await getSquad(request, admin, training.session.id)).body).toMatchObject({
      allowed: false,
      lastSquad: null,
    })

    // The coach on a phone: the copy ticks the younger only, says one was left out, and sends nothing.
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/club/occurrences/${third.session.id}`)
    const squad = page.getByTestId('club-session-squad')
    await expect(squad.getByTestId('club-session-squad-player')).toHaveCount(2)
    const row = (personId: string) =>
      squad.locator(`[data-testid="club-session-squad-player"][data-person-id="${personId}"]`)
    await row(otherChild).getByText(family.other.child.firstName).click()
    await expect(row(otherChild)).toHaveAttribute('data-selected', 'true')
    await page.getByTestId('club-session-squad-copy-last').click()
    await expect(row(younger)).toHaveAttribute('data-selected', 'true')
    await expect(row(otherChild)).toHaveAttribute('data-selected', 'false')
    const copied = page.getByTestId('club-session-squad-copied')
    await expect(copied).toHaveAttribute('data-count', '1')
    await expect(copied).toHaveAttribute('data-left-out', '1')
    await expect(page.getByTestId('club-session-squad-copied-left-out')).toBeVisible()
    await expect(page.getByTestId('club-session-squad-count')).toContainText('1')
    await expectNoPageOverflow(page, 375)
    expect((await getSquad(request, admin, third.session.id)).body?.squad).toBeNull()
    await expect(page.getByTestId('club-session-squad-status')).toHaveAttribute('data-sent', 'false')

    // The coach sends: the squad is the copied one, and the copy note goes away.
    await page.getByTestId('club-session-squad-send').click()
    await expect(page.getByTestId('club-session-squad-status')).toHaveAttribute('data-sent', 'true')
    await expect(copied).toHaveCount(0)
    await expect
      .poll(async () => (await getSquad(request, admin, third.session.id)).body?.squad?.personIds)
      .toEqual([younger])
  } finally {
    await club.cleanup()
  }
})
