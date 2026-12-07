import { expect, test, type TestInfo } from '@playwright/test'
import { addDays } from '../_fixtures/activities'
import { familyFor } from '../_fixtures/attendance'
import { getAuthToken } from '../_fixtures/auth'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { calendarDate, call, createClub } from '../_fixtures/club'
import { signInBrowser, switchBrowserUser } from '../_fixtures/club-structure'
import { getMe, putMe } from '../_fixtures/members'
import { chargeOf, createFee, generate, listCharges, periodFromNow, type CodedBody } from '../_fixtures/payments'
import { uiText } from '../_fixtures/ui-text'

// Google Play spec phase 2 (E40-S03, #1192; REQ-GP06, J-GP03, *UI* row `/club/profile/delete-account`): TEST-GP07 — the
// phone page "Delete account" at 375 px. A coach who holds cash he took from a parent sees the reasons instead of the
// form. The guardian opens it from the profile, in Polish and English, light and dark (axe): what is deleted and what
// the club keeps, the erasure tick, the typed phrase; the destructive button stays disabled for a wrong text and is
// enabled by the phrase typed on the keyboard; Enter deletes the account and lands signed out on `/account-deleted`.
test.describe.configure({ timeout: 480_000 })

test('TEST-GP07 the Delete account page: blocked for a cash holder, phrase, success signed out', async ({
  page,
  request,
}, testInfo: TestInfo) => {
  const club = await createClub(request, 'test-gp07')
  try {
    const family = await familyFor(request, club)
    const admin = club.adminToken
    const today = calendarDate()

    // Marek, the coach of Żaki, takes PLN 150 in cash for Kuba's fee: cash he holds.
    const fee = await createFee(request, admin, {
      name: 'Żaki GP07',
      groupId: family.zaki,
      period: 'monthly',
      amount: 15000,
      dueDay: 28,
      validFrom: addDays(today, -30),
    })
    const period = periodFromNow(0)
    expect((await generate(request, admin, period)).status).toBe(200)
    const kubaFee = chargeOf(await listCharges(request, admin, `&period=${period}`), family.elder.personId, fee)
    const taken = await call<CodedBody>(request, 'POST', '/api/payments/group-charges/cash', family.coach.token, {
      data: {
        groupId: family.zaki,
        participantPersonId: family.elder.personId,
        chargeIds: [kubaFee.id],
        amount: 15000,
        paidOn: today,
      },
    })
    expect(taken.status, JSON.stringify(taken.body)).toBe(201)

    await prepareForAccessibilityScan(page)
    const violations: Record<string, unknown> = {}

    // The cash holder: the reasons replace the form.
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/club/profile/delete-account')
    await expect(page.getByTestId('club-delete-account-blocked')).toBeVisible()
    await expect(page.getByTestId('club-delete-account-blocker-cash_held')).toHaveText(
      uiText('people.club.deleteAccount.blocked.cash_held', { exact: true }),
    )
    await expect(page.getByTestId('club-delete-account-form')).toHaveCount(0)
    Object.assign(
      violations,
      await scanInColorSchemes(
        page,
        testInfo,
        '/club/profile/delete-account blocked',
        async () => {
          await expect(page.getByTestId('club-delete-account-blocked')).toBeVisible()
        },
        { platformBaseline: true },
      ),
    )

    // The guardian, in both languages: the profile entry, the page, the disabled button.
    const password = await switchBrowserUser(page, request, club, family.guardian.userId, family.guardian.email)
    const token = await getAuthToken(request, family.guardian.email, password)
    await page.setViewportSize({ width: 375, height: 812 })
    for (const locale of ['pl', 'en'] as const) {
      const me = await getMe(request, token)
      const saved = await putMe(request, token, { preferredLocale: locale }, me.body?.person.updatedAt)
      expect(saved.status, JSON.stringify(saved.body)).toBe(200)
      await page.goto('/club/profile')
      await page.getByTestId('club-profile-delete-account').click()
      await expect(page).toHaveURL(/\/club\/profile\/delete-account$/)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        uiText('people.club.deleteAccount.title', { exact: true }),
      )
      await expect(page.getByTestId('club-delete-account-form')).toBeVisible()
      await expect(page.getByLabel(uiText('people.club.deleteAccount.erasure', { exact: true }))).toBeVisible()
      await expect(page.getByTestId('club-delete-account-submit')).toBeDisabled()
      await expectNoPageOverflow(page, 375)
      Object.assign(
        violations,
        await scanInColorSchemes(
          page,
          testInfo,
          `/club/profile/delete-account (${locale})`,
          async () => {
            await expect(page.getByTestId('club-delete-account-form')).toBeVisible()
          },
          { platformBaseline: true },
        ),
      )
    }

    // English now: a wrong text keeps the button disabled; the phrase typed on the keyboard enables it, Enter deletes.
    await page.setViewportSize({ width: 375, height: 812 })
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    const phrase = page.locator('#club-delete-account-phrase')
    await phrase.focus()
    await page.keyboard.type('delete')
    await expect(page.getByTestId('club-delete-account-submit')).toBeDisabled()
    await page.keyboard.press('Control+A')
    await page.keyboard.press('Backspace')
    await page.keyboard.type('DELETE')
    await expect(page.getByTestId('club-delete-account-submit')).toBeEnabled()
    await page.keyboard.press('Enter')
    await page.waitForURL(/\/account-deleted$/)
    await expect(page.getByTestId('account-deleted').getByRole('heading', { level: 1 })).toHaveText(
      uiText('club_core.accountDeleted.title', { exact: true }),
    )
    await expectNoPageOverflow(page, 375)
    Object.assign(
      violations,
      await scanInColorSchemes(
        page,
        testInfo,
        '/account-deleted',
        async () => {
          await expect(page.getByTestId('account-deleted')).toBeVisible()
        },
        { platformBaseline: true },
      ),
    )

    // Signed out: the member pages lead to the sign-in, and the old token is refused.
    await page.goto('/club/profile')
    await expect(page).toHaveURL(/\/login/)
    expect((await call(request, 'GET', '/api/people/me', token)).status).toBe(401)
    expect(violations).toEqual({})
  } finally {
    await club.cleanup()
  }
})
