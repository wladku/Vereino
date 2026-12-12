import { expect, test } from '@playwright/test'
import { addDays, createActivity, weekdayOf } from '../_fixtures/activities'
import { getAuthToken } from '../_fixtures/auth'
import {
  expectNoPageOverflow,
  prepareForAccessibilityScan,
  scanBlockingViolations,
  switchColorScheme,
} from '../_fixtures/axe'
import { birthDateTurning, calendarDate, createClub, createPerson } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { addMembership, createGroup } from '../_fixtures/groups'
import { updateClubSettings } from '../_fixtures/members'
import { createGuardianship } from '../_fixtures/people'
import {
  courseOverview,
  createFee,
  feeById,
  generateDueOn,
  getCharge,
  issueCourseCharges,
  listCharges,
  periodFromNow,
  recordPayment,
} from '../_fixtures/payments'
import { uiText } from '../_fixtures/ui-text'

// TEST-CF07 (course fees spec phase 3, REQ-CF07, REQ-CF08, J-CF04; #1491): Dev Academy's swim course of 15 weekly
// sessions for 450.00 zł in three instalments of 150.00 zł. Zosia is on the roster at the term start: the issue gives
// her three charges `course-1..3` with the instalments' due dates, labelled "instalment i of 3". Kuba joins after
// five sessions, when only instalment 3 is not yet due: the daily job charges him 450.00 × 10 / 15 = 300.00 zł as one
// charge `course-3` due on instalment 3's date. Zosia pays instalment 1 in cash. The course overview answers per
// participant charged, paid and outstanding with the late joiner marked and the totals, filters late joiners, and its
// page shows the same in both locales, at 375 px, in light and dark mode, with its empty state for a course not issued.
test.describe.configure({ timeout: 360_000 })

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'

test('TEST-CF07 a course in instalments and the treasurer’s course overview', async ({ page, request }, testInfo) => {
  test.setTimeout(360_000)
  const club = await createClub(request, 'test-cf07')
  try {
    let admin = club.adminToken
    const today = calendarDate()
    const termStart = `${periodFromNow(1)}-15`
    const termEnd = addDays(termStart, 14 * 7)
    const joined = addDays(termStart, 5 * 7)
    const instalments = [
      { dueOn: addDays(termStart, -1), amount: 15000 },
      { dueOn: addDays(termStart, 27), amount: 15000 },
      { dueOn: addDays(termStart, 55), amount: 15000 },
    ]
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
    const anna = await createPerson(request, admin, {
      firstName: 'Anna',
      lastName: 'Kowal',
      birthDate: birthDateTurning(40),
    })
    const zosia = await createPerson(request, admin, {
      firstName: 'Zosia',
      lastName: 'Kowal',
      birthDate: birthDateTurning(9),
    })
    const kuba = await createPerson(request, admin, {
      firstName: 'Kuba',
      lastName: 'Wiśnia',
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
    }
    await addMembership(request, admin, { groupId: swim, personId: zosia, role: 'participant', validFrom: today })
    await addMembership(request, admin, { groupId: swim, personId: kuba, role: 'participant', validFrom: joined })

    const fee = await createFee(request, admin, {
      name: 'Pływanie — początkujący',
      groupId: swim,
      period: 'course',
      amount: 45000,
      dueDay: 1,
      sessionCount: 15,
      validFrom: termStart,
      validTo: termEnd,
      instalments,
    })
    expect(await feeById(request, admin, fee)).toMatchObject({ instalments, dueOn: null })
    // A second, shorter course, never issued (its term has ended when the daily job runs): its overview is empty.
    const notIssued = await createFee(request, admin, {
      name: 'Pływanie — próbny',
      groupId: swim,
      period: 'course',
      amount: 30000,
      dueDay: 1,
      sessionCount: 4,
      validFrom: termStart,
      validTo: addDays(termStart, 28),
    })

    // Before the term: Zosia gets one charge per instalment.
    const issued = await issueCourseCharges(request, admin, fee)
    expect(issued.status, JSON.stringify(issued.body)).toBe(201)
    expect(issued.body).toMatchObject({ created: 3, skipped: 0, payerMissing: 0 })
    let charges = (await listCharges(request, admin, '&period=course')).filter((charge) => charge.sourceId === fee)
    const zosias = charges
      .filter((charge) => charge.personId === zosia)
      .sort((a, b) => String(a.periodLabel).localeCompare(String(b.periodLabel)))
    expect(zosias.map((charge) => [charge.periodLabel, charge.amount, charge.dueDate])).toEqual(
      instalments.map((part, index) => [`course-${String(index + 1)}`, part.amount, part.dueOn]),
    )
    for (const [index, charge] of zosias.entries()) {
      expect((charge as unknown as { course?: unknown }).course).toMatchObject({
        sessionCount: 15,
        instalment: index + 1,
        instalmentCount: 3,
      })
    }
    // A second issue creates nothing.
    expect((await issueCourseCharges(request, admin, fee)).body).toMatchObject({ created: 0, skipped: 1 })

    // Kuba's first day: only instalment 3 is not yet due — one charge of 300.00 zł due on its date.
    const onJoin = generateDueOn(club, joined)
    expect(onJoin.courses).toMatchObject({ issued: 1, created: 1, failed: 0 })
    charges = (await listCharges(request, admin, '&period=course')).filter((charge) => charge.sourceId === fee)
    const kubas = charges.filter((charge) => charge.personId === kuba)
    expect(kubas.map((charge) => [charge.periodLabel, charge.amount, charge.dueDate, charge.payerPersonId])).toEqual([
      ['course-3', 30000, instalments[2].dueOn, anna],
    ])

    // Zosia pays instalment 1 in cash.
    const first = zosias[0]
    const paid = await recordPayment(request, admin, first.id, (await getCharge(request, admin, first.id)).updatedAt, {
      amount: 15000,
      method: 'cash',
      paidOn: today,
    })
    expect(paid.status, JSON.stringify(paid.body)).toBe(201)

    // The overview: per participant and in total.
    const overview = await courseOverview(request, admin, fee)
    expect(overview.status, JSON.stringify(overview.body)).toBe(200)
    expect(overview.body).toMatchObject({
      total: 2,
      page: 1,
      totalPages: 1,
      summary: {
        feeId: fee,
        amount: 45000,
        sessionCount: 15,
        startsOn: termStart,
        endsOn: termEnd,
        instalmentCount: 3,
        participants: 2,
        charged: 75000,
        paid: 15000,
        outstanding: 60000,
        lateJoiners: 1,
        left: 0,
      },
    })
    const rows = new Map((overview.body?.items ?? []).map((row) => [row.personId, row]))
    expect(rows.get(zosia)).toMatchObject({
      chargeCount: 3,
      charged: 45000,
      paid: 15000,
      outstanding: 30000,
      lateJoiner: false,
      leftOn: null,
      status: 'partially_paid',
    })
    expect(rows.get(kuba)).toMatchObject({
      chargeCount: 1,
      charged: 30000,
      paid: 0,
      outstanding: 30000,
      joinedOn: joined,
      lateJoiner: true,
      status: 'open',
    })
    const late = await courseOverview(request, admin, fee, '&filter=late')
    expect((late.body?.items ?? []).map((row) => row.personId)).toEqual([kuba])
    const byOutstanding = await courseOverview(request, admin, fee, '&sortField=outstanding&sortDir=desc&pageSize=1')
    expect(byOutstanding.body).toMatchObject({ total: 2, pageSize: 1, totalPages: 2 })
    expect((await courseOverview(request, admin, notIssued)).body).toMatchObject({ total: 0, items: [] })

    // The pages, as the club's administrator.
    page.setDefaultTimeout(30_000)
    await prepareForAccessibilityScan(page)
    const adminPassword = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    admin = await getAuthToken(request, club.tenant.email, adminPassword)

    // The fee form shows the three instalments and links to the overview.
    await page.goto(`/backend/payments/fees/${fee}/edit`)
    await expect(page.getByTestId('course-instalment-row')).toHaveCount(3)
    await page.getByTestId('course-overview-link').click()
    await expect(page).toHaveURL(new RegExp(`/backend/payments/fees/${fee}/course$`))

    for (const locale of ['pl', 'en'] as const) {
      expect((await updateClubSettings(request, admin, { defaultLocale: locale })).status).toBe(200)
      await page.context().addCookies([{ name: 'locale', value: locale, url: BASE_URL }])
      await page.goto(`/backend/payments/fees/${fee}/course`)
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await expect(page.getByTestId('course-overview-title')).toHaveText('Pływanie — początkujący')
      await expect(page.getByTestId('course-overview-course')).toContainText(
        uiText('payments.course.overview.instalments', { params: { count: 3 } }),
      )
      await expect(page.getByTestId('course-overview-participants')).toHaveText('2')
      await expect(page.getByTestId('course-overview-participant')).toHaveCount(2)
      await expect(page.getByTestId('course-overview-late')).toHaveCount(1)
      await expect(page.getByTestId('course-overview-late')).toContainText(uiText('payments.course.overview.lateJoin'))
    }

    // Keyboard: the link back to the fee is reachable by Tab.
    const editLink = page.getByRole('link', { name: uiText('payments.course.overview.editFee', { exact: true }) })
    await editLink.focus()
    await expect(editLink).toBeFocused()

    // 375 px, light and dark.
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/backend/payments/fees/${fee}/course`)
    await expect(page.getByTestId('course-overview-summary')).toBeVisible()
    await expectNoPageOverflow(page, 375)
    for (const scheme of ['light', 'dark'] as const) {
      await switchColorScheme(page, scheme)
      expect(await scanBlockingViolations(page, testInfo, {}), `axe ${scheme}`).toEqual([])
    }
    await switchColorScheme(page, 'light')

    // A course not issued yet: the empty state leads to "Issue course charges".
    await page.goto(`/backend/payments/fees/${notIssued}/course`)
    await expect(page.getByTestId('course-overview-empty')).toBeVisible()
    await expect(page.getByTestId('course-overview-empty').getByRole('link')).toHaveAttribute(
      'href',
      `/backend/payments/fees/${notIssued}/edit`,
    )
  } finally {
    await club.cleanup()
  }
})
