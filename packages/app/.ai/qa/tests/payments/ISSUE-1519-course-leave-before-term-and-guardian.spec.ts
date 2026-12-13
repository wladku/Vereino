import { expect, test, type Page } from '@playwright/test'
import { addDays, createActivity, weekdayOf } from '../_fixtures/activities'
import { getAuthToken } from '../_fixtures/auth'
import { prepareForAccessibilityScan } from '../_fixtures/axe'
import { birthDateTurning, calendarDate, createClub, createPerson, createStaff, signInAs } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { addMembership, createGroup, endMembership, roster } from '../_fixtures/groups'
import { updateClubSettings } from '../_fixtures/members'
import { createGuardianship } from '../_fixtures/people'
import {
  courseOverview,
  createFee,
  decideCourseLeave,
  getCharge,
  issueCourseCharges,
  listCharges,
  myCharges,
  myPaymentsSummary,
  periodFromNow,
  putPaymentsSettings,
  quote,
  recordPayment,
  type CourseOverviewRowItem,
} from '../_fixtures/payments'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1519 (the owner's manual QA of PR #1519, course fees spec phase 4, REQ-CF09; #1492): the swim course of 15
// weekly sessions for 450.00 zł in three instalments of 150.00 zł.
// - Blocking 1: a leave before the term starts is settled. Gosia paid instalment 1 and her membership ends three days
//   before the term under `unused_sessions`: owed 0, refund 150.00, the two unpaid instalments cancelled. Gabi does the
//   same under `none`: owed = paid 150.00, refund 0, the two unpaid instalments cancelled. The overview tags both.
// - Blocking 2: Lena paid instalment 1 and 50.00 zł of instalment 2 and leaves after 7 sessions: owed 210.00, paid
//   200.00, a settlement of 10.00, instalment 3 cancelled. Once confirmed, the kept instalment 2 is neither payable for
//   her guardian Kasia nor in her Today total, and a checkout of it answers 409 `charge_not_open`; only the 10.00 zł
//   settlement is to pay. The overview row adds up (note 3): charged 210.00 = paid 200.00 + outstanding 10.00.
// - Note 4: the settlement charge is named a settlement on Kasia's list. Note 2: a waived card says nothing is
//   cancelled or charged. Note 5: the card's cancel line has its plural form.
test.describe.configure({ timeout: 360_000 })

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'

function card(page: Page, chargeId: string) {
  return page.locator(`[data-testid="club-charge"][data-charge-id="${chargeId}"]`)
}

test('ISSUE-1519 a leave before the term is settled and a kept instalment is no longer payable', async ({
  page,
  request,
}) => {
  test.setTimeout(360_000)
  const club = await createClub(request, 'issue-1519')
  try {
    const admin = club.adminToken
    const today = calendarDate()
    const termStart = `${periodFromNow(1)}-15`
    const termEnd = addDays(termStart, 14 * 7)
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
      lastName: 'Buk',
      birthDate: birthDateTurning(40),
    })
    const kasia = await createStaff(request, club, {
      firstName: 'Kasia',
      lastName: 'Nowak',
      birthDate: birthDateTurning(38),
    })
    club.extraUserIds.push(kasia.userId)
    const children = {
      gosia: await createPerson(request, admin, {
        firstName: 'Gosia',
        lastName: 'Buk',
        birthDate: birthDateTurning(9),
      }),
      gabi: await createPerson(request, admin, { firstName: 'Gabi', lastName: 'Buk', birthDate: birthDateTurning(8) }),
      lena: await createPerson(request, admin, {
        firstName: 'Lena',
        lastName: 'Nowak',
        birthDate: birthDateTurning(9),
      }),
    }
    const memberships: Record<string, string> = {}
    for (const [name, ward] of Object.entries(children)) {
      await createGuardianship(request, admin, {
        guardianPersonId: name === 'lena' ? kasia.personId : anna,
        wardPersonId: ward,
        relation: 'parent',
        isPrimaryPayer: true,
        validFrom: today,
      })
      memberships[name] = await addMembership(request, admin, {
        groupId: swim,
        personId: ward,
        role: 'participant',
        validFrom: today,
      })
    }
    expect((await putPaymentsSettings(request, admin, { courseLeaveRule: 'unused_sessions' })).status).toBe(200)
    const fee = await createFee(request, admin, {
      name: 'Pływanie — początkujący',
      groupId: swim,
      period: 'course',
      amount: 45000,
      dueDay: 1,
      sessionCount: 15,
      validFrom: termStart,
      validTo: termEnd,
      instalments: [
        { dueOn: addDays(termStart, -1), amount: 15000 },
        { dueOn: addDays(termStart, 27), amount: 15000 },
        { dueOn: addDays(termStart, 55), amount: 15000 },
      ],
    })
    const issued = await issueCourseCharges(request, admin, fee)
    expect(issued.status, JSON.stringify(issued.body)).toBe(201)
    expect(issued.body).toMatchObject({ created: 9 })
    const chargesOf = async (personId: string) =>
      (await listCharges(request, admin, '&period=course'))
        .filter((charge) => charge.sourceId === fee && charge.personId === personId)
        .sort((a, b) => String(a.periodLabel).localeCompare(String(b.periodLabel)))
    const pay = async (chargeId: string, amount: number) => {
      const paid = await recordPayment(
        request,
        admin,
        chargeId,
        (await getCharge(request, admin, chargeId)).updatedAt,
        {
          amount,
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
    const end = async (name: keyof typeof children, validTo: string) => {
      const lock = (await roster(request, admin, swim)).items.find((item) => item.id === memberships[name])?.updatedAt
      const ended = await endMembership(request, admin, memberships[name], lock, validTo)
      expect(ended.status, JSON.stringify(ended.body)).toBe(200)
    }
    const gosias = await chargesOf(children.gosia)
    const gabis = await chargesOf(children.gabi)
    const lenas = await chargesOf(children.lena)
    await pay(gosias[0].id, 15000)
    await pay(gabis[0].id, 15000)
    await pay(lenas[0].id, 15000)
    await pay(lenas[1].id, 5000)

    // Blocking 1, `unused_sessions`: Gosia leaves three days before the term.
    const beforeTerm = addDays(termStart, -3)
    await end('gosia', beforeTerm)
    await expect
      .poll(async () => (await rowsOf()).get(children.gosia)?.leave?.status ?? null, { timeout: 60_000 })
      .toBe('proposed')
    const gosiaRow = (await rowsOf()).get(children.gosia)
    expect(gosiaRow).toMatchObject({ leftOn: beforeTerm })
    expect(gosiaRow?.leave).toMatchObject({
      leftOn: beforeTerm,
      usedSessions: 0,
      chargedAmount: 45000,
      paidAmount: 15000,
      owedAmount: 0,
      refundAmount: 15000,
      settlementAmount: 0,
      cancelCount: 2,
    })

    // Blocking 1, `none`: Gabi leaves before the term too; she keeps what was paid and the unpaid charges are cancelled.
    expect((await putPaymentsSettings(request, admin, { courseLeaveRule: 'none' })).status).toBe(200)
    await end('gabi', beforeTerm)
    await expect
      .poll(async () => (await rowsOf()).get(children.gabi)?.leave?.status ?? null, { timeout: 60_000 })
      .toBe('proposed')
    const gabiLeave = (await rowsOf()).get(children.gabi)?.leave
    expect(gabiLeave).toMatchObject({ owedAmount: 15000, paidAmount: 15000, refundAmount: 0, cancelCount: 2 })
    const gabiConfirmed = await decideCourseLeave(request, admin, String(gabiLeave?.id), 'confirm', {
      updatedAt: String(gabiLeave?.updatedAt),
    })
    expect(gabiConfirmed.status, JSON.stringify(gabiConfirmed.body)).toBe(200)
    expect([...(gabiConfirmed.body?.cancelledChargeIds ?? [])].sort()).toEqual([gabis[1].id, gabis[2].id].sort())

    // Blocking 2: Lena leaves after 7 sessions; the settlement keeps her partly paid instalment 2.
    expect((await putPaymentsSettings(request, admin, { courseLeaveRule: 'unused_sessions' })).status).toBe(200)
    await end('lena', addDays(termStart, 6 * 7))
    await expect
      .poll(async () => (await rowsOf()).get(children.lena)?.leave?.status ?? null, { timeout: 60_000 })
      .toBe('proposed')
    const lenaLeave = (await rowsOf()).get(children.lena)?.leave
    expect(lenaLeave).toMatchObject({
      usedSessions: 7,
      owedAmount: 21000,
      paidAmount: 20000,
      settlementAmount: 1000,
      cancelCount: 1,
    })
    const lenaConfirmed = await decideCourseLeave(request, admin, String(lenaLeave?.id), 'confirm', {
      updatedAt: String(lenaLeave?.updatedAt),
    })
    expect(lenaConfirmed.status, JSON.stringify(lenaConfirmed.body)).toBe(200)
    const settlementId = String(lenaConfirmed.body?.settlementChargeId)
    expect((await getCharge(request, admin, lenas[1].id)).status).toBe('partially_paid')
    // Note 3: the row adds up.
    expect((await rowsOf()).get(children.lena)).toMatchObject({ charged: 21000, paid: 20000, outstanding: 1000 })

    const kasiaToken = await signInAs(request, club, kasia.userId, kasia.email)
    const mine = await myCharges(request, kasiaToken)
    expect(mine.status, JSON.stringify(mine.body)).toBe(200)
    const listed = new Map((mine.body?.items ?? []).map((item) => [item.id, item as Record<string, unknown>]))
    expect(listed.get(lenas[1].id)).toMatchObject({ payable: false, settledByLeave: true, overdue: false })
    expect(listed.get(settlementId)).toMatchObject({
      payable: true,
      settledByLeave: false,
      remaining: 1000,
      course: { settlement: true },
    })
    const summary = await myPaymentsSummary(request, kasiaToken)
    expect(summary.body).toMatchObject({ state: 'due', openTotal: 1000, openCount: 1 })
    const refused = await quote(request, kasiaToken, [lenas[1].id])
    expect(refused.status, JSON.stringify(refused.body)).toBe(409)
    expect(refused.body?.code).toBe('charge_not_open')

    // The guardian's page lists only the settlement, named a settlement (note 4).
    page.setDefaultTimeout(30_000)
    await prepareForAccessibilityScan(page)
    const kasiaPassword = await signInBrowser(page, request, club, kasia.userId, kasia.email)
    expect(kasiaPassword).toBeTruthy()
    for (const locale of ['pl', 'en'] as const) {
      expect((await updateClubSettings(request, admin, { defaultLocale: locale })).status).toBe(200)
      await page.context().addCookies([{ name: 'locale', value: locale, url: BASE_URL }])
      await page.goto('/club/payments')
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await expect(card(page, settlementId)).toContainText(uiText('payments.course.settlementLabel'))
      await expect(card(page, lenas[1].id)).toHaveCount(0)
    }

    // The treasurer's page: Gosia's proposal cancels 2 charges in the plural form (note 5); Gosia waived says nothing
    // is cancelled or charged (note 2).
    await page.context().clearCookies()
    // Signing in ends the admin's API token: take a fresh one (lesson `sign-in-browser-ends-the-api-token`).
    const adminPassword = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    const freshAdmin = await getAuthToken(request, club.tenant.email, adminPassword)
    await page.context().addCookies([{ name: 'locale', value: 'en', url: BASE_URL }])
    await page.goto(`/backend/payments/fees/${fee}/course`)
    const gosiaPanel = page.locator(`[data-testid="course-settlement"][data-person-id="${children.gosia}"]`)
    await expect(gosiaPanel).toContainText(uiText('payments.course.settlement.cancels.other', { params: { count: 2 } }))
    // The overview reloads its data once after the first paint: let it settle before opening the dialog.
    await page.waitForLoadState('networkidle')
    await gosiaPanel.getByTestId('course-settlement-waive').click()
    await expect(page.getByTestId('course-settlement-dialog')).toBeVisible()
    await page.getByTestId('course-settlement-reason').fill('Rodzina zostaje w klubie')
    await page.getByTestId('course-settlement-submit').click()
    await expect(gosiaPanel).toHaveAttribute('data-status', 'waived')
    await expect(gosiaPanel.getByTestId('course-settlement-waived')).toBeVisible()
    await expect(gosiaPanel).not.toContainText(uiText('payments.course.settlement.cancels.other'))
    expect((await getCharge(request, freshAdmin, gosias[1].id)).status).toBe('open')
  } finally {
    await club.cleanup()
  }
})
