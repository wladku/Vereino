import { randomUUID } from 'node:crypto'
import { expect, test, type APIRequestContext } from '@playwright/test'
import { addDays, createActivity, getOccurrence, moveOccurrence, zoneInstant } from '../_fixtures/activities'
import { familyFor, sessionsOf } from '../_fixtures/attendance'
import { calendarDate, type Club } from '../_fixtures/club'
import { createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { certifyClub, markPlanned, mondayOf, szspList, szspSessions } from '../_fixtures/szsp'
import { uiText } from '../_fixtures/ui-text'

// SZSP copy view spec TEST-SZ02 (REQ-SZ02, REQ-SZ03, REQ-SZ11, J-SZ02; #1020): a green club whose team Żaki has three
// sessions in the week after next and one added this week. The coach reads them in SZSP's field order, ticks one (who
// and when, the session's `updatedAt` untouched), a tick with a stale fingerprint answers 409, "mark all" with one stale
// session marks the other and lists the stale one, a session moved after its tick shows "changed since marked", the
// session added this week is flagged late, an unknown team answers 404. In the browser (375 px and desktop) the list
// shows the cards with copy buttons (the type proposed by the session kind too, #1021), a tick and a plain link to SZSP.
test.describe.configure({ timeout: 360_000 })
test.use({ timezoneId: 'Europe/Warsaw', permissions: ['clipboard-read', 'clipboard-write'] })

async function oneSession(request: APIRequestContext, club: Club, activityId: string): Promise<string> {
  const session = (await sessionsOf(request, club, activityId)).at(0)
  if (!session) throw new Error(`[test] activity ${activityId} has no session`)
  return session.id
}

test('TEST-SZ02 Do SZSP list: SZSP field order, planned marks with author, stale ticks refused, changes flagged', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'test-sz02')
  try {
    const family = await familyFor(request, club)
    const admin = club.adminToken
    const today = calendarDate()
    await certifyClub(request, club, 'green', [family.academy])
    const weekAfterNext = addDays(mondayOf(today), 14)

    const ids: string[] = []
    for (const [offset, name] of [
      [0, 'Trening SZ02 poniedziałek'],
      [2, 'Trening SZ02 środa'],
      [4, 'Trening SZ02 piątek'],
    ] as const) {
      const activity = await createActivity(request, admin, {
        groupId: family.zaki,
        name,
        type: 'training',
        placeId: family.pitch,
        coachPersonId: family.coach.personId,
        startsOn: addDays(weekAfterNext, offset),
        startTime: '17:00',
        endTime: '18:30',
      })
      ids.push(await oneSession(request, club, activity.id))
    }
    // A session added this week: its planning deadline (last Sunday) has passed.
    const lateActivity = await createActivity(request, admin, {
      groupId: family.zaki,
      name: 'Trening SZ02 dodatkowy',
      type: 'training',
      placeId: family.pitch,
      coachPersonId: family.coach.personId,
      startsOn: addDays(mondayOf(today), 6),
      startTime: '10:00',
      endTime: '11:00',
    })
    const lateId = await oneSession(request, club, lateActivity.id)

    const query = { groupId: family.zaki, from: mondayOf(today), to: addDays(weekAfterNext, 6) }
    const list = await szspList(request, family.coach.token, query)
    expect(list.level).toBe('green')
    expect(list.items.map((item) => item.occurrenceId)).toEqual([lateId, ...ids])
    const [first, second, third] = ids.map((id) => list.items.find((item) => item.occurrenceId === id))
    if (!first || !second || !third) throw new Error('[test] sessions missing from the list')
    expect(first).toMatchObject({
      date: weekAfterNext,
      start: '17:00',
      end: '18:30',
      kind: 'training',
      topic: 'Trening SZ02 poniedziałek',
      cancelled: false,
      lateForPlanning: false,
      planned: null,
      plannedChanged: false,
    })
    expect(first.place).toBeTruthy()
    expect(list.items.find((item) => item.occurrenceId === lateId)?.lateForPlanning).toBe(true)

    // One tick: who and when; the session version does not move.
    const versionBefore = (await getOccurrence(request, admin, first.occurrenceId)).body?.updatedAt
    const ticked = await markPlanned(request, family.coach.token, true, [
      { occurrenceId: first.occurrenceId, fingerprint: first.plannedFingerprint },
    ])
    expect(ticked.status, JSON.stringify(ticked.body)).toBe(200)
    expect(ticked.body).toMatchObject({ occurrenceId: first.occurrenceId, by: family.coach.personId })
    expect((await getOccurrence(request, admin, first.occurrenceId)).body?.updatedAt).toBe(versionBefore)
    const afterTick = await szspList(request, family.coach.token, query)
    const firstTicked = afterTick.items.find((item) => item.occurrenceId === first.occurrenceId)
    expect(firstTicked?.planned?.by?.personId).toBe(family.coach.personId)
    expect(firstTicked?.planned?.by?.name).toBeTruthy()
    expect(firstTicked?.plannedChanged).toBe(false)

    // A single tick with a stale fingerprint → 409; "mark all" with one stale session marks the other.
    const staleOne = await markPlanned(request, family.coach.token, true, [
      { occurrenceId: second.occurrenceId, fingerprint: 'v1:stale' },
    ])
    expect(staleOne.status, JSON.stringify(staleOne.body)).toBe(409)
    expect(staleOne.body?.code).toBe('szsp_mark_stale')
    const bulk = await markPlanned(request, family.academyCoordinator.token, true, [
      { occurrenceId: second.occurrenceId, fingerprint: second.plannedFingerprint },
      { occurrenceId: third.occurrenceId, fingerprint: 'v1:stale' },
    ])
    expect(bulk.status, JSON.stringify(bulk.body)).toBe(200)
    expect(bulk.body?.results).toEqual([
      { occurrenceId: second.occurrenceId, ok: true, at: expect.any(String) },
      { occurrenceId: third.occurrenceId, ok: false, error: 'szsp_mark_stale' },
    ])

    // The coordinator moves the first session by an hour: "changed since marked".
    const firstRow = (await getOccurrence(request, admin, first.occurrenceId)).body
    const moved = await moveOccurrence(
      request,
      family.academyCoordinator.token,
      first.occurrenceId,
      { startAt: zoneInstant(weekAfterNext, '18:00'), endAt: zoneInstant(weekAfterNext, '19:30') },
      firstRow?.updatedAt,
    )
    expect(moved.status, JSON.stringify(moved.body)).toBe(200)
    const afterMove = await szspList(request, family.coach.token, query)
    expect(afterMove.items.find((item) => item.occurrenceId === first.occurrenceId)?.plannedChanged).toBe(true)
    expect(afterMove.items.find((item) => item.occurrenceId === second.occurrenceId)?.plannedChanged).toBe(false)

    // Untick removes the mark; the pool instructor cannot mark the academy's sessions; an unknown team is 404.
    const untick = await markPlanned(request, family.coach.token, false, [{ occurrenceId: second.occurrenceId }])
    expect(untick.status, JSON.stringify(untick.body)).toBe(200)
    const foreign = await markPlanned(request, family.instructor.token, true, [
      { occurrenceId: third.occurrenceId, fingerprint: third.plannedFingerprint },
    ])
    expect(foreign.status, JSON.stringify(foreign.body)).toBe(404)
    const unknown = await szspSessions(request, family.coach.token, { ...query, groupId: randomUUID() })
    expect(unknown.status, JSON.stringify(unknown.body)).toBe(404)
    expect(unknown.body?.code).toBe('report_group_not_found')

    // --- The browser: 375 px, then desktop ---
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    const params = new URLSearchParams(query)
    await page.goto(`/club/reports/pzpn?${params.toString()}`)
    const listSection = page.getByTestId('club-szsp-list')
    await expect(listSection).toBeVisible()
    await expect(page.getByTestId('club-szsp-link')).toHaveAttribute(
      'href',
      'https://certyfikacja-pzpn.laczynaspilka.pl',
    )
    const cards = page.getByTestId('club-szsp-card')
    await expect(cards).toHaveCount(4)
    const firstCard = page.locator(`[data-testid="club-szsp-card"][data-occurrence-id="${first.occurrenceId}"]`)
    await expect(firstCard.getByTestId('club-szsp-changed')).toBeVisible()
    // Phase 2 (#1021): a training proposes the SZSP type of the club's dictionary (the provisional default), copyable.
    await expect(firstCard.getByTestId('club-szsp-value-type')).toContainText('Trening')
    await expect(firstCard.getByTestId('club-szsp-copy-type')).toBeVisible()
    await expect(firstCard.getByTestId('club-szsp-value-subtype')).toHaveText('Trening regularny')
    await expect(firstCard.getByTestId('club-szsp-value-start')).toHaveText('18:00')
    await firstCard.getByTestId('club-szsp-copy-date').click()
    await expect(page.getByTestId('club-szsp-announcement')).not.toBeEmpty()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(weekAfterNext)
    const lateCard = page.locator(`[data-testid="club-szsp-card"][data-occurrence-id="${lateId}"]`)
    await expect(lateCard.getByTestId('club-szsp-late')).toBeVisible()
    // Re-tick the changed session from its card.
    const firstTick = firstCard.getByTestId('club-szsp-planned')
    // The tick is controlled: it changes once the server answered, so click and wait.
    await firstTick.click()
    await expect(firstTick).not.toBeChecked()
    await firstTick.click()
    await expect(firstTick).toBeChecked()
    await expect(firstCard.getByTestId('club-szsp-changed')).toHaveCount(0)
    // "Mark all shown" ticks the rest.
    await page.getByTestId('club-szsp-mark-all').click()
    await expect(page.getByTestId('club-szsp-mark-all')).toHaveCount(0)
    await expect(page.getByTestId('club-szsp-planned').first()).toBeChecked()
    const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    expect(noOverflow).toBe(true)

    await page.setViewportSize({ width: 1280, height: 900 })
    await page.reload()
    await expect(cards).toHaveCount(4)
    await expect(page.getByText(uiText('activities.club.szsp.title', { exact: true }))).toBeVisible()
  } finally {
    await club.cleanup()
  }
})
