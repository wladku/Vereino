import { expect, test, type Page } from '@playwright/test'
import { signInBrowserContext } from '../_fixtures/auth'
import { call, createClub, uniqueSuffix, type Club } from '../_fixtures/club'
import { OPERATOR_EMAIL, clearTiers, createTier, listTiers, operatorSession } from '../_fixtures/pilot-register'
import { uiText } from '../_fixtures/ui-text'

// TEST-PR08 (pilot register spec REQ-PR07, PR-AC-07, *UI* → `/backend/operator/pilots/tiers`; #994): the operator adds,
// changes and deletes size tiers through the API and the page; a label (case-insensitive) or a threshold another tier
// has answers 409 `tier_duplicate`, a stale `updatedAt` 409 `version_conflict`; a club administrator gets 403 on every
// method. The page is checked at desktop and 375 px, en and pl, light and dark (screenshots attached as evidence).
test.describe.configure({ timeout: 600_000 })

async function setLocale(page: Page, locale: 'en' | 'pl') {
  const response = await page.request.post('/api/auth/locale', { data: { locale } })
  expect(response.ok()).toBe(true)
}

test('TEST-PR08 the operator manages the size tiers; club roles get 403', async ({ request, page }, testInfo) => {
  const { token: operator, password } = await operatorSession(request)
  const outsider: Club = await createClub(request, 'test-pr08')
  try {
    await clearTiers(request, operator)
    const suffix = uniqueSuffix()
    const small = await createTier(request, operator, `S-${suffix}`, 0)
    const medium = await createTier(request, operator, `M-${suffix}`, 30)
    expect((await listTiers(request, operator)).map((tier) => [tier.label, tier.minActivePlayers])).toEqual([
      [`S-${suffix}`, 0],
      [`M-${suffix}`, 30],
    ])

    const tiersApi = '/api/pilot_register/tiers'
    const dupLabel = await call(request, 'POST', tiersApi, operator, {
      data: { label: ` m-${suffix} `.toUpperCase(), minActivePlayers: 50 },
    })
    expect(dupLabel.status).toBe(409)
    expect(dupLabel.body).toMatchObject({ code: 'tier_duplicate' })
    const dupMin = await call(request, 'POST', tiersApi, operator, {
      data: { label: `L-${suffix}`, minActivePlayers: 30 },
    })
    expect(dupMin.status).toBe(409)
    expect(dupMin.body).toMatchObject({ code: 'tier_duplicate' })
    const invalid = await call(request, 'POST', tiersApi, operator, { data: { label: '', minActivePlayers: -1 } })
    expect(invalid.status).toBe(400)

    const changed = await call<{ updatedAt: string; minActivePlayers: number }>(request, 'PUT', tiersApi, operator, {
      data: { id: medium.id, updatedAt: medium.updatedAt, minActivePlayers: 35 },
    })
    expect(changed.status, JSON.stringify(changed.body)).toBe(200)
    expect(changed.body?.minActivePlayers).toBe(35)
    const stale = await call(request, 'PUT', tiersApi, operator, {
      data: { id: medium.id, updatedAt: medium.updatedAt, label: `MM-${suffix}` },
    })
    expect(stale.status).toBe(409)
    expect(stale.body).toMatchObject({ code: 'version_conflict' })
    const toSmall = await call(request, 'PUT', tiersApi, operator, {
      data: { id: medium.id, updatedAt: changed.body?.updatedAt, minActivePlayers: 0 },
    })
    expect(toSmall.status).toBe(409)
    expect(toSmall.body).toMatchObject({ code: 'tier_duplicate' })

    // A club administrator reaches no method.
    const probes = [
      { method: 'GET' as const, data: undefined },
      { method: 'POST' as const, data: { label: `X-${suffix}`, minActivePlayers: 99 } },
      { method: 'PUT' as const, data: { id: small.id, updatedAt: small.updatedAt, minActivePlayers: 1 } },
      { method: 'DELETE' as const, data: { id: small.id, updatedAt: small.updatedAt } },
    ]
    for (const probe of probes) {
      const answer = await call(
        request,
        probe.method,
        tiersApi,
        outsider.adminToken,
        probe.data ? { data: probe.data } : {},
      )
      expect(answer.status, `club administrator ${probe.method} ${JSON.stringify(answer.body)}`).toBe(403)
    }

    const removed = await call(request, 'DELETE', tiersApi, operator, {
      data: { id: small.id, updatedAt: small.updatedAt },
    })
    expect(removed.status, JSON.stringify(removed.body)).toBe(200)
    expect((await listTiers(request, operator)).map((tier) => tier.label)).toEqual([`M-${suffix}`])
    // The deleted label is free again.
    const again = await createTier(request, operator, `S-${suffix}`, 0)
    expect(again.id).not.toBe(small.id)

    // The page: add, edit and delete a tier.
    await clearTiers(request, operator)
    await signInBrowserContext(page.request, OPERATOR_EMAIL, password)
    const refused: string[] = []
    page.on('response', (response) => {
      const handled = response.request().headers()['x-om-forbidden-redirect'] === '0'
      if (response.status() === 403 && !handled) {
        refused.push(`${response.request().method()} ${new URL(response.url()).pathname}`)
      }
    })
    await setLocale(page, 'en')
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/backend/operator/pilots')
    await page.getByTestId('pilots-tiers-link').click()
    await expect(page).toHaveURL(/\/backend\/operator\/pilots\/tiers$/)
    await expect(page.getByTestId('tiers-empty')).toBeVisible()

    const uiLabel = `UI-${suffix}`
    await page.getByTestId('tier-add').click()
    const dialog = page.getByTestId('tier-dialog')
    await expect(dialog).toBeVisible()
    await page.getByTestId('tier-dialog-submit').click()
    await expect(page.getByTestId('tier-dialog-error')).toContainText(uiText('pilot_register.tiers.invalid'))
    await dialog.locator('#tier-label').fill(uiLabel)
    await dialog.locator('#tier-min').fill('10')
    await dialog.locator('#tier-min').press('Enter')
    await expect(dialog).toBeHidden()
    const uiRow = page.getByRole('row').filter({ hasText: uiLabel })
    await expect(uiRow).toContainText('10')

    await uiRow.click()
    await expect(dialog).toBeVisible()
    await dialog.locator('#tier-min').fill('12')
    await page.getByTestId('tier-dialog-submit').click()
    await expect(dialog).toBeHidden()
    await expect(page.getByRole('row').filter({ hasText: uiLabel })).toContainText('12')
    expect((await listTiers(request, operator)).map((tier) => [tier.label, tier.minActivePlayers])).toEqual([
      [uiLabel, 12],
    ])
    // A duplicate stays in the dialog with its message.
    await page.getByTestId('tier-add').click()
    await dialog.locator('#tier-label').fill(uiLabel.toLowerCase())
    await dialog.locator('#tier-min').fill('20')
    await page.getByTestId('tier-dialog-submit').click()
    await expect(page.getByTestId('tier-dialog-error')).toContainText(uiText('pilot_register.errors.tier_duplicate'))
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()

    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 900 })
      for (const locale of ['pl', 'en'] as const) {
        await setLocale(page, locale)
        for (const colorScheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
          await page.goto('/backend/operator/pilots/tiers')
          await expect(page.getByRole('row').filter({ hasText: uiLabel })).toBeVisible()
          const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth)
          expect(scrollWidth, 'no horizontal scroll').toBeLessThanOrEqual(width + 1)
          await testInfo.attach(`pr08-tiers-${String(width)}-${locale}-${colorScheme}`, {
            body: await page.screenshot({ fullPage: true }),
            contentType: 'image/png',
          })
        }
      }
    }

    await setLocale(page, 'en')
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/backend/operator/pilots/tiers')
    const row = page.getByRole('row').filter({ hasText: uiLabel })
    await row.getByRole('button', { name: uiText('ui.rowActions.openActions') }).click()
    await page.getByRole('menuitem', { name: uiText('pilot_register.tiers.delete.submit', { exact: true }) }).click()
    const confirm = page.getByRole('alertdialog')
    await expect(confirm).toContainText(uiText('pilot_register.tiers.delete.title'))
    await confirm.getByRole('button', { name: uiText('pilot_register.tiers.delete.submit', { exact: true }) }).click()
    await expect(page.getByTestId('tiers-empty')).toBeVisible()
    expect(await listTiers(request, operator)).toEqual([])
    expect(refused, 'requests refused for the operator').toEqual([])
  } finally {
    await clearTiers(request, operator).catch(() => undefined)
    await outsider.cleanup()
  }
})
