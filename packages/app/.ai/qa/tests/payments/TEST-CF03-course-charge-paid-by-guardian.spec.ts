import { expect, test, type Page } from '@playwright/test'
import { addDays, createActivity, weekdayOf } from '../_fixtures/activities'
import { getAuthToken } from '../_fixtures/auth'
import {
  expectNoPageOverflow,
  prepareForAccessibilityScan,
  scanBlockingViolations,
  switchColorScheme,
} from '../_fixtures/axe'
import { birthDateTurning, calendarDate, createAccount, createClub, createPerson, type Club } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { addMembership, createGroup } from '../_fixtures/groups'
import { updateClubSettings } from '../_fixtures/members'
import { uniqueAddress } from '../_fixtures/messaging'
import { createGuardianship } from '../_fixtures/people'
import {
  chargeOf,
  createFee,
  gatewayWebhook,
  getCharge,
  issueCourseCharges,
  listCharges,
  myCharges,
  periodFromNow,
  recordPayment,
} from '../_fixtures/payments'
import { uiText } from '../_fixtures/ui-text'

// TEST-CF03 (course fees spec phase 1, REQ-CF04, J-CF02; #1489): Anna, the primary payer of Zosia and Kuba, sees their
// course charges on `/club/payments` with the course's sessions and term, at 375 px in both locales and both colour
// schemes. Zosia's charge is paid in cash in two parts (partially paid, then paid); Kuba's is paid online through the
// test gateway from the same page.
test.describe.configure({ timeout: 420_000 })

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'

function card(page: Page, chargeId: string) {
  return page.locator(`[data-testid="club-charge"][data-charge-id="${chargeId}"]`)
}

function termText(startsOn: string, endsOn: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).formatRange(new Date(`${startsOn}T00:00:00Z`), new Date(`${endsOn}T00:00:00Z`))
}

async function account(request: Parameters<typeof createAccount>[0], club: Club, personId: string, email: string) {
  const created = await createAccount(request, club.adminToken, personId, email)
  expect(created.status, JSON.stringify(created.body)).toBe(201)
  const userId = String(created.body?.userId)
  club.extraUserIds.push(userId)
  return userId
}

test('TEST-CF03 a guardian sees a course charge with its term and pays it in cash or online', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-cf03')
  try {
    const admin = club.adminToken
    const today = calendarDate()
    const termStart = `${periodFromNow(1)}-15`
    const termEnd = addDays(termStart, 98)
    const pool = await createStructure(request, admin, 'sections', { name: 'Basen' })
    const lane = await createStructure(request, admin, 'places', { name: 'Tor 1', kind: 'pool', capacityGroups: 1 })
    const swim = await createGroup(request, admin, {
      sectionId: pool,
      name: 'Pływanie — początkujący',
      kind: 'class_group',
    })
    await createActivity(request, admin, {
      groupId: swim,
      name: 'Pływanie — początkujący',
      type: 'training',
      placeId: lane,
      recurrenceRule: `FREQ=WEEKLY;BYDAY=${weekdayOf(termStart)}`,
      startsOn: termStart,
      endsOn: termEnd,
      startTime: '16:00',
      endTime: '17:00',
    })
    const annaEmail = uniqueAddress('anna-cf03')
    const anna = await createPerson(request, admin, {
      firstName: 'Anna',
      lastName: 'Kowal',
      birthDate: birthDateTurning(38),
      email: annaEmail,
    })
    const zosia = await createPerson(request, admin, {
      firstName: 'Zosia',
      lastName: 'Kowal',
      birthDate: birthDateTurning(9),
    })
    const kuba = await createPerson(request, admin, {
      firstName: 'Kuba',
      lastName: 'Kowal',
      birthDate: birthDateTurning(7),
    })
    for (const ward of [zosia, kuba]) {
      await createGuardianship(request, admin, {
        guardianPersonId: anna,
        wardPersonId: ward,
        relation: 'parent',
        isPrimaryPayer: true,
        validFrom: today,
      })
      await addMembership(request, admin, { groupId: swim, personId: ward, role: 'participant', validFrom: today })
    }
    const annaUserId = await account(request, club, anna, annaEmail)
    const fee = await createFee(request, admin, {
      name: 'Pływanie — początkujący',
      groupId: swim,
      period: 'course',
      amount: 45000,
      dueDay: 1,
      sessionCount: 15,
      validFrom: termStart,
      validTo: termEnd,
    })
    expect((await issueCourseCharges(request, admin, fee)).body).toMatchObject({ created: 2, payerMissing: 0 })
    const charges = await listCharges(request, admin, '&period=course')
    const zosiaCharge = chargeOf(charges, zosia, fee)
    const kubaCharge = chargeOf(charges, kuba, fee)

    // Zosia's course: 150.00 zł in cash first — partially paid.
    const cash = async (amount: number) => {
      const paid = await recordPayment(
        request,
        admin,
        zosiaCharge.id,
        (await getCharge(request, admin, zosiaCharge.id)).updatedAt,
        {
          amount,
          method: 'cash',
          paidOn: today,
        },
      )
      expect(paid.status, JSON.stringify(paid.body)).toBe(201)
    }
    await cash(15000)
    expect(await getCharge(request, admin, zosiaCharge.id)).toMatchObject({
      status: 'partially_paid',
      remaining: 30000,
    })

    page.setDefaultTimeout(30_000)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    const annaPassword = await signInBrowser(page, request, club, annaUserId, annaEmail)
    const annaToken = await getAuthToken(request, annaEmail, annaPassword)
    const mine = await myCharges(request, annaToken)
    expect(mine.status, JSON.stringify(mine.body)).toBe(200)
    const listed = new Map((mine.body?.items ?? []).map((item) => [item.id, item as Record<string, unknown>]))
    expect(listed.get(kubaCharge.id)).toMatchObject({
      periodLabel: 'course',
      course: { feeName: 'Pływanie — początkujący', sessionCount: 15, startsOn: termStart, endsOn: termEnd },
    })

    // The cards: the course's sessions and term, in both locales.
    for (const locale of ['pl', 'en'] as const) {
      expect((await updateClubSettings(request, admin, { defaultLocale: locale })).status).toBe(200)
      await page.context().addCookies([{ name: 'locale', value: locale, url: BASE_URL }])
      await page.goto('/club/payments')
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      for (const chargeId of [zosiaCharge.id, kubaCharge.id]) {
        await expect(card(page, chargeId)).toContainText(
          uiText('payments.course.sessions.many', { params: { count: 15 } }),
        )
        await expect(card(page, chargeId)).toContainText(termText(termStart, termEnd, locale))
      }
    }
    await expectNoPageOverflow(page, 375)
    for (const scheme of ['light', 'dark'] as const) {
      await switchColorScheme(page, scheme)
      expect(await scanBlockingViolations(page, testInfo, {}), `axe ${scheme}`).toEqual([])
    }
    await switchColorScheme(page, 'light')

    // Kuba's course online, from the same page.
    await page.goto(`/club/payments?pay=${kubaCharge.id}`)
    await expect(card(page, kubaCharge.id).getByRole('checkbox')).toBeChecked()
    await expect(card(page, zosiaCharge.id).getByRole('checkbox')).not.toBeChecked()
    const started = page.waitForResponse(
      (response) => response.url().endsWith('/api/payments/checkout') && response.request().method() === 'POST',
    )
    await page.getByTestId('club-payments-pay').click()
    const body = (await (await started).json()) as {
      amount?: number
      total?: number
      clientSession?: { payload?: { sessionId?: string } }
    }
    expect(body.amount).toBe(45000)
    await expect(page.getByTestId('test-gateway-form')).toBeVisible()
    await page.getByTestId('test-gateway-form').getByRole('button').click()
    await expect(page).toHaveURL(/\/club\/payments\/return\?checkout=/)
    await gatewayWebhook(request, {
      sessionId: String(body.clientSession?.payload?.sessionId),
      status: 'captured',
      amountReceived: Number(body.total ?? body.amount) / 100,
    })
    await expect
      .poll(async () => (await getCharge(request, admin, kubaCharge.id)).status, { timeout: 25_000 })
      .toBe('paid')

    // The rest of Zosia's course in cash: paid.
    await cash(30000)
    expect(await getCharge(request, admin, zosiaCharge.id)).toMatchObject({ status: 'paid', remaining: 0 })
  } finally {
    await club.cleanup()
  }
})
