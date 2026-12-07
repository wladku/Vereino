import { expect, test, type Page } from '@playwright/test'
import { addDays } from '../_fixtures/activities'
import { getAuthToken } from '../_fixtures/auth'
import { familyFor } from '../_fixtures/attendance'
import { calendarDate, call, createClub, uniqueSuffix } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { createGroup, openApplications } from '../_fixtures/enrolment'
import { getMe, putMe } from '../_fixtures/members'
import { switchColorScheme } from '../_fixtures/axe'
import { undersizedTargets } from '../_fixtures/touch-targets'

// #1268 (R05.1, E20-S12 #491): the touch targets E20-S12 does not reach are at least 44 × 44 px at 375 px, in Polish
// and English — the sign-in page (with and without the tenant banner), every step of the public section sign-up form,
// and a guardian's payments with a payable charge. A tap on a consent's text toggles it, and a tap anywhere on a charge
// card toggles the charge.
test.describe.configure({ timeout: 600_000 })

/**
 * Out of this test's scope: text inputs (the issue's out of scope: their 44 px wrapper is the visual box), and the
 * public header and the sign-up honeypot, which #1210 fixes and `ISSUE-1210-phone-review` measures.
 */
const NOT_OWNED = [
  'input:is([type="text"], [type="email"], [type="tel"], [type="password"], [type="date"], :not([type]))',
  'header :is(a, button, [role="combobox"])',
  '#enrolment-website',
].join(', ')

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'

async function setCookieLocale(page: Page, locale: 'en' | 'pl'): Promise<void> {
  await page.context().addCookies([{ name: 'locale', value: locale, url: BASE_URL }])
}

/** The member pages follow the person's preferred language as well as the cookie (as in E20-S12). */
async function setMemberLocale(page: Page, token: string, locale: 'en' | 'pl'): Promise<void> {
  const me = await getMe(page.request, token)
  const saved = await putMe(page.request, token, { preferredLocale: locale }, me.body?.person.updatedAt)
  expect(saved.status, JSON.stringify(saved.body)).toBe(200)
  const response = await page.request.post('/api/auth/locale', { data: { locale } })
  expect(response.ok()).toBe(true)
}

test('ISSUE-1268 sign-in, public sign-up and payable charges have 44 × 44 px touch targets', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-1268')
  try {
    const admin = club.adminToken
    const tag = uniqueSuffix()
    const clubSlug = `t1268-${tag}`
    const sectionSlug = `pilka-${tag}`
    const section = await createStructure(request, admin, 'sections', { name: 'Piłka nożna 1268' })
    const group = await createGroup(request, admin, {
      sectionId: section,
      name: 'Skrzaty 4–12',
      kind: 'class_group',
      ageFrom: 4,
      ageTo: 12,
    })
    await openApplications(request, club, { clubSlug, sectionId: section, sectionSlug, groupIds: [group] })
    const family = await familyFor(request, club)
    const charge = await call<{ chargeId?: string }>(request, 'POST', '/api/payments/charges', admin, {
      data: {
        personId: family.younger.personId,
        description: 'Składka grudzień',
        amount: 5000,
        dueDate: addDays(calendarDate(), 14),
      },
    })
    expect(charge.status, JSON.stringify(charge.body)).toBe(201)
    const chargeId = String(charge.body?.chargeId)

    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const undersized: Record<string, string[]> = {}
    const measure = async (label: string) => {
      const found = await undersizedTargets(page, undefined, NOT_OWNED)
      if (found.length > 0) undersized[label] = found
    }
    // Light and dark screenshots of each screen in Polish (the PR's evidence that only the hit areas changed).
    const shoot = async (name: string, locale: 'en' | 'pl') => {
      if (locale !== 'pl') return
      for (const scheme of ['light', 'dark'] as const) {
        await switchColorScheme(page, scheme)
        await page.screenshot({ path: testInfo.outputPath(`${name}-${scheme}.png`), fullPage: true })
      }
      await switchColorScheme(page, 'light')
    }

    for (const locale of ['pl', 'en'] as const) {
      await setCookieLocale(page, locale)

      // The sign-in page, plain and with the tenant banner ("Clear") a club's address adds.
      for (const href of ['/login', `/login?tenant=${club.tenant.tenantId}`]) {
        await page.goto(href)
        await expect(page.locator('form[data-auth-ready="1"]')).toBeVisible()
        await page.waitForLoadState('networkidle')
        await expect(page.locator('html')).toHaveAttribute('lang', locale)
        await measure(`${href} ${locale}`)
      }
      await shoot('login-tenant', locale)
      // "Remember me" toggles from anywhere on its row.
      const remember = page.locator('input[name="remember"]')
      await expect(remember).not.toBeChecked()
      await page.locator('label:has(> input[name="remember"])').click({ position: { x: 200, y: 2 } })
      await expect(remember).toBeChecked()

      // The public sign-up form, each step.
      await page.goto(`/p/${clubSlug}/sections/${sectionSlug}/apply`)
      await expect(page.getByTestId('enrolment-step-1')).toBeVisible()
      await page.waitForLoadState('networkidle')
      await measure(`apply step 1 ${locale}`)
      await page.getByTestId('enrolment-kind-child').click()
      await page.getByTestId('enrolment-participantFirstName').fill('Ola')
      await page.getByTestId('enrolment-participantLastName').fill('Nowak')
      await page.getByTestId('enrolment-participantBirthDate').fill(`${String(new Date().getUTCFullYear() - 8)}-03-14`)
      await page.getByTestId('enrolment-next').click()
      await expect(page.getByTestId('enrolment-step-2')).toBeVisible()
      await page.locator(`[data-group-id="${group}"]`).click()
      await measure(`apply step 2 ${locale}`)
      await page.getByTestId('enrolment-next').click()
      await expect(page.getByTestId('enrolment-step-3')).toBeVisible()
      await measure(`apply step 3 ${locale}`)
      await shoot('apply-step-3', locale)
      // A tap on a consent's text, or on the row's empty space beside it, toggles the checkbox.
      for (const field of ['guardianStatement', 'rulesAccepted', 'privacyAcknowledged'] as const) {
        const checkbox = page.getByTestId(`enrolment-${field}`)
        await expect(checkbox).not.toBeChecked()
        await page.locator(`label[for="enrolment-${field}"]`).click({ position: { x: 4, y: 4 } })
        await expect(checkbox).toBeChecked()
        const box = await page.locator(`label[for="enrolment-${field}"]`).boundingBox()
        expect(box?.height).toBeGreaterThanOrEqual(43.5)
      }
    }

    // The guardian's payments with a payable charge (checked by default).
    const password = await signInBrowser(page, request, club, family.guardian.userId, family.guardian.email)
    const token = await getAuthToken(request, family.guardian.email, password)
    for (const locale of ['pl', 'en'] as const) {
      await setMemberLocale(page, token, locale)
      await page.goto('/club/payments')
      const card = page.locator(`[data-testid="club-charge"][data-charge-id="${chargeId}"]`)
      await expect(card).toBeVisible()
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0)
      await page.waitForLoadState('networkidle')
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await measure(`/club/payments ${locale}`)
      await shoot('club-payments', locale)
      // Its name stays the charge's title; a tap on the card's amount, or its bottom-right corner, toggles it.
      const checkbox = card.getByRole('checkbox', { name: 'Składka grudzień', exact: true })
      await expect(checkbox).toBeChecked()
      await card
        .getByText(/\b50\b/)
        .first()
        .click()
      await expect(checkbox).not.toBeChecked()
      const cardBox = await card.boundingBox()
      expect(cardBox).not.toBeNull()
      await card.click({ position: { x: (cardBox?.width ?? 0) - 6, y: (cardBox?.height ?? 0) - 6 } })
      await expect(checkbox).toBeChecked()
    }

    expect(undersized).toEqual({})
  } finally {
    await club.cleanup()
  }
})
