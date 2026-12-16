import { expect, test, type Page } from '@playwright/test'
import { addDays, createActivity, weekdayOf } from '../_fixtures/activities'
import { expectNoPageOverflow, scanInColorSchemes } from '../_fixtures/axe'
import { call, createClub, uniqueSuffix } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import {
  acceptedRow,
  applicationIn,
  childApplication,
  confirmedApplication,
  createGroup,
  openApplications,
} from '../_fixtures/enrolment'
import { signedInStaff } from '../_fixtures/groups'
import { chargeOf, createFee, generateDueOn, listCharges, periodFromNow } from '../_fixtures/payments'
import { publicGet, publish } from '../_fixtures/publication'
import { uiText } from '../_fixtures/ui-text'

// TEST-CF06 (course fees spec phase 2, REQ-CF05, REQ-CF03, J-CF03 step 3, AC-CF04; #1490): Dev Academy's swim group
// "Pływanie — początkujący" (Basen) has 15 weekly sessions in a term starting next month and a course fee of 450.00 zł,
// pro rata for late joiners; the club publishes prices. The sign-up form's API carries the course on the group and its
// group choice reads "450 zł for 15 sessions, {term}" in both locales. The coordinator's quote
// (`payments.courseQuote`, read through the accept sheet's route) gives 450.00 for a start before the term, 300.00
// for a start after five sessions (10 of 15 left) and nothing once the term ended; the accept sheet shows the course
// rule instead of the monthly rule and the amount for the chosen start day, at 375 px in both locales and colour
// schemes without blocking axe findings. Accepted through the sheet on that day, the child is charged exactly the
// quoted 300.00 by the daily job's course pass. A second group, "Pływanie — średni", sells its 600.00 zł course in 3
// instalments: the form's API carries `instalmentCount: 3` and its group line adds "or in 3 instalments", while the
// one-payment course keeps today's line (REQ-CF05 phase 3 wording, #1640).
test.describe.configure({ timeout: 420_000 })

type FormGroup = {
  id: string
  courses?: {
    amount: number
    currency: string
    sessionCount: number
    startsOn: string
    endsOn: string
    instalmentCount?: number
  }[]
}

type QuoteAnswer = {
  groupId: string
  startOn: string
  quote: {
    feeId: string
    amount: number
    price: number
    charge: string
    sessionsLeft: number
    sessionsInTerm: number
    sessionCount: number
    rule: string
  } | null
}

function termText(startsOn: string, endsOn: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).formatRange(new Date(`${startsOn}T00:00:00Z`), new Date(`${endsOn}T00:00:00Z`))
}

async function setLocale(page: Page, locale: 'en' | 'pl') {
  const response = await page.request.post('/api/auth/locale', { data: { locale } })
  expect(response.ok()).toBe(true)
}

test('TEST-CF06 the sign-up form shows the course price and the accept sheet the pro rata amount', async ({
  request,
  page,
}, testInfo) => {
  const club = await createClub(request, 'test-cf06')
  try {
    const admin = club.adminToken
    const tag = uniqueSuffix()
    const clubSlug = `cf06-${tag}`
    const sectionSlug = `basen-${tag}`
    const termStart = `${periodFromNow(1)}-15`
    const termEnd = addDays(termStart, 14 * 7)
    const joined = addDays(termStart, 5 * 7)
    const pool = await createStructure(request, admin, 'sections', { name: 'Basen' })
    const lane = await createStructure(request, admin, 'places', { name: 'Tor 1', kind: 'pool', capacityGroups: 2 })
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
    const middle = await createGroup(request, admin, {
      sectionId: pool,
      name: 'Pływanie — średni',
      kind: 'class_group',
    })
    await openApplications(request, club, { clubSlug, sectionId: pool, sectionSlug, groupIds: [swim, middle] })
    await publish(request, admin, clubSlug, ['description_schedule', 'conditions', 'contact', 'prices'])
    const fee = await createFee(request, admin, {
      name: 'Pływanie — wiosna',
      groupId: swim,
      period: 'course',
      amount: 45000,
      dueDay: 1,
      sessionCount: 15,
      validFrom: termStart,
      validTo: termEnd,
    })
    await createFee(request, admin, {
      name: 'Pływanie — średni, wiosna',
      groupId: middle,
      period: 'course',
      amount: 60000,
      dueDay: 1,
      sessionCount: 15,
      validFrom: termStart,
      validTo: termEnd,
      instalments: [
        { dueOn: addDays(termStart, -1), amount: 20000 },
        { dueOn: addDays(termStart, 27), amount: 20000 },
        { dueOn: addDays(termStart, 55), amount: 20000 },
      ],
    })

    // The sign-up form's group carries the course (REQ-CF05), and the split course its instalment count (#1640).
    const form = await publicGet(request, `/api/enrolment/public/${clubSlug}/sections/${sectionSlug}/form`)
    expect(form.status, JSON.stringify(form.body)).toBe(200)
    const groups = (form.body as { groups: FormGroup[] }).groups
    expect(groups.find((group) => group.id === swim)?.courses).toEqual([
      { amount: 45000, currency: 'PLN', sessionCount: 15, startsOn: termStart, endsOn: termEnd },
    ])
    expect(groups.find((group) => group.id === middle)?.courses).toEqual([
      { amount: 60000, currency: 'PLN', sessionCount: 15, startsOn: termStart, endsOn: termEnd, instalmentCount: 3 },
    ])

    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    for (const locale of ['pl', 'en'] as const) {
      await setLocale(page, locale)
      await page.goto(`/p/${clubSlug}/sections/${sectionSlug}/apply`)
      await expect(page.getByTestId('enrolment-apply-form')).toBeVisible()
      await page.getByTestId('enrolment-kind-child').click()
      await page.getByTestId('enrolment-participantFirstName').fill('Kuba')
      await page.getByTestId('enrolment-participantLastName').fill('Wiśniewski')
      await page.getByTestId('enrolment-participantBirthDate').fill('2018-04-02')
      await page.getByTestId('enrolment-next').click()
      await expect(page.getByTestId('enrolment-step-2')).toBeVisible()
      const line = page.locator(`[data-testid="enrolment-group-option"][data-group-id="${swim}"]`)
      const course = line.getByTestId('enrolment-group-course')
      await expect(course).toContainText(uiText('enrolment.courseSessions.many', { params: { count: 15 } }))
      await expect(course).toContainText(termText(termStart, termEnd, locale))
      await expect(course).toContainText('450')
      await expect(course).not.toContainText(uiText('enrolment.courseInstalments.few'))
      const split = page
        .locator(`[data-testid="enrolment-group-option"][data-group-id="${middle}"]`)
        .getByTestId('enrolment-group-course')
      await expect(split).toContainText('600')
      await expect(split).toContainText(termText(termStart, termEnd, locale))
      await expect(split).toContainText(uiText('enrolment.courseInstalments.few', { params: { count: 3 } }))
      await expectNoPageOverflow(page, 375)
    }
    await page.context().clearCookies()

    // The quote of the accept sheet (J-CF03 step 3): full before the term, pro rata after five sessions, none after.
    await confirmedApplication(
      clubSlug,
      sectionSlug,
      childApplication(`anna-${tag}@example.test`, {
        groupId: swim,
        chooseForUs: false,
        participantFirstName: 'Kuba',
        participantLastName: 'Wiśniewski',
      }),
    )
    const kuba = await applicationIn(request, admin, 'new', 'Kuba Wiśniewski')
    const applicationId = String(kuba?.id)
    const quoteOf = (startOn: string, groupId = swim) =>
      call<QuoteAnswer>(
        request,
        'GET',
        `/api/enrolment/applications/${applicationId}/course-quote?groupId=${groupId}&startOn=${startOn}`,
        admin,
      )
    const before = await quoteOf(addDays(termStart, -3))
    expect(before.status, JSON.stringify(before.body)).toBe(200)
    expect(before.body?.quote).toMatchObject({
      feeId: fee,
      amount: 45000,
      price: 45000,
      charge: 'full',
      sessionsLeft: 15,
      sessionsInTerm: 15,
      sessionCount: 15,
      rule: 'pro_rata_sessions',
    })
    const late = await quoteOf(joined)
    expect(late.body?.quote).toMatchObject({ amount: 30000, charge: 'pro_rata', sessionsLeft: 10, sessionsInTerm: 15 })
    expect((await quoteOf(addDays(termEnd, 1))).body?.quote).toBeNull()
    const badDay = await quoteOf('15-03-2027')
    expect(badDay.status).toBe(422)
    expect((await quoteOf(joined, '00000000-0000-4000-8000-000000000000')).status).toBe(422)

    // The accept sheet on the phone: the course rule (not the monthly one) and the amount for the start day.
    const desk = await signedInStaff(request, club, { firstName: 'Ala', lastName: `Admin${tag}`, role: 'club_admin' })
    await signInBrowser(page, request, club, desk.userId, desk.email)
    const sheet = page.getByTestId('enrolment-accept-sheet')
    const openSheet = async () => {
      await expect(page.getByTestId('enrolment-application')).toBeVisible()
      await page.getByTestId('enrolment-action-accept').click()
      await expect(sheet.getByTestId('enrolment-accept-fee')).toBeVisible()
    }
    const quoteLine = sheet.getByTestId('enrolment-accept-course-quote')
    const violations: Record<string, unknown> = {}
    for (const locale of ['en', 'pl'] as const) {
      await page
        .context()
        .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
      await page.goto(`/club/applications/${applicationId}`)
      await openSheet()
      // The default start day is the group's next session: the term's first day, the full price.
      await expect(quoteLine).toHaveAttribute('data-charge', 'full')
      await expect(quoteLine).toContainText('450')
      await expect(sheet.getByTestId('enrolment-accept-course-rule')).toContainText(
        uiText('enrolment.club.accept.courseRule'),
      )
      await expect(sheet.getByTestId('enrolment-accept-fee')).not.toContainText(uiText('enrolment.club.accept.feeRule'))
      await sheet.getByTestId('enrolment-accept-start-day').fill(joined)
      await expect(quoteLine).toHaveAttribute('data-charge', 'pro_rata')
      await expect(quoteLine).toHaveAttribute('data-amount', '30000')
      await expect(quoteLine).toContainText('300')
      await expect(quoteLine).toContainText(uiText('enrolment.courseSessions.many', { params: { count: 10 } }))
      await expectNoPageOverflow(page, 375)
      Object.assign(violations, await scanInColorSchemes(page, testInfo, `accept sheet (${locale})`, openSheet))
      if (locale === 'en') {
        await sheet.getByRole('button', { name: uiText('enrolment.club.actions.cancel', { exact: true }) }).click()
        await expect(sheet).toBeHidden()
      }
    }
    expect(violations).toEqual({})

    // Accepted on that day through the sheet: the daily job's course pass charges the quoted amount.
    await sheet.getByTestId('enrolment-accept-start-day').fill(joined)
    await expect(quoteLine).toHaveAttribute('data-amount', '30000')
    await sheet.getByTestId('enrolment-accept-guardian-birth-date').fill('1988-05-01')
    await sheet.getByTestId('enrolment-accept-submit').click()
    await expect(page.getByTestId('enrolment-decision-done')).toBeVisible()
    const stored = await acceptedRow(club, applicationId)
    expect(stored.state).toBe('accepted')
    const onJoin = generateDueOn(club, joined)
    expect(onJoin.courses).toMatchObject({ created: 1, failed: 0 })
    const charges = await listCharges(request, admin, '&period=course')
    expect(chargeOf(charges, String(stored.accepted_child_person_id), fee)).toMatchObject({ amount: 30000 })
  } finally {
    await club.cleanup()
  }
})
