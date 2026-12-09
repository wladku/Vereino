import { expect, test } from '@playwright/test'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { createClub } from '../_fixtures/club'
import { signInBrowser, switchBrowserUser } from '../_fixtures/club-structure'
import { liftsClubFor, offerSeats, readyToLift, requestAction, sessionLifts, setPhone } from '../_fixtures/lifts'
import { uiText } from '../_fixtures/ui-text'

// TEST-LF08 (parent lifts spec REQ-LF08, M-P1, M-P2, M-P3; #922): a guardian on the phone (375 px) opens the session,
// sees free seats and the offers, asks a driver for a seat through the request sheet, sees the agreed lift with the
// driver's phone and a real `tel:` **Call** link, offers seats back home through the offer sheet and copies the summary
// for the group chat — which names no child and no phone. Before any offer the coach is invited only to offer seats and
// the guardian to offer or ask, with "nobody offers seats" shown once (#974). The page is axe-clean in en and pl, light and dark.
// #976: the request sheet starts the pickup place from the chosen offer and keeps it editable; the request row names
// the children first, without declension; with every ward asked for, the offer shows "Request sent" instead of
// "Ask this driver"; the driver, whose counterpart has no phone, sees the no-phone notice and no Call.
// #1308: a sheet submitted with an empty pickup place or time sends no request, names the field in the catalog's
// words and stays open.
test.describe.configure({ timeout: 600_000 })

test('TEST-LF08 the lifts section, its sheets, my lift and the chat summary on the phone', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-lf08-lifts-ui')
  try {
    const lifts = await liftsClubFor(request, club)
    const { occurrence } = lifts
    await readyToLift(request, lifts.g3.token, occurrence)
    await readyToLift(request, lifts.g1.token, occurrence)
    await setPhone(request, lifts.g3.token, '+48 600 300 400')
    await readyToLift(request, lifts.coach.token, occurrence)
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.setViewportSize({ width: 375, height: 812 })
    const liftWrites: string[] = []
    page.on('request', (sent) => {
      if (sent.method() === 'POST' && /\/api\/lifts\/(offers|requests)$/.test(new URL(sent.url()).pathname)) {
        liftWrites.push(new URL(sent.url()).pathname)
      }
    })

    // #974: with no offers the coach (no child on the roster) is invited only to offer seats, and the "nobody offers"
    // text shows once.
    await signInBrowser(page, request, club, lifts.coach.userId, lifts.coach.email)
    await page.goto(`/club/occurrences/${occurrence}`)
    const coachSection = page.getByTestId('lifts-section')
    await expect(coachSection.getByTestId('lifts-empty')).toHaveText(
      uiText('lifts.section.emptyOfferOnly', { exact: true }),
    )
    await expect(coachSection.getByText(uiText('lifts.section.noOffers'))).toHaveCount(1)
    await expect(coachSection.getByTestId('lifts-offer-open')).toBeVisible()
    await page.context().clearCookies()

    // A guardian with children on the roster keeps both actions; the "nobody offers" text shows once.
    await signInBrowser(page, request, club, lifts.g1.userId, lifts.g1.email)
    await page.goto(`/club/occurrences/${occurrence}`)
    const emptySection = page.getByTestId('lifts-section')
    await expect(emptySection.getByTestId('lifts-empty')).toHaveText(uiText('lifts.section.empty', { exact: true }))
    await expect(emptySection.getByText(uiText('lifts.section.noOffers'))).toHaveCount(1)

    const offer = await offerSeats(request, lifts.g3.token, {
      occurrenceId: occurrence,
      direction: 'to',
      seats: 4,
      pickupPlace: 'Parking przy szkole',
      pickupTime: '15:15',
    })
    expect(offer.status, JSON.stringify(offer.body)).toBe(201)

    await page.reload()
    const section = page.getByTestId('lifts-section')
    await expect(section).toBeVisible()
    await expect(page.getByTestId('lifts-free-to')).toContainText('4')
    await expect(page.getByTestId('lifts-offer')).toHaveCount(1)

    // M-P2: ask this driver for the children on the roster.
    await page.getByTestId('lifts-ask-offer').click()
    const requestSheet = page.getByTestId('lifts-request-sheet')
    await expect(requestSheet).toBeVisible()
    await expect(requestSheet.getByTestId('lifts-field-child')).toHaveCount(3)
    const place = requestSheet.getByTestId('lifts-field-place')
    await expect(place).toHaveValue('Parking przy szkole')
    await requestSheet.getByTestId('lifts-field-target').selectOption('')
    await expect(place).toHaveValue('')
    // #1308: an empty pickup place is named at the field; nothing is sent.
    await page.getByTestId('lifts-sheet-submit').click()
    await expect(requestSheet.getByTestId('lifts-field-place-error')).toHaveText(
      uiText('lifts.sheet.placeRequired', { exact: true }),
    )
    await expect(place).toHaveAttribute('aria-invalid', 'true')
    await expect(place).toBeFocused()
    await expect(requestSheet).toBeVisible()
    expect(liftWrites).toEqual([])
    await requestSheet.getByTestId('lifts-field-target').selectOption(String(offer.body?.id))
    await expect(place).toHaveValue('Parking przy szkole')
    await place.fill('Brama szkoły')
    await page.getByTestId('lifts-sheet-submit').click()
    await expect(requestSheet).toBeHidden()
    await expect(page.getByTestId('lifts-announcement')).toHaveText(uiText('lifts.flash.requested', { exact: true }))
    const ownRequest = page.locator('[data-testid="lifts-request"][data-mine="true"]')
    await expect(ownRequest.getByTestId('lifts-request-who')).toHaveText(
      /^(Ola|Ida|Tola) K\., (Ola|Ida|Tola) K\., (Ola|Ida|Tola) K\. · .*Anna Kowalska$/,
    )
    await expect(page.getByTestId('lifts-ask-offer')).toHaveCount(0)
    await expect(page.getByTestId('lifts-ask-offer-done')).toHaveText(
      uiText('lifts.section.wardsAsked', { exact: true }),
    )

    // The driver accepts; M-P3 shows the lift with the phone and a tel: link.
    const view = await sessionLifts(request, lifts.g3.token, occurrence)
    const requestId = view.body?.decisions[0]?.requestId
    const version = (await sessionLifts(request, lifts.g3.token, occurrence)).body?.openRequests.find(
      (row) => row.id === requestId,
    )?.updatedAt
    const accepted = await requestAction(request, lifts.g3.token, String(requestId), 'accept', { updatedAt: version })
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200)
    await page.reload()
    const myLift = page.getByTestId('lifts-my-lift')
    await expect(myLift).toBeVisible()
    await expect(myLift.getByTestId('lifts-counterpart')).toContainText('+48 600 300 400')
    await expect(myLift.getByTestId('lifts-call')).toHaveAttribute('href', 'tel:+48600300400')

    // M-P2: offer seats back home.
    await page.getByTestId('lifts-offer-open').click()
    const offerSheet = page.getByTestId('lifts-offer-sheet')
    await expect(offerSheet).toBeVisible()
    await offerSheet.getByTestId('lifts-field-direction').selectOption('from')
    await offerSheet.getByTestId('lifts-field-seats').fill('2')
    await offerSheet.getByTestId('lifts-field-place').fill('Boisko, wejście główne')
    // #1308: an empty pickup time is named at the field; nothing is sent and the sheet stays open.
    const writesBefore = liftWrites.length
    await page.getByTestId('lifts-sheet-submit').click()
    const timeField = offerSheet.getByTestId('lifts-field-time')
    await expect(offerSheet.getByTestId('lifts-field-time-error')).toHaveText(
      uiText('lifts.sheet.timeRequired', { exact: true }),
    )
    await expect(timeField).toHaveAttribute('aria-invalid', 'true')
    await expect(timeField).toBeFocused()
    await expect(offerSheet.getByTestId('lifts-field-place-error')).toHaveCount(0)
    await expect(offerSheet.getByTestId('lifts-sheet-problem')).toHaveCount(0)
    await expect(offerSheet).toBeVisible()
    expect(liftWrites).toHaveLength(writesBefore)
    await timeField.fill('17:30')
    await expect(offerSheet.getByTestId('lifts-field-time-error')).toHaveCount(0)
    await page.getByTestId('lifts-sheet-submit').click()
    await expect(offerSheet).toBeHidden()
    await expect(page.locator('[data-testid="lifts-offer"][data-mine="true"]')).toHaveCount(1)

    // The chat summary: drivers and seats, no children, no phones.
    await page.getByTestId('lifts-copy-summary').click()
    await expect(page.getByTestId('lifts-announcement')).toHaveText(uiText('lifts.summary.copied', { exact: true }))
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    expect(copied).toContain('Jan Nowak')
    expect(copied).toContain(`/club/occurrences/${occurrence}`)
    expect(copied).not.toMatch(/Ola|Ida|Tola|600/)

    // en and pl, light and dark, 375 px: no overflow, axe-clean.
    for (const locale of ['en', 'pl'] as const) {
      await page
        .context()
        .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
      await page.goto(`/club/occurrences/${occurrence}`)
      await expect(page.getByTestId('lifts-section')).toBeVisible()
      await expect(page.getByTestId('lifts-copy-summary')).toHaveText(
        uiText('lifts.actions.copySummary', { exact: true }),
      )
      await expectNoPageOverflow(page, 375)
      await prepareForAccessibilityScan(page)
      const violations = await scanInColorSchemes(page, testInfo, `session lifts ${locale}`, async () => {
        await expect(page.getByTestId('lifts-my-lift')).toBeVisible()
      })
      expect(violations).toEqual({})
    }

    // #976 M-P3: the driver's counterpart (G1) has no phone in the profile — a notice, no phone, no Call.
    await switchBrowserUser(page, request, club, lifts.g3.userId, lifts.g3.email)
    await page.goto(`/club/occurrences/${occurrence}`)
    const driverLift = page.getByTestId('lifts-my-lift')
    await expect(driverLift).toBeVisible()
    await expect(driverLift.getByTestId('lifts-no-phone')).toHaveText(uiText('lifts.section.noPhone', { exact: true }))
    await expect(driverLift.getByTestId('lifts-counterpart')).toHaveText('Anna Kowalska')
    await expect(driverLift.getByTestId('lifts-call')).toHaveCount(0)
  } finally {
    await club.cleanup()
  }
})
