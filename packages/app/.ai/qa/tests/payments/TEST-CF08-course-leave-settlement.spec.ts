import { expect, test } from '@playwright/test'
import { undoByToken } from '@open-mercato/core/helpers/integration/undoHarness'
import { addDays, createActivity, weekdayOf } from '../_fixtures/activities'
import { getAuthToken } from '../_fixtures/auth'
import {
  expectNoPageOverflow,
  prepareForAccessibilityScan,
  scanBlockingViolations,
  switchColorScheme,
} from '../_fixtures/axe'
import { birthDateTurning, calendarDate, call, createClub, createPerson } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { addMembership, createGroup, endMembership, roster } from '../_fixtures/groups'
import { updateClubSettings } from '../_fixtures/members'
import { actionLogEntries, createGuardianship } from '../_fixtures/people'
import {
  courseOverview,
  createFee,
  decideCourseLeave,
  generateDueOn,
  getCharge,
  issueCourseCharges,
  listCharges,
  periodFromNow,
  putPaymentsSettings,
  recordPayment,
  type CourseOverviewRowItem,
} from '../_fixtures/payments'
import { uiText } from '../_fixtures/ui-text'

// TEST-CF08 (course fees spec phase 4, REQ-CF09, J-CF05; #1492): Dev Academy's swim course of 15 weekly sessions for
// 450.00 zł in three instalments of 150.00 zł, with the club's leave rule "settle by the unused sessions".
// - Zosia (on the roster from the term start) paid instalments 1 and 2 and leaves after 7 sessions: the subscriber on
//   the membership's end proposes owed 450.00 × 7 / 15 = 210.00 zł, a refund of 90.00 zł and cancelling instalment 3.
//   A confirmation with another version answers 409 `course_leave_stale`; an edited refund above what was paid or
//   without a reason is refused (422). Confirmed: instalment 3 is cancelled and 90.00 zł is "to refund".
// - Kuba joins after 5 sessions (charged 300.00 zł on a basis of 10 sessions) and his membership ends after 4 of them:
//   the daily job charges him and proposes owed 120.00 zł; confirmed, his charge is cancelled and one
//   `course-settlement` charge of 120.00 zł is issued. The audit-log undo restores his charge, cancels the settlement
//   charge and brings the proposal back; the treasurer then waives it on the page.
// - With the rule "no refund", Ola leaving mid-course gets no proposal; the overview still marks her as left.
// The page shows the settlements in both locales, at 375 px, in light and dark mode.
test.describe.configure({ timeout: 420_000 })

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'

test('TEST-CF08 leaving mid-course: the settlement proposal, the treasurer’s confirmation, undo and waiver', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(420_000)
  const club = await createClub(request, 'test-cf08')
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
    const ola = await createPerson(request, admin, {
      firstName: 'Ola',
      lastName: 'Lis',
      birthDate: birthDateTurning(8),
    })
    for (const ward of [zosia, kuba, ola]) {
      await createGuardianship(request, admin, {
        guardianPersonId: anna,
        wardPersonId: ward,
        relation: 'parent',
        isPrimaryPayer: true,
        validFrom: today,
      })
    }
    const zosiaMembership = await addMembership(request, admin, {
      groupId: swim,
      personId: zosia,
      role: 'participant',
      validFrom: today,
    })
    const olaMembership = await addMembership(request, admin, {
      groupId: swim,
      personId: ola,
      role: 'participant',
      validFrom: today,
    })
    // Kuba's membership is entered with its end: sessions of weeks 5–8 of the term, 4 of the 10 left when he joins.
    await addMembership(request, admin, {
      groupId: swim,
      personId: kuba,
      role: 'participant',
      validFrom: joined,
      validTo: addDays(joined, 3 * 7),
    })

    const settings = await putPaymentsSettings(request, admin, { courseLeaveRule: 'unused_sessions' })
    expect(settings.status, JSON.stringify(settings.body)).toBe(200)
    expect(settings.body).toMatchObject({ courseLeaveRule: 'unused_sessions' })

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
    const issued = await issueCourseCharges(request, admin, fee)
    expect(issued.status, JSON.stringify(issued.body)).toBe(201)
    expect(issued.body).toMatchObject({ created: 6 })
    const courseCharges = async () =>
      (await listCharges(request, admin, '&period=course')).filter((charge) => charge.sourceId === fee)
    const zosias = (await courseCharges())
      .filter((charge) => charge.personId === zosia)
      .sort((a, b) => String(a.periodLabel).localeCompare(String(b.periodLabel)))
    for (const instalment of zosias.slice(0, 2)) {
      const paid = await recordPayment(
        request,
        admin,
        instalment.id,
        (await getCharge(request, admin, instalment.id)).updatedAt,
        {
          amount: 15000,
          method: 'cash',
          paidOn: today,
        },
      )
      expect(paid.status, JSON.stringify(paid.body)).toBe(201)
    }

    const rowsOf = async (): Promise<Map<string, CourseOverviewRowItem>> => {
      const overview = await courseOverview(request, admin, fee)
      expect(overview.status, JSON.stringify(overview.body)).toBe(200)
      return new Map((overview.body?.items ?? []).map((row) => [row.personId, row]))
    }

    // Zosia leaves after 7 sessions: the membership event proposes her settlement.
    const zosiaLeftOn = addDays(termStart, 6 * 7)
    const zosiaLock = (await roster(request, admin, swim)).items.find((item) => item.id === zosiaMembership)?.updatedAt
    const ended = await endMembership(request, admin, zosiaMembership, zosiaLock, zosiaLeftOn)
    expect(ended.status, JSON.stringify(ended.body)).toBe(200)
    await expect
      .poll(async () => (await rowsOf()).get(zosia)?.leave?.status ?? null, { timeout: 60_000 })
      .toBe('proposed')
    const zosiaLeave = (await rowsOf()).get(zosia)?.leave
    expect(zosiaLeave).toMatchObject({
      leftOn: zosiaLeftOn,
      usedSessions: 7,
      basisSessions: 15,
      chargedAmount: 45000,
      paidAmount: 30000,
      owedAmount: 21000,
      refundAmount: 9000,
      settlementAmount: 0,
      cancelCount: 1,
    })

    // Kuba's first day: the daily job charges him and, in the same run, proposes his settlement.
    const onJoin = generateDueOn(club, joined)
    expect(onJoin.courses).toMatchObject({ created: 1, failed: 0 })
    expect(onJoin.leaves).toMatchObject({ proposed: 1, failed: 0 })
    const kubaRow = (await rowsOf()).get(kuba)
    expect(kubaRow?.leave).toMatchObject({
      usedSessions: 4,
      basisSessions: 10,
      chargedAmount: 30000,
      paidAmount: 0,
      owedAmount: 12000,
      refundAmount: 0,
      settlementAmount: 12000,
      cancelCount: 1,
      status: 'proposed',
    })
    // A second run changes nothing.
    expect(generateDueOn(club, joined).leaves).toMatchObject({ proposed: 0, refreshed: 0, superseded: 0 })

    // Refusals: another version, a refund above what was paid, an edited refund without a reason.
    const leaveId = String(zosiaLeave?.id)
    const stale = await decideCourseLeave(request, admin, leaveId, 'confirm', { updatedAt: '2020-01-01T00:00:00.000Z' })
    expect(stale.status, JSON.stringify(stale.body)).toBe(409)
    expect(stale.body?.code).toBe('course_leave_stale')
    const updatedAt = String(zosiaLeave?.updatedAt)
    const tooMuch = await decideCourseLeave(request, admin, leaveId, 'confirm', {
      updatedAt,
      refundAmount: 30001,
      reason: 'Agreed with the parents',
    })
    expect(tooMuch.status, JSON.stringify(tooMuch.body)).toBe(422)
    expect(tooMuch.body?.code).toBe('course_leave_refund_exceeds_paid')
    const noReason = await decideCourseLeave(request, admin, leaveId, 'confirm', { updatedAt, refundAmount: 5000 })
    expect(noReason.status, JSON.stringify(noReason.body)).toBe(422)
    expect(noReason.body?.code).toBe('course_leave_reason_required')

    // Zosia confirmed: instalment 3 is cancelled and 90.00 zł is to refund.
    const confirmed = await decideCourseLeave(request, admin, leaveId, 'confirm', { updatedAt })
    expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200)
    expect(confirmed.body).toMatchObject({ status: 'confirmed', refundAmount: 9000, settlementChargeId: null })
    expect(confirmed.body?.cancelledChargeIds).toEqual([zosias[2].id])
    expect((await getCharge(request, admin, zosias[2].id)).status).toBe('cancelled')
    const zosiaAfter = (await rowsOf()).get(zosia)
    expect(zosiaAfter).toMatchObject({ outstanding: 0, leave: { status: 'confirmed', refundOutstanding: 9000 } })
    const toRefund = await call<{ items?: { id: string }[] }>(
      request,
      'GET',
      '/api/payments/charges?pageSize=100&toRefund=1',
      admin,
    )
    expect(toRefund.status).toBe(200)
    expect((toRefund.body?.items ?? []).map((item) => item.id).sort()).toEqual([zosias[0].id, zosias[1].id].sort())

    // Kuba confirmed: his charge is cancelled and a settlement charge of 120.00 zł is issued.
    const kubaLeave = kubaRow?.leave
    const kubaConfirmed = await decideCourseLeave(request, admin, String(kubaLeave?.id), 'confirm', {
      updatedAt: String(kubaLeave?.updatedAt),
    })
    expect(kubaConfirmed.status, JSON.stringify(kubaConfirmed.body)).toBe(200)
    const settlementId = String(kubaConfirmed.body?.settlementChargeId)
    expect(await getCharge(request, admin, settlementId)).toMatchObject({
      periodLabel: 'course-settlement',
      amount: 12000,
      personId: kuba,
      payerPersonId: anna,
      status: 'open',
      dueDate: addDays(today, 14),
    })
    const kubaCharge = (await courseCharges()).find(
      (charge) => charge.personId === kuba && charge.periodLabel === 'course-3',
    )
    expect(kubaCharge?.status).toBe('cancelled')

    // The audit-log undo brings Kuba's proposal back.
    const confirmLog = (await actionLogEntries(request, admin, String(kubaLeave?.id))).find(
      (entry) => entry.commandId === 'payments.course_leaves.confirm',
    )
    expect(confirmLog?.undoToken, JSON.stringify(confirmLog)).toBeTruthy()
    const undone = await undoByToken(request, admin, String(confirmLog?.undoToken))
    expect(undone.status(), await undone.text()).toBe(200)
    expect((await getCharge(request, admin, settlementId)).status).toBe('cancelled')
    expect((await getCharge(request, admin, String(kubaCharge?.id))).status).toBe('open')
    expect((await rowsOf()).get(kuba)?.leave).toMatchObject({ status: 'proposed', settlementAmount: 12000 })

    // With the rule "no refund", Ola leaving mid-course gets no proposal; she is still marked as left.
    expect((await putPaymentsSettings(request, admin, { courseLeaveRule: 'none' })).status).toBe(200)
    const olaLeftOn = addDays(termStart, 4 * 7)
    const olaLock = (await roster(request, admin, swim)).items.find((item) => item.id === olaMembership)?.updatedAt
    expect((await endMembership(request, admin, olaMembership, olaLock, olaLeftOn)).status).toBe(200)
    expect(generateDueOn(club, today).leaves).toMatchObject({ proposed: 0, failed: 0 })
    expect((await rowsOf()).get(ola)).toMatchObject({ leftOn: olaLeftOn, leave: null })

    // The page, as the club's administrator: the settlements in both locales; Kuba's is waived from it.
    page.setDefaultTimeout(30_000)
    await prepareForAccessibilityScan(page)
    const adminPassword = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    admin = await getAuthToken(request, club.tenant.email, adminPassword)
    for (const locale of ['pl', 'en'] as const) {
      expect((await updateClubSettings(request, admin, { defaultLocale: locale })).status).toBe(200)
      await page.context().addCookies([{ name: 'locale', value: locale, url: BASE_URL }])
      await page.goto(`/backend/payments/fees/${fee}/course`)
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await expect(page.getByTestId('course-settlement')).toHaveCount(2)
      const zosiaPanel = page.locator(`[data-testid="course-settlement"][data-person-id="${zosia}"]`)
      await expect(zosiaPanel).toHaveAttribute('data-status', 'confirmed')
      await expect(zosiaPanel.getByTestId('course-settlement-to-refund')).toBeVisible()
      await expect(page.getByTestId('course-overview-to-refund')).toBeVisible()
      await expect(page.getByTestId('course-overview-settlement')).toHaveCount(1)
    }

    const kubaPanel = page.locator(`[data-testid="course-settlement"][data-person-id="${kuba}"]`)
    await expect(kubaPanel).toHaveAttribute('data-status', 'proposed')
    await expect(
      page.getByRole('region', {
        name: uiText('payments.course.settlement.title', { params: { name: 'Kuba Wiśnia' } }),
      }),
    ).toBeVisible()
    await kubaPanel.getByTestId('course-settlement-waive').click()
    await expect(page.getByTestId('course-settlement-dialog')).toBeVisible()
    await page.getByTestId('course-settlement-reason').fill('Rodzina przeprowadziła się')
    await page.getByTestId('course-settlement-submit').click()
    await expect(kubaPanel).toHaveAttribute('data-status', 'waived')
    await expect(kubaPanel.getByTestId('course-settlement-waive')).toHaveCount(0)
    await expect(page.getByTestId('course-settlement-dialog')).toHaveCount(0)

    // 375 px, light and dark.
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/backend/payments/fees/${fee}/course`)
    await expect(page.getByTestId('course-settlements')).toBeVisible()
    await expectNoPageOverflow(page, 375)
    for (const scheme of ['light', 'dark'] as const) {
      await switchColorScheme(page, scheme)
      expect(await scanBlockingViolations(page, testInfo, {}), `axe ${scheme}`).toEqual([])
    }
    await switchColorScheme(page, 'light')

    // The settings page shows the rule.
    await page.goto('/backend/payments/settings')
    await expect(page.locator('[data-crud-field-id="courseLeaveRule"]')).toContainText(
      uiText('payments.settings.courseLeaveRule.none'),
    )
  } finally {
    await club.cleanup()
  }
})
