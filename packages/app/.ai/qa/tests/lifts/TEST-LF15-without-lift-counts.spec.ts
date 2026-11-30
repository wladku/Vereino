import { expect, test } from '@playwright/test'
import { ensureDefaultPolicies } from '../_fixtures/attendance'
import { createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { safeDay } from '../_fixtures/activities'
import {
  askForSeat,
  createMatch,
  declareYes,
  liftsClubFor,
  offerSeats,
  readyToLift,
  requestAction,
  requestVersion,
  setLifts,
  transportCounts,
} from '../_fixtures/lifts'
import { uiText } from '../_fixtures/ui-text'

// TEST-LF15 (parent lifts spec REQ-LF15, J-LF05; #923): three upcoming matches of Żaki. S1: Ola, Ida and Leo are
// present, Ola and Ida ride both ways with Jan Nowak → 1 child without a lift. S2: Max and Adam are present, nobody
// rides → 2. S3: nobody answered → 0. The coach's calendar shows "Without a lift: 1" and "Without a lift: 2" on the
// first two cards and no such badge on the third, which counts its six children without an attendance answer instead
// (#974); the counts route answers the same for the coordinator, leaves out
// another club's or an unknown id and refuses a guardian (403). With lifts switched off no badge shows.
test.describe.configure({ timeout: 600_000 })

test('TEST-LF15 the staff calendar shows "Without a lift: N" per upcoming session', async ({ page, request }) => {
  const club = await createClub(request, 'test-lf15-counts')
  try {
    await ensureDefaultPolicies(request, club)
    const lifts = await liftsClubFor(request, club, { day: safeDay(undefined, 3) })
    const s1 = lifts.occurrence
    const match = (offset: number, name: string) =>
      createMatch(request, club, {
        groupId: lifts.zaki,
        placeId: lifts.place,
        coachPersonId: lifts.coach.personId,
        day: safeDay(undefined, offset),
        name,
      })
    const s2 = (await match(5, 'Mecz drugi')).occurrence
    const s3 = (await match(7, 'Mecz trzeci')).occurrence

    for (const [token, occurrence, personId] of [
      [lifts.g1.token, s1, lifts.c1],
      [lifts.g1.token, s1, lifts.c2],
      [lifts.g2.token, s1, lifts.c3],
      [lifts.g3.token, s2, lifts.c4],
      [lifts.adult.token, s2, lifts.adult.personId],
    ] as const) {
      await declareYes(request, token, occurrence, personId)
    }
    await readyToLift(request, lifts.g3.token, s1)
    await readyToLift(request, lifts.g1.token, s1)
    const offers = await offerSeats(request, lifts.g3.token, { occurrenceId: s1, direction: 'both', seats: 3 })
    expect(offers.status, JSON.stringify(offers.body)).toBe(201)
    const offerIds = offers.body?.ids ?? []
    expect(offerIds).toHaveLength(2)
    for (const [direction, offerId] of [
      ['to', offerIds[0]],
      ['from', offerIds[1]],
    ] as const) {
      const asked = await askForSeat(request, lifts.g1.token, {
        occurrenceId: s1,
        direction,
        passengerPersonIds: [lifts.c1, lifts.c2],
        targetOfferId: offerId,
      })
      expect(asked.status, JSON.stringify(asked.body)).toBe(201)
      const accepted = await requestAction(request, lifts.g3.token, String(asked.body?.id), 'accept', {
        updatedAt: await requestVersion(request, lifts.g3.token, s1, String(asked.body?.id)),
      })
      expect(accepted.status, JSON.stringify(accepted.body)).toBe(200)
    }

    // The counts route: the coach and the coordinator; an unknown id is left out; a guardian is refused.
    const unknown = '00000000-0000-4000-8000-000000000000'
    for (const token of [lifts.coach.token, lifts.coordinator.token]) {
      const counts = await transportCounts(request, token, [s1, s2, s3, unknown])
      expect(counts.status, JSON.stringify(counts.body)).toBe(200)
      expect(counts.body?.items).toEqual([
        { occurrenceId: s1, withoutLift: { to: 1, from: 1, children: 1 }, unanswered: 3 },
        { occurrenceId: s2, withoutLift: { to: 2, from: 2, children: 2 }, unanswered: 4 },
        { occurrenceId: s3, withoutLift: { to: 0, from: 0, children: 0 }, unanswered: 6 },
      ])
    }
    expect((await transportCounts(request, lifts.g1.token, [s1])).status).toBe(403)
    expect((await transportCounts(request, lifts.coach.token, ['not-an-id'])).status).toBe(400)

    // The coach's calendar (the upcoming list): a badge on S1 and S2, none on S3.
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, lifts.coach.userId, lifts.coach.email)
    await page.goto('/club/calendar?range=upcoming')
    const card = (id: string) => page.locator(`[data-testid="calendar-item"][data-item-id="${id}"]`)
    await expect(card(s3)).toBeVisible()
    await expect(card(s1).getByTestId('lifts-row-badge')).toHaveText(
      uiText('lifts.transport.badge', { exact: true, params: { count: 1 } }),
    )
    await expect(card(s2).getByTestId('lifts-row-badge')).toHaveText(
      uiText('lifts.transport.badge', { exact: true, params: { count: 2 } }),
    )
    await expect(card(s3).getByTestId('lifts-row-badge')).toHaveCount(0)
    // #974: a session nobody confirmed does not read as sorted: it counts the children without an answer.
    await expect(card(s1).getByTestId('lifts-row-unanswered')).toHaveText(
      uiText('lifts.transport.badgeUnanswered', { exact: true, params: { count: 3 } }),
    )
    await expect(card(s3).getByTestId('lifts-row-unanswered')).toHaveText(
      uiText('lifts.transport.badgeUnanswered', { exact: true, params: { count: 6 } }),
    )

    // Lifts off: no badge and no lifts call.
    await setLifts(request, club, false)
    const liftsCalls: string[] = []
    page.on('request', (sent) => {
      if (sent.url().includes('/api/lifts/')) liftsCalls.push(sent.url())
    })
    await page.goto('/club/calendar?range=upcoming')
    await expect(card(s1)).toBeVisible()
    await expect(page.getByTestId('lifts-row-badge')).toHaveCount(0)
    await expect(page.getByTestId('lifts-row-unanswered')).toHaveCount(0)
    expect(liftsCalls).toEqual([])
  } finally {
    await club.cleanup()
  }
})
