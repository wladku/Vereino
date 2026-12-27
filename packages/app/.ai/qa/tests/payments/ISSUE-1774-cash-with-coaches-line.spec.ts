import { expect, test, type Page } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { expectNoPageOverflow } from '../_fixtures/axe'
import { birthDateTurning, calendarDate, call, createClub, createPerson } from '../_fixtures/club'
import { create as createStructure, signInBrowser, switchBrowserUser } from '../_fixtures/club-structure'
import { addMembership, createGroup, signedInStaff } from '../_fixtures/groups'
import { setUserFeatures } from '../_fixtures/members'
import { createGuardianship } from '../_fixtures/people'
import { chargeOf, createFee, generate, listCharges, periodFromNow, type CodedBody } from '../_fixtures/payments'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1774 (E57-S01, mockup B-01 `kitDashboardWidget`): the "Order campaigns" dashboard widget shows "Cash with
// coaches: {total} — settle" while collectors hold cash no handover settled, linking to B-33 (the D-042 flow).
// - Before any cash the line is absent (the custody read answers 0).
// - Coach Rafał takes PLN 200 + 135 in cash: the administrator sees "Cash with coaches: 335 zł — settle" in both
//   locales, at 375 px without overflow, and "settle" opens `/backend/payments/cash-custody` with Rafał listed.
// - A club administrator with `payments.orders.manage` but without `payments.cash.settle` sees the widget without the
//   line and makes no custody read at all.
test.describe.configure({ timeout: 300_000 })

async function setLocale(page: Page, locale: 'en' | 'pl') {
  const response = await page.request.post('/api/auth/locale', { data: { locale } })
  expect(response.ok()).toBe(true)
}

test('ISSUE-1774 order campaigns widget: "Cash with coaches: X — settle" for the settling roles only', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-1774')
  try {
    const admin = club.adminToken
    const today = calendarDate()
    const since = calendarDate(-60)
    const academy = await createStructure(request, admin, 'sections', { name: 'KS Victoria Akademia' })
    const zaki = await createGroup(request, admin, { sectionId: academy, name: 'Żaki', kind: 'team' })
    const parent = await createPerson(request, admin, {
      firstName: 'Ewa',
      lastName: 'Nowak',
      birthDate: birthDateTurning(40),
    })
    const children: string[] = []
    for (const firstName of ['Ola', 'Ela']) {
      const child = await createPerson(request, admin, { firstName, lastName: 'Nowak', birthDate: birthDateTurning(9) })
      await createGuardianship(request, admin, {
        guardianPersonId: parent,
        wardPersonId: child,
        relation: 'parent',
        isPrimaryPayer: true,
        validFrom: since,
      })
      await addMembership(request, admin, { groupId: zaki, personId: child, role: 'participant', validFrom: since })
      children.push(child)
    }
    const fee = await createFee(request, admin, {
      name: 'Żaki',
      groupId: zaki,
      period: 'monthly',
      amount: 20000,
      dueDay: 28,
      validFrom: since,
    })
    const period = periodFromNow(0)
    expect((await generate(request, admin, period)).status).toBe(200)
    const charges = await listCharges(request, admin, `&period=${period}`)
    const [olaFee, elaFee] = children.map((child) => chargeOf(charges, child, fee))
    const rafal = await signedInStaff(request, club, { firstName: 'Rafał', lastName: 'Trener', role: 'coach' })
    await addMembership(request, admin, { groupId: zaki, personId: rafal.personId, role: 'coach', validFrom: since })

    const widget = page.getByTestId('payments-widget-orderCampaigns')
    const line = widget.getByTestId('payments-widget-orderCampaigns-cash')

    // No cash held yet: the custody read answers 0 and the line stays away.
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 1280, height: 900 })
    // The browser sign-in ends the administrator's API token (lesson `sign-in-browser-ends-the-api-token`).
    const adminPassword = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    club.adminToken = await getAuthToken(request, club.tenant.email, adminPassword)
    const firstCustody = page.waitForResponse((response) => response.url().includes('/api/payments/cash-custody'))
    await page.goto('/backend')
    expect((await firstCustody).status()).toBe(200)
    await expect(widget).toBeVisible()
    await expect(line).toHaveCount(0)

    // Rafał takes PLN 200 and PLN 135 in cash: both stay with him until a handover.
    for (const [charge, amount] of [
      [olaFee, 20000],
      [elaFee, 13500],
    ] as const) {
      const taken = await call<CodedBody>(request, 'POST', '/api/payments/group-charges/cash', rafal.token, {
        data: { groupId: zaki, participantPersonId: charge.personId, chargeIds: [charge.id], amount, paidOn: today },
      })
      expect(taken.status, JSON.stringify(taken.body)).toBe(201)
    }

    for (const locale of ['pl', 'en'] as const) {
      await setLocale(page, locale)
      await page.goto('/backend')
      await expect(line).toContainText(uiText('payments.dashboard.widgets.orderCampaigns.cashHeld'))
      await expect(widget.getByTestId('payments-widget-orderCampaigns-cash-total')).toHaveText('335 zł')
      await expect(widget.getByTestId('payments-widget-orderCampaigns-cash-settle')).toHaveText(
        uiText('payments.dashboard.widgets.orderCampaigns.settle', { exact: true }),
      )
      await widget.scrollIntoViewIfNeeded()
      await widget.screenshot({ path: testInfo.outputPath(`b01-cash-line-1280-${locale}.png`) })
    }

    // #2037: a dropped `payments.cash.settle` check is retried, so the line still appears without a reload.
    let dropped = 0
    await page.route('**/api/auth/feature-check', async (route) => {
      if (dropped === 0 && (route.request().postData() ?? '').includes('payments.cash.settle')) {
        dropped += 1
        await route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"unavailable"}' })
        return
      }
      await route.fallback()
    })
    await page.goto('/backend')
    await expect(widget.getByTestId('payments-widget-orderCampaigns-cash-total')).toHaveText('335 zł')
    expect(dropped).toBe(1)
    await page.unrouteAll({ behavior: 'wait' })

    // 375 px: the line wraps inside the widget.
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/backend')
    await expect(widget.getByTestId('payments-widget-orderCampaigns-cash-total')).toHaveText('335 zł')
    await expectNoPageOverflow(page)
    await widget.scrollIntoViewIfNeeded()
    await widget.screenshot({ path: testInfo.outputPath('b01-cash-line-375-en.png') })

    // "settle" opens B-33 with Rafał's cash.
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/backend')
    await widget.getByTestId('payments-widget-orderCampaigns-cash-settle').click()
    await expect(page).toHaveURL(/\/backend\/payments\/cash-custody$/)
    await expect(page.getByTestId('custody-person')).toHaveText('Rafał Trener')

    // Without `payments.cash.settle`: the widget, no line and no custody read.
    const clerk = await signedInStaff(request, club, { firstName: 'Olga', lastName: 'Biurowa', role: 'club_admin' })
    await setUserFeatures(request, club, clerk.userId, ['dashboards.view', 'payments.view', 'payments.orders.manage'])
    await switchBrowserUser(page, request, club, clerk.userId, clerk.email)
    const custodyReads: string[] = []
    page.on('request', (sent) => {
      if (sent.url().includes('/api/payments/cash-custody')) custodyReads.push(sent.url())
    })
    const featureCheck = page.waitForResponse(
      (response) =>
        response.url().includes('/api/auth/feature-check') &&
        (response.request().postData() ?? '').includes('payments.cash.settle'),
    )
    await page.goto('/backend')
    await expect(widget).toBeVisible()
    await featureCheck
    await expect(line).toHaveCount(0)
    expect(custodyReads).toEqual([])
  } finally {
    await club.cleanup()
  }
})
