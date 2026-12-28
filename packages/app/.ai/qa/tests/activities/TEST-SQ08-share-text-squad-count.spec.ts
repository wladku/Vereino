import { expect, test } from '@playwright/test'
import { cancelOccurrence } from '../_fixtures/activities'
import { familyFor, oneOff } from '../_fixtures/attendance'
import { calendarDate, createClub } from '../_fixtures/club'
import { shareText } from '../_fixtures/communication'
import { endMembership, roster } from '../_fixtures/groups'
import { putSquad } from '../_fixtures/squads'
import { uiText } from '../_fixtures/ui-text'

// Match call-up spec phase 3a (#2057; REQ-SQ08, AC-SQ08): TEST-SQ08 — the group-chat share text of a match gives the
// size of its sent squad and no names: no count before a squad is sent, the count after, the members still in the
// group only (a player who left drops out of it), and no count on a cancelled match or a training.
test.describe.configure({ timeout: 300_000 })

test('TEST-SQ08 the share text of a match gives the squad count without names; none before sending, on a training or when cancelled', async ({
  request,
}) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'test-sq08')
  try {
    const family = await familyFor(request, club)
    const admin = club.adminToken
    const younger = family.younger.personId
    const elder = family.elder.personId
    const names = [
      family.younger.firstName,
      family.younger.lastName,
      family.elder.firstName,
      family.elder.lastName,
      family.other.child.firstName,
      family.other.child.lastName,
    ]
    const activity = 'Mecz SQ08'
    const match = await oneOff(request, club, admin, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: activity,
      type: 'match',
      weekday: 'SA',
      fromDaysAhead: 2,
      start: '10:00',
      end: '11:30',
    })
    const textOf = async (occurrenceId: string) => {
      const answer = await shareText(request, admin, `occurrenceId=${occurrenceId}`)
      expect(answer.status, JSON.stringify(answer.body)).toBe(200)
      const text = String(answer.body?.text)
      for (const name of names) expect(text).not.toContain(name)
      return text
    }

    // No squad sent: the plain text.
    expect(await textOf(match.session.id)).toMatch(uiText('activities.shareText.planned', { params: { activity } }))

    // A squad of two: the text gives the count.
    const sent = await putSquad(request, admin, match.session.id, [younger, elder], null)
    expect(sent.status, JSON.stringify(sent.body)).toBe(200)
    expect(await textOf(match.session.id)).toMatch(
      uiText('activities.shareText.plannedSquad', { params: { activity, squad: 2 } }),
    )

    // The elder leaves the group: the count is the members still in it.
    const zakiRoster = await roster(request, admin, family.zaki)
    const elderMembership = zakiRoster.items.find((item) => item.personId === elder && item.role === 'participant')
    if (!elderMembership) throw new Error(`[test] the elder's membership: ${JSON.stringify(zakiRoster.items)}`)
    const left = await endMembership(request, admin, elderMembership.id, elderMembership.updatedAt, calendarDate())
    expect(left.status, JSON.stringify(left.body)).toBe(200)
    expect(await textOf(match.session.id)).toMatch(
      uiText('activities.shareText.plannedSquad', { params: { activity, squad: 1 } }),
    )

    // A training has no squad: the plain text.
    const training = await oneOff(request, club, admin, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening SQ08',
      type: 'training',
      weekday: 'TU',
      fromDaysAhead: 2,
      start: '17:00',
      end: '18:00',
    })
    expect(await textOf(training.session.id)).toMatch(
      uiText('activities.shareText.planned', { params: { activity: 'Trening SQ08' } }),
    )

    // A cancelled match: the cancellation only, no count.
    const cancelled = await cancelOccurrence(request, admin, match.session.id, 'Ulewa', match.session.updatedAt)
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200)
    expect(await textOf(match.session.id)).toMatch(uiText('activities.shareText.cancelled', { params: { activity } }))
  } finally {
    await club.cleanup()
  }
})
