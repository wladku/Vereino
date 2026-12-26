import { expect, test, type ConsoleMessage, type Response } from '@playwright/test'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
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
  sessionTransport,
  setPhone,
} from '../_fixtures/lifts'
import { updateClubSettings } from '../_fixtures/members'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// TEST-LF14 (parent lifts spec REQ-LF14, M-P5, J-LF05; #923): on an away match the families declared Ola, Ida, Leo,
// Max and Adam present (Tola did not answer). Jan Nowak drives Ola and Ida to the match (agreed), the coach offers two
// seats back home and Ewa Mazur asks everyone for a seat back home for Leo. The coach and the section coordinator read
// the Transport tab: cars with "Ola K."-style passengers, the present children without a lift per direction, the open
// request, Tola as the one child without an attendance answer — and no phone number anywhere. On a second match nobody
// has answered and the coach offers three seats: the tab names the six children without an answer and says nobody has
// confirmed yet instead of "every present child has a lift" (#974). A guardian is refused (403). The coach's and the coordinator's session pages
// show the Transport section at 375 px in en and pl (the club default locale), light and dark, axe-clean, without overflow.
// A lifts write on the coach's session page (accepting a request, withdrawing an offer) refreshes the Transport section
// without a reload (#978). Neither staff session page receives a 4xx or logs a console error, and the coordinator,
// who is not eligible on the session, gets no "Lifts" section and makes no lifts read (#1908).
test.describe.configure({ timeout: 600_000 })

// The guardians' phones set below (with or without the spaces) and the pickup places of the lifts fixture.
const HIDDEN_DETAILS = /\+?48[\s-]?600[\s-]?(?:300[\s-]?400|100[\s-]?200)|Parking|Brama/

test('TEST-LF14 the coach and the coordinator see the Transport tab; a guardian is refused', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-lf14-transport')
  try {
    await ensureDefaultPolicies(request, club)
    const lifts = await liftsClubFor(request, club)
    const { occurrence } = lifts
    for (const [token, personId] of [
      [lifts.g1.token, lifts.c1],
      [lifts.g1.token, lifts.c2],
      [lifts.g2.token, lifts.c3],
      [lifts.g3.token, lifts.c4],
      [lifts.adult.token, lifts.adult.personId],
    ] as const) {
      await declareYes(request, token, occurrence, personId)
    }
    await readyToLift(request, lifts.g3.token, occurrence)
    await readyToLift(request, lifts.g1.token, occurrence)
    await readyToLift(request, lifts.g2.token, occurrence)
    await readyToLift(request, lifts.coach.token, occurrence, false)
    await setPhone(request, lifts.g3.token, '+48 600 300 400')
    await setPhone(request, lifts.g1.token, '+48 600 100 200')

    const toOffer = await offerSeats(request, lifts.g3.token, { occurrenceId: occurrence, direction: 'to', seats: 4 })
    expect(toOffer.status, JSON.stringify(toOffer.body)).toBe(201)
    const asked = await askForSeat(request, lifts.g1.token, {
      occurrenceId: occurrence,
      direction: 'to',
      passengerPersonIds: [lifts.c1, lifts.c2],
      targetOfferId: String(toOffer.body?.ids?.[0] ?? toOffer.body?.id),
    })
    expect(asked.status, JSON.stringify(asked.body)).toBe(201)
    const accepted = await requestAction(request, lifts.g3.token, String(asked.body?.id), 'accept', {
      updatedAt: await requestVersion(request, lifts.g3.token, occurrence, String(asked.body?.id)),
    })
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200)
    const fromOffer = await offerSeats(request, lifts.coach.token, {
      occurrenceId: occurrence,
      direction: 'from',
      seats: 2,
    })
    expect(fromOffer.status, JSON.stringify(fromOffer.body)).toBe(201)
    const open = await askForSeat(request, lifts.g2.token, {
      occurrenceId: occurrence,
      direction: 'from',
      passengerPersonIds: [lifts.c3],
    })
    expect(open.status, JSON.stringify(open.body)).toBe(201)
    // #974: a second match nobody has answered yet; the coach offers three seats there.
    const unconfirmed = (
      await createMatch(request, club, {
        groupId: lifts.zaki,
        placeId: lifts.place,
        coachPersonId: lifts.coach.personId,
        day: safeDay(undefined, 6),
        name: 'Turniej',
      })
    ).occurrence
    await readyToLift(request, lifts.coach.token, unconfirmed, false)
    const unconfirmedOffer = await offerSeats(request, lifts.coach.token, {
      occurrenceId: unconfirmed,
      direction: 'to',
      seats: 3,
    })
    expect(unconfirmedOffer.status, JSON.stringify(unconfirmedOffer.body)).toBe(201)

    // The coach and the coordinator read the same transport; no phone number in it.
    for (const token of [lifts.coach.token, lifts.coordinator.token]) {
      const transport = await sessionTransport(request, token, occurrence)
      expect(transport.status, JSON.stringify(transport.body)).toBe(200)
      const to = transport.body?.directions.to
      const from = transport.body?.directions.from
      expect(to?.cars).toHaveLength(1)
      expect(to?.cars[0]).toMatchObject({ driverName: 'Jan Nowak', driverKind: 'family', seats: 4, freeSeats: 2 })
      expect(to?.cars[0]?.passengers.map((passenger) => passenger.name).sort()).toEqual(['Ida K.', 'Ola K.'])
      expect(to?.withoutLift).toEqual(['Adam D.', 'Leo M.', 'Max N.'])
      expect(to?.openRequests).toEqual([])
      expect(from?.cars).toHaveLength(1)
      expect(from?.cars[0]).toMatchObject({ driverName: 'Tomasz Trener', driverKind: 'staff', seats: 2, freeSeats: 2 })
      expect(from?.withoutLift).toEqual(['Adam D.', 'Ida K.', 'Leo M.', 'Max N.', 'Ola K.'])
      expect(from?.openRequests).toEqual([
        { requestId: expect.any(String), requesterName: 'Ewa Mazur', passengers: ['Leo M.'], status: 'open' },
      ])
      // Tola (no answer) is not present but named as not answered; nothing carries a phone, a pickup place or a message.
      expect(transport.body?.attendance).toEqual({ present: 5, unanswered: ['Tola K.'] })
      // #1940: match the hidden values themselves (both phones, stored or normalised, and the pickup places), never a
      // bare `600`, which a random id in the body (`6002daa2-…`) contains.
      expect(JSON.stringify(transport.body)).not.toMatch(HIDDEN_DETAILS)
      // #974: nobody answered the second match: nobody present, nobody "without a lift", six children without answer.
      const nobody = await sessionTransport(request, token, unconfirmed)
      expect(nobody.status, JSON.stringify(nobody.body)).toBe(200)
      expect(nobody.body?.attendance).toEqual({
        present: 0,
        unanswered: ['Adam D.', 'Ida K.', 'Leo M.', 'Max N.', 'Ola K.', 'Tola K.'],
      })
      expect(nobody.body?.directions.to.cars).toHaveLength(1)
      expect(nobody.body?.directions.to.withoutLift).toEqual([])
      expect(nobody.body?.directions.from.withoutLift).toEqual([])
    }
    // A guardian has no `lifts.transport.view`.
    const refused = await sessionTransport(request, lifts.g1.token, occurrence)
    expect(refused.status, JSON.stringify(refused.body)).toBe(403)
    // A guardian's session page has no Transport section.
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, lifts.g2.userId, lifts.g2.email)
    await page.goto(`/club/occurrences/${occurrence}`)
    await expect(page.getByTestId('lifts-section')).toBeVisible()
    await expect(page.getByTestId('lifts-transport')).toHaveCount(0)

    // M-P5 on the phone, as the coach and as the coordinator, in en and pl, light and dark.
    for (const staff of [
      { member: lifts.coach, query: '' },
      { member: lifts.coordinator, query: '?as=coordinator' },
    ]) {
      await page.context().clearCookies()
      await signInBrowser(page, request, club, staff.member.userId, staff.member.email)
      for (const locale of ['en', 'pl'] as const) {
        // The member shell speaks the club's default locale (the staff here have no preferred one).
        expect((await updateClubSettings(request, club.adminToken, { defaultLocale: locale })).status).toBe(200)
        await page
          .context()
          .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
        // #1908: the session page makes no call the reader would be refused and logs no console error; the
        // coordinator (not eligible on the session) gets no "Lifts" section and no `GET /api/lifts/occurrences/{id}`.
        const origin = new URL(process.env.BASE_URL || 'http://localhost:3000').origin
        const refusals: string[] = []
        const consoleErrors: string[] = []
        const onResponse = (response: Response) => {
          const url = new URL(response.url())
          if (url.origin !== origin || response.status() < 400 || response.status() >= 500) return
          refusals.push(`${response.request().method()} ${url.pathname} ${String(response.status())}`)
        }
        const onConsole = (message: ConsoleMessage) => {
          if (message.type() === 'error') consoleErrors.push(message.text())
        }
        page.on('response', onResponse)
        page.on('console', onConsole)
        await page.goto(`/club/occurrences/${occurrence}${staff.query}`)
        await expect(page.locator('html')).toHaveAttribute('lang', locale)
        const section = page.getByTestId('lifts-transport')
        await expect(section).toBeVisible()
        await page.waitForLoadState('networkidle')
        page.off('response', onResponse)
        page.off('console', onConsole)
        expect(refusals).toEqual([])
        expect(consoleErrors).toEqual([])
        if (staff.member === lifts.coordinator) await expect(page.getByTestId('lifts-section')).toHaveCount(0)
        else await expect(page.getByTestId('lifts-section')).toBeVisible()
        await expect(section).toContainText(uiTextIn(locale, 'lifts.transport.help'))
        await expect(section.getByRole('heading', { level: 2 })).toHaveText(
          uiText('lifts.transport.title', { exact: true }),
        )
        const to = section.locator('[data-testid="lifts-transport-direction"][data-direction="to"]')
        const from = section.locator('[data-testid="lifts-transport-direction"][data-direction="from"]')
        await expect(to.getByTestId('lifts-transport-car')).toHaveCount(1)
        await expect(to.getByTestId('lifts-transport-passengers')).toContainText('Ola K.')
        await expect(to.getByTestId('lifts-transport-without')).toContainText(
          uiText('lifts.transport.withoutLift', { params: { count: 3 } }),
        )
        await expect(to.getByTestId('lifts-transport-without')).toContainText('Leo M.')
        await expect(from.getByTestId('lifts-transport-car')).toContainText(
          uiText('lifts.transport.staffDriver', { params: { name: 'Tomasz Trener' } }),
        )
        await expect(from.getByTestId('lifts-transport-requests')).toContainText('Ewa Mazur')
        await expect(section.getByTestId('lifts-transport-unanswered')).toContainText(
          uiText('lifts.transport.unanswered', { params: { count: 1 } }),
        )
        await expect(section.getByTestId('lifts-transport-unanswered')).toContainText('Tola K.')
        await expect(section).not.toContainText('600')
        await expectNoPageOverflow(page, 375)
        await prepareForAccessibilityScan(page)
        const violations = await scanInColorSchemes(page, testInfo, `transport ${locale}`, async () => {
          await expect(page.getByTestId('lifts-transport')).toBeVisible()
        })
        expect(violations).toEqual({})

        // #974: the match nobody answered names the six children and never shows the all-clear.
        await page.goto(`/club/occurrences/${unconfirmed}${staff.query}`)
        const nobody = page.getByTestId('lifts-transport')
        await expect(nobody).toBeVisible()
        await expect(nobody.getByTestId('lifts-transport-unanswered')).toContainText(
          uiText('lifts.transport.unanswered', { params: { count: 6 } }),
        )
        await expect(nobody.getByTestId('lifts-transport-unanswered')).toContainText('Tola K.')
        const covered = nobody.getByTestId('lifts-transport-covered')
        await expect(covered).toHaveCount(2)
        for (const block of await covered.all()) {
          await expect(block).toHaveAttribute('data-state', 'nobody_confirmed')
          await expect(block).toHaveText(uiText('lifts.transport.nobodyConfirmed', { exact: true }))
        }
        await expect(nobody).not.toContainText(uiText('lifts.transport.allCovered'))
        await expectNoPageOverflow(page, 375)
        await prepareForAccessibilityScan(page)
        const nobodyViolations = await scanInColorSchemes(
          page,
          testInfo,
          `transport unconfirmed ${locale}`,
          async () => {
            await expect(page.getByTestId('lifts-transport')).toBeVisible()
          },
        )
        expect(nobodyViolations).toEqual({})
      }
    }

    // #978: a lifts write on the session page refreshes the Transport tab without a reload. Jan Nowak asks the
    // coach's car for a seat back home for Max; the coach accepts it in "To decide" and Max moves into the car, out
    // of "without a lift" and out of the open requests. The coach then withdraws the offer and Max returns.
    const maxAsks = await askForSeat(request, lifts.g3.token, {
      occurrenceId: occurrence,
      direction: 'from',
      passengerPersonIds: [lifts.c4],
      targetOfferId: String(fromOffer.body?.ids?.[0] ?? fromOffer.body?.id),
    })
    expect(maxAsks.status, JSON.stringify(maxAsks.body)).toBe(201)
    await page.context().clearCookies()
    await signInBrowser(page, request, club, lifts.coach.userId, lifts.coach.email)
    await page.goto(`/club/occurrences/${occurrence}`)
    const transport = page.getByTestId('lifts-transport')
    const back = transport.locator('[data-testid="lifts-transport-direction"][data-direction="from"]')
    await expect(back.getByTestId('lifts-transport-without')).toContainText('Max N.')
    await expect(back.getByTestId('lifts-transport-requests')).toContainText('Jan Nowak')
    await page.getByTestId('lifts-decision').getByTestId('lifts-accept').click()
    await expect(page.getByTestId('lifts-announcement')).toHaveText(uiText('lifts.flash.accepted', { exact: true }))
    await expect(back.getByTestId('lifts-transport-passengers')).toContainText('Max N.')
    await expect(back.getByTestId('lifts-transport-without')).not.toContainText('Max N.')
    await expect(back.getByTestId('lifts-transport-without')).toContainText(
      uiText('lifts.transport.withoutLift', { params: { count: 4 } }),
    )
    await expect(back.getByTestId('lifts-transport-requests')).not.toContainText('Jan Nowak')
    await page.locator('[data-testid="lifts-offer"][data-mine="true"]').getByTestId('lifts-offer-withdraw').click()
    await expect(page.getByTestId('lifts-announcement')).toHaveText(
      uiText('lifts.flash.offerWithdrawn', { exact: true }),
    )
    await expect(back.getByTestId('lifts-transport-car')).toHaveCount(0)
    await expect(back.getByTestId('lifts-transport-without')).toContainText('Max N.')
    await expect(back.getByTestId('lifts-transport-without')).toContainText(
      uiText('lifts.transport.withoutLift', { params: { count: 5 } }),
    )

    // #2015: a dropped transport feature check is retried, so the section still appears; a check that keeps failing
    // shows the error with retry instead of hiding the section, and the retry brings it back.
    const transportCheck = (body: string | null) => (body ?? '').includes('lifts.transport.view')
    let dropped = 0
    await page.route('**/api/auth/feature-check', async (route) => {
      if (dropped === 0 && transportCheck(route.request().postData())) {
        dropped += 1
        await route.abort('internetdisconnected')
        return
      }
      await route.fallback()
    })
    await page.goto(`/club/occurrences/${occurrence}`)
    await expect(page.getByTestId('lifts-transport')).toBeVisible()
    expect(dropped).toBe(1)
    await page.unrouteAll({ behavior: 'wait' })
    await page.route('**/api/auth/feature-check', async (route) => {
      if (transportCheck(route.request().postData())) {
        await route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"unavailable"}' })
        return
      }
      await route.fallback()
    })
    await page.goto(`/club/occurrences/${occurrence}`)
    const failed = page.getByTestId('lifts-transport-error')
    await expect(failed).toBeVisible({ timeout: 20_000 })
    await expect(page.getByTestId('lifts-transport')).toHaveCount(0)
    await page.unrouteAll({ behavior: 'wait' })
    await failed.getByRole('button', { name: uiText('lifts.actions.retry', { exact: true }) }).click()
    await expect(page.getByTestId('lifts-transport')).toBeVisible()
    await expect(failed).toHaveCount(0)
  } finally {
    await club.cleanup()
  }
})
