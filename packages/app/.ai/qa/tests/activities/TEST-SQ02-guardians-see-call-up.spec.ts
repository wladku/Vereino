import { expect, test } from '@playwright/test'
import { calendarItems, entryOf, familyFor, oneOff, readCalendarItem } from '../_fixtures/attendance'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { getMe, putMe, updateClubSettings } from '../_fixtures/members'
import { putSquad } from '../_fixtures/squads'
import { uiText } from '../_fixtures/ui-text'

// Match call-up spec phase 1 (#1927; REQ-SQ02, REQ-SQ03, J-SQ02, AC-SQ02, AC-SQ03): TEST-SQ02 — under R15 `consented`
// with both guardians' consent, a match of Żaki gets a squad of the younger ward and the other family's child; the elder
// ward is left out. Before the send nothing changes (`calledUp: null`, no chip); after it each guardian sees "Called up"
// / "Not called up" for their own children on the session page and in the calendar, and the other family's called-up
// list holds the younger ward but never the elder. The 16-year-old reads their own "Not called up"; a training stays
// without a status. Phone width 375 px, light and dark (axe).
test.describe.configure({ timeout: 420_000 })

type PersonWithCallUp = { personId: string; calledUp?: boolean | null }

test('TEST-SQ02 guardians see their own child called up or not; the R15 list holds the squad only', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(420_000)
  const club = await createClub(request, 'test-sq02')
  try {
    const family = await familyFor(request, club)
    const admin = club.adminToken
    const younger = family.younger.personId
    const elder = family.elder.personId
    const otherChild = family.other.child.personId
    const settings = await updateClubSettings(request, admin, { showCalledUpChildren: 'consented' })
    expect(settings.status, JSON.stringify(settings.body)).toBe(200)
    for (const token of [family.guardian.token, family.other.guardian.token]) {
      const profile = await getMe(request, token)
      const consent = await putMe(request, token, { sharePresenceWithGuardians: true }, profile.body?.person.updatedAt)
      expect(consent.status, JSON.stringify(consent.body)).toBe(200)
    }
    const match = await oneOff(request, club, admin, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Mecz ligowy SQ02',
      type: 'match',
      weekday: 'SA',
      fromDaysAhead: 2,
      start: '10:00',
      end: '11:30',
    })
    const training = await oneOff(request, club, admin, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening SQ02',
      type: 'training',
      weekday: 'FR',
      fromDaysAhead: 2,
      start: '17:00',
      end: '18:00',
    })
    const window = (day: string) => `from=${day}&to=${day}`
    const entry = async (token: string, as: 'guardian' | 'self', session: { id: string; occurrenceDate?: unknown }) =>
      entryOf(await calendarItems(request, token, `${window(String(session.occurrenceDate))}&as=${as}`), session.id)
    const statusOf = (persons: readonly PersonWithCallUp[], personId: string) =>
      persons.find((person) => person.personId === personId)?.calledUp

    // Before any send: no status, and the R15 list is the whole group's consenting families.
    const before = await entry(family.guardian.token, 'guardian', match.session)
    expect(statusOf(before.persons as PersonWithCallUp[], younger)).toBeNull()
    expect(statusOf(before.persons as PersonWithCallUp[], elder)).toBeNull()
    const theirsBefore = await entry(family.other.guardian.token, 'guardian', match.session)
    expect(theirsBefore.calledUpChildren?.map((child) => child.personId).sort()).toEqual([younger, elder].sort())

    const sent = await putSquad(request, admin, match.session.id, [younger, otherChild], null)
    expect(sent.status, JSON.stringify(sent.body)).toBe(200)

    // After the send: own statuses in the calendar and the session read.
    const ours = await entry(family.guardian.token, 'guardian', match.session)
    expect(statusOf(ours.persons as PersonWithCallUp[], younger)).toBe(true)
    expect(statusOf(ours.persons as PersonWithCallUp[], elder)).toBe(false)
    expect(ours.calledUpChildren?.map((child) => child.personId)).toEqual([otherChild])
    const theirs = await entry(family.other.guardian.token, 'guardian', match.session)
    expect(statusOf(theirs.persons as PersonWithCallUp[], otherChild)).toBe(true)
    // The left-out elder never appears in the other family's list.
    expect(theirs.calledUpChildren?.map((child) => child.personId)).toEqual([younger])
    const item = await readCalendarItem(request, family.other.guardian.token, match.session.id, 'as=guardian')
    expect(item.status, JSON.stringify(item.body)).toBe(200)
    expect(item.body?.calledUpChildren?.map((child) => child.personId)).toEqual([younger])
    const self = await entry(family.elder.token, 'self', match.session)
    expect(statusOf(self.persons as PersonWithCallUp[], elder)).toBe(false)
    // A training carries no status.
    const trainingEntry = await entry(family.guardian.token, 'guardian', training.session)
    expect(statusOf(trainingEntry.persons as PersonWithCallUp[], younger)).toBeNull()

    // The guardian's session page on a phone: one chip per own child.
    await signInBrowser(page, request, club, family.guardian.userId, family.guardian.email)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/club/occurrences/${match.session.id}`)
    const person = (firstName: string) => page.getByTestId('club-session-person').filter({ hasText: firstName })
    await expect(person(family.younger.firstName).getByTestId('club-session-call-up-status')).toHaveAttribute(
      'data-called-up',
      'true',
    )
    await expect(person(family.younger.firstName).getByTestId('club-session-call-up-status')).toContainText(
      uiText('activities.club.squad.calledUp'),
    )
    await expect(person(family.elder.firstName).getByTestId('club-session-call-up-status')).toHaveAttribute(
      'data-called-up',
      'false',
    )
    await expect(person(family.elder.firstName).getByTestId('club-session-call-up-status')).toContainText(
      uiText('activities.club.squad.notCalledUp'),
    )
    await expectNoPageOverflow(page, 375)
    const violations = await scanInColorSchemes(
      page,
      testInfo,
      '/club/occurrences/[id] call-up status',
      async () => {
        await expect(page.getByTestId('club-session-call-up-status').first()).toBeVisible()
      },
      { platformBaseline: true },
    )
    expect(violations).toEqual({})

    // The training's page shows no chip.
    await page.goto(`/club/occurrences/${training.session.id}`)
    await expect(page.getByTestId('club-session-person').first()).toBeVisible()
    await expect(page.getByTestId('club-session-call-up-status')).toHaveCount(0)
  } finally {
    await club.cleanup()
  }
})
