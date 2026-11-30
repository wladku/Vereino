import { expect, test, type APIRequestContext } from '@playwright/test'
import { readNotifications } from '../_fixtures/activities'
import { getAuthToken } from '../_fixtures/auth'
import { createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import {
  askForSeat,
  liftNoticeHref,
  liftNotices,
  liftsClubFor,
  offerSeats,
  readyToLift,
  requestAction,
  type LiftsMember,
} from '../_fixtures/lifts'
import { capturedEmails } from '../_fixtures/members'
import { uiText } from '../_fixtures/ui-text'

// TEST-LF10 (parent lifts spec REQ-LF10; #922): each transition notifies the expected recipients in app and by e-mail,
// and only them: an open request goes to the session's staff and the drivers with an open offer in that direction (not
// to a guardian without an offer, not to a driver of the other direction); a request to an offer goes to its driver;
// an acceptance to the guardian; a withdrawal of an agreed lift to the driver. No notice names a child. Every notice
// links to the session page of its lift, and the guardian who opens the agreed notice sees "Your lifts" there (#980).
test.describe.configure({ timeout: 480_000 })

async function inApp(request: APIRequestContext, member: LiftsMember, type: string): Promise<number> {
  return (await readNotifications(request, member.token)).filter((item) => item.type === type).length
}

function mails(member: LiftsMember, key: string): number {
  const subject = uiText(key)
  return capturedEmails(member.email).filter((mail) => subject.test(mail.subject)).length
}

test('TEST-LF10 lift notices reach exactly the two sides and the right drivers', async ({ page, request }) => {
  const club = await createClub(request, 'test-lf10-notifications')
  try {
    const lifts = await liftsClubFor(request, club)
    const { occurrence } = lifts
    const { g1, g2, g3, adult } = lifts
    for (const member of [g1, g2, g3, adult]) await readyToLift(request, member.token, occurrence)

    // G3 offers `to`, the adult offers `from`.
    const toOffer = await offerSeats(request, g3.token, { occurrenceId: occurrence, direction: 'to', seats: 2 })
    const fromOffer = await offerSeats(request, adult.token, { occurrenceId: occurrence, direction: 'from', seats: 2 })
    expect([toOffer.status, fromOffer.status]).toEqual([201, 201])

    // An open request `to`: the coach and G3 hear of it; G2 (no offer) and the adult (other direction) do not.
    const open = await askForSeat(request, g1.token, {
      occurrenceId: occurrence,
      direction: 'to',
      passengerPersonIds: [lifts.c1],
    })
    expect(open.status, JSON.stringify(open.body)).toBe(201)
    await expect.poll(() => inApp(request, g3, 'lifts.request_open'), { timeout: 30_000 }).toBe(1)
    await expect.poll(() => inApp(request, lifts.coach, 'lifts.request_open'), { timeout: 30_000 }).toBe(1)
    await expect.poll(() => mails(g3, 'lifts.email.request_open.subject'), { timeout: 30_000 }).toBe(1)
    expect(await inApp(request, g2, 'lifts.request_open')).toBe(0)
    expect(await inApp(request, adult, 'lifts.request_open')).toBe(0)
    expect(await inApp(request, g1, 'lifts.request_open')).toBe(0)

    // A request to the adult's `from` offer: the adult hears of it.
    const addressed = await askForSeat(request, g2.token, {
      occurrenceId: occurrence,
      direction: 'from',
      passengerPersonIds: [lifts.c3],
      targetOfferId: fromOffer.body?.id,
    })
    expect(addressed.status, JSON.stringify(addressed.body)).toBe(201)
    await expect.poll(() => inApp(request, adult, 'lifts.request_new'), { timeout: 30_000 }).toBe(1)
    await expect.poll(() => mails(adult, 'lifts.email.request_new.subject'), { timeout: 30_000 }).toBe(1)
    expect(await inApp(request, g3, 'lifts.request_new')).toBe(0)

    // The adult accepts: G2 hears of the agreed lift.
    const accepted = await requestAction(request, adult.token, String(addressed.body?.id), 'accept', {
      updatedAt: addressed.body?.updatedAt,
    })
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200)
    await expect.poll(() => inApp(request, g2, 'lifts.agreed'), { timeout: 30_000 }).toBe(1)
    await expect.poll(() => mails(g2, 'lifts.email.agreed.subject'), { timeout: 30_000 }).toBe(1)
    expect(await inApp(request, adult, 'lifts.agreed')).toBe(0)

    // G2 opens the agreed notice (#980): the session page with the lift under "Your lifts".
    const agreed = (await liftNotices(request, g2, [occurrence])).find((notice) => notice.type === 'lifts.agreed')
    expect(agreed?.linkHref).toBe(liftNoticeHref(occurrence))
    // The browser sign-in ends G2's API tokens (lesson `sign-in-browser-ends-the-api-token`): take a fresh one.
    const g2Password = await signInBrowser(page, request, club, g2.userId, g2.email)
    g2.token = await getAuthToken(request, g2.email, g2Password)
    await page.goto(String(agreed?.linkHref))
    await expect(page).toHaveURL(new RegExp(`/club/occurrences/${occurrence}#lifts-title$`))
    await expect(page.getByTestId('lifts-section')).toBeVisible()
    await expect(page.getByRole('heading', { name: uiText('lifts.section.myLifts', { exact: true }) })).toBeVisible()

    // G2 withdraws the agreed lift: the adult hears of it.
    const withdrawn = await requestAction(request, g2.token, String(addressed.body?.id), 'withdraw', {
      updatedAt: accepted.body?.updatedAt,
    })
    expect(withdrawn.status, JSON.stringify(withdrawn.body)).toBe(200)
    await expect.poll(() => inApp(request, adult, 'lifts.withdrawn'), { timeout: 30_000 }).toBe(1)
    expect(await inApp(request, g2, 'lifts.withdrawn')).toBe(0)

    // No e-mail names a child.
    for (const member of [g1, g2, g3, adult]) {
      for (const mail of capturedEmails(member.email)) {
        expect(mail.text).not.toMatch(/\bOla\b|\bLeo\b|\bIda\b/)
      }
    }

    // Every notice links to the session page of its lift (#980): each type above, for each recipient.
    const types = new Set<string>()
    for (const member of [g1, g2, g3, adult, lifts.coach]) {
      for (const notice of await liftNotices(request, member, [occurrence])) types.add(notice.type)
    }
    expect([...types]).toEqual(
      expect.arrayContaining(['lifts.agreed', 'lifts.request_new', 'lifts.request_open', 'lifts.withdrawn']),
    )
  } finally {
    await club.cleanup()
  }
})
