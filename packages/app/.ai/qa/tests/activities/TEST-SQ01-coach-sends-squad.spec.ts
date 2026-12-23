import { expect, test } from '@playwright/test'
import { declare, familyFor, oneOff, startNow } from '../_fixtures/attendance'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { endMembership, roster } from '../_fixtures/groups'
import { getSquad, putSquad } from '../_fixtures/squads'
import { uiText } from '../_fixtures/ui-text'

// Match call-up spec phase 1 (#1927; REQ-SQ01, J-SQ01, AC-SQ01): TEST-SQ01 — the coach of Żaki opens a match on a phone,
// ticks everyone who said yes plus one more and sends the call-up; the squad is stored with its version and sender. A
// stale send and the loser of two racing first sends answer 409 `squad_conflict` with the current squad; a person
// outside the group answers 422 naming them; a training refuses (422 `squad_not_allowed`); a coach of another group is
// refused (403); a called-up player who leaves the group drops out of the squad at read and the coach's next update
// goes through (#1933 QA); after the start the picker is read-only and a send answers 409 `squad_closed`.
test.describe.configure({ timeout: 420_000 })

test('TEST-SQ01 the coach sends a match squad; stale, racing, foreign, training and started sends are refused', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(420_000)
  const club = await createClub(request, 'test-sq01')
  try {
    const family = await familyFor(request, club)
    const admin = club.adminToken
    const younger = family.younger.personId
    const elder = family.elder.personId
    const otherChild = family.other.child.personId
    const match = await oneOff(request, club, admin, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Mecz ligowy SQ01',
      type: 'match',
      weekday: 'SA',
      fromDaysAhead: 2,
      start: '10:00',
      end: '11:30',
    })
    const yes = await declare(request, family.guardian.token, {
      occurrenceId: match.session.id,
      personId: younger,
      declared: 'yes',
    })
    expect(yes.status, JSON.stringify(yes.body)).toBe(201)
    const no = await declare(request, family.other.guardian.token, {
      occurrenceId: match.session.id,
      personId: otherChild,
      declared: 'no',
    })
    expect(no.status, JSON.stringify(no.body)).toBe(201)

    // Nothing sent yet: the read says so; the coach of another group is refused.
    const before = await getSquad(request, admin, match.session.id)
    expect(before.status, JSON.stringify(before.body)).toBe(200)
    expect(before.body).toMatchObject({ squad: null, allowed: true, closed: false })
    expect((await getSquad(request, family.instructor.token, match.session.id)).status).toBe(403)
    expect((await putSquad(request, family.instructor.token, match.session.id, [younger], null)).status).toBe(403)

    // The coach on a phone: the picker lists the three participants with their answers.
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/club/occurrences/${match.session.id}`)
    const squad = page.getByTestId('club-session-squad')
    await expect(squad).toContainText(uiText('activities.club.squad.title'))
    await expect(page.getByTestId('club-session-squad-status')).toHaveAttribute('data-sent', 'false')
    await expect(squad.getByTestId('club-session-squad-player')).toHaveCount(3)
    const row = (personId: string) =>
      squad.locator(`[data-testid="club-session-squad-player"][data-person-id="${personId}"]`)
    await expect(page.getByTestId('club-session-squad-send')).toBeDisabled()

    // "Select all who said yes" ticks the younger; the elder (no answer) is ticked by hand; the counter shows 2.
    await page.getByTestId('club-session-squad-select-yes').click()
    await expect(row(younger)).toHaveAttribute('data-selected', 'true')
    await expect(row(otherChild)).toHaveAttribute('data-selected', 'false')
    await row(elder).getByText(family.elder.firstName).click()
    await expect(row(elder)).toHaveAttribute('data-selected', 'true')
    await expect(page.getByTestId('club-session-squad-count')).toContainText('2')
    await expect(page.getByTestId('club-session-squad-send')).toHaveText(uiText('activities.club.squad.send'))
    await page.getByTestId('club-session-squad-send').click()
    await expect(page.getByTestId('club-session-squad-status')).toHaveAttribute('data-sent', 'true')
    await expect(page.getByTestId('club-session-squad-send')).toHaveText(uiText('activities.club.squad.update'))
    // Unchanged since the send: nothing to update.
    await expect(page.getByTestId('club-session-squad-send')).toBeDisabled()
    await expectNoPageOverflow(page, 375)
    const violations = await scanInColorSchemes(
      page,
      testInfo,
      '/club/occurrences/[id] call-up picker',
      async () => {
        await expect(page.getByTestId('club-session-squad-status')).toHaveAttribute('data-sent', 'true')
      },
      { platformBaseline: true },
    )
    expect(violations).toEqual({})

    // Stored with its version and sender.
    const sent = await getSquad(request, admin, match.session.id)
    expect(sent.status, JSON.stringify(sent.body)).toBe(200)
    expect(sent.body?.squad?.personIds).toEqual([younger, elder].sort())
    expect(sent.body?.squad?.sentBy.name).toBeTruthy()
    const version = String(sent.body?.squad?.updatedAt)

    // A stale send (a first-send version against an existing squad) answers 409 with the current squad.
    const stale = await putSquad(request, admin, match.session.id, [otherChild], null)
    expect(stale.status, JSON.stringify(stale.body)).toBe(409)
    expect(stale.body?.code).toBe('squad_conflict')
    expect(stale.body?.squad?.personIds).toEqual([younger, elder].sort())

    // A person outside the group answers 422 naming them; an empty squad 422 too; nothing changes.
    const outsider = await putSquad(request, admin, match.session.id, [younger, family.guardian.personId], version)
    expect(outsider.status, JSON.stringify(outsider.body)).toBe(422)
    expect(outsider.body).toMatchObject({
      code: 'squad_person_not_candidate',
      field: 'personIds',
      personIds: [family.guardian.personId],
    })
    const emptied = await putSquad(request, admin, match.session.id, [], version)
    expect(emptied.status, JSON.stringify(emptied.body)).toBe(422)
    expect(emptied.body?.code).toBe('squad_empty')

    // An update with the current version replaces the set.
    const updated = await putSquad(request, admin, match.session.id, [younger, otherChild], version)
    expect(updated.status, JSON.stringify(updated.body)).toBe(200)
    expect(updated.body?.squad?.personIds).toEqual([younger, otherChild].sort())

    // A training takes no squad.
    const training = await oneOff(request, club, admin, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening SQ01',
      type: 'training',
      weekday: 'FR',
      fromDaysAhead: 2,
      start: '17:00',
      end: '18:00',
    })
    const refused = await putSquad(request, admin, training.session.id, [younger], null)
    expect(refused.status, JSON.stringify(refused.body)).toBe(422)
    expect(refused.body?.code).toBe('squad_not_allowed')
    expect((await getSquad(request, admin, training.session.id)).body?.allowed).toBe(false)

    // Two first sends at once on another match: one wins, the other answers 409, never a database error.
    const sparring = await oneOff(request, club, admin, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Sparing SQ01',
      type: 'sparring',
      weekday: 'SU',
      fromDaysAhead: 2,
      start: '10:00',
      end: '11:30',
    })
    const racing = await Promise.all([
      putSquad(request, admin, sparring.session.id, [younger], null),
      putSquad(request, family.academyCoordinator.token, sparring.session.id, [elder], null),
    ])
    expect(racing.map((answer) => answer.status).sort(), JSON.stringify(racing.map((a) => a.body))).toEqual([200, 409])
    expect(racing.find((answer) => answer.status === 409)?.body?.code).toBe('squad_conflict')

    // A called-up player who leaves the group before the match day is no longer in the squad at read (#1933 QA): the
    // read and the 409 squad name only the members still on the roster, the counter matches the visible rows, and the
    // coach's next update goes through (the hidden id is not sent back) and drops the former member.
    const withElder = await putSquad(
      request,
      admin,
      match.session.id,
      [younger, otherChild, elder],
      String(updated.body?.squad?.updatedAt),
    )
    expect(withElder.status, JSON.stringify(withElder.body)).toBe(200)
    expect(withElder.body?.squad?.personIds).toEqual([younger, otherChild, elder].sort())
    const zakiRoster = await roster(request, admin, family.zaki)
    const elderMembership = zakiRoster.items.find((item) => item.personId === elder && item.role === 'participant')
    if (!elderMembership) throw new Error(`[test] the elder's membership: ${JSON.stringify(zakiRoster.items)}`)
    const left = await endMembership(request, admin, elderMembership.id, elderMembership.updatedAt, calendarDate())
    expect(left.status, JSON.stringify(left.body)).toBe(200)
    const afterLeave = await getSquad(request, admin, match.session.id)
    expect(afterLeave.body?.squad?.personIds).toEqual([younger, otherChild].sort())
    const staleAfterLeave = await putSquad(request, admin, match.session.id, [younger], null)
    expect(staleAfterLeave.status, JSON.stringify(staleAfterLeave.body)).toBe(409)
    expect(staleAfterLeave.body?.squad?.personIds).toEqual([younger, otherChild].sort())
    await page.reload()
    await expect(squad.getByTestId('club-session-squad-player')).toHaveCount(2)
    await expect(row(younger)).toHaveAttribute('data-selected', 'true')
    await expect(row(otherChild)).toHaveAttribute('data-selected', 'true')
    await expect(page.getByTestId('club-session-squad-count')).toContainText('2')
    await row(otherChild).getByText(family.other.child.firstName).click()
    await expect(row(otherChild)).toHaveAttribute('data-selected', 'false')
    await expect(page.getByTestId('club-session-squad-count')).toContainText('1')
    await page.getByTestId('club-session-squad-send').click()
    await expect(page.getByTestId('club-session-squad-send')).toBeDisabled()
    await expect
      .poll(async () => (await getSquad(request, admin, match.session.id)).body?.squad?.personIds)
      .toEqual([younger])
    await expect(page.getByTestId('club-session-squad-problems')).toHaveCount(0)

    // After the start: read-only, and a send answers 409 `squad_closed`.
    await startNow(request, club, match.session.id)
    const current = await getSquad(request, admin, match.session.id)
    expect(current.body?.closed).toBe(true)
    const late = await putSquad(request, admin, match.session.id, [younger], String(current.body?.squad?.updatedAt))
    expect(late.status, JSON.stringify(late.body)).toBe(409)
    expect(late.body?.code).toBe('squad_closed')
    await page.reload()
    await expect(page.getByTestId('club-session-squad-closed')).toBeVisible()
    await expect(page.getByTestId('club-session-squad-send')).toHaveCount(0)
    await expect(row(younger).getByTestId('club-session-squad-check')).toBeDisabled()
  } finally {
    await club.cleanup()
  }
})
