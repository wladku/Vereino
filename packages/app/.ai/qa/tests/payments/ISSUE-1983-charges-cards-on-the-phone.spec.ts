import { expect, test } from '@playwright/test'
import { expectNoPageOverflow } from '../_fixtures/axe'
import { birthDateTurning, calendarDate, createClub, createPerson } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { addMembership, createGroup } from '../_fixtures/groups'
import { createGuardianship } from '../_fixtures/people'
import { chargeOf, createFee, generate, listCharges, periodFromNow } from '../_fixtures/payments'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// ISSUE-1983 (phone review round 4, #1959): on B-21 Charges at 375 px each charge is a card — the person, the fee,
// the period, the remaining amount and the status — and nothing sticks out past the viewport; the card opens the
// charge (B-22). Search, the perspectives and the table's toolbar keep working on the phone; from `md` the table is
// back. Long names, both locales.
test.describe.configure({ timeout: 300_000 })

const LONG_FEE = 'Składka miesięczna – Żaki rocznik 2016 i młodsi, treningi wtorek i czwartek'

test('ISSUE-1983 B-21 shows one card per charge at 375 px, without a sideways scroll', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-1983')
  try {
    const admin = club.adminToken
    const past = periodFromNow(-1)
    const academy = await createStructure(request, admin, 'sections', { name: 'Akademia piłkarska' })
    const zaki = await createGroup(request, admin, { sectionId: academy, name: 'Żaki', kind: 'team' })
    const parent = await createPerson(request, admin, {
      firstName: 'Bartłomiej-Konstanty',
      lastName: 'Wierzbicki-Szczepankiewicz',
      birthDate: birthDateTurning(41),
    })
    const children = [
      await createPerson(request, admin, {
        firstName: 'Aleksandra-Maria',
        lastName: 'Wierzbicka-Szczepankiewicz',
        birthDate: birthDateTurning(9),
      }),
      await createPerson(request, admin, {
        firstName: 'Jan',
        lastName: 'Kowalczyk',
        birthDate: birthDateTurning(8),
      }),
    ]
    for (const child of children) {
      await createGuardianship(request, admin, {
        guardianPersonId: parent,
        wardPersonId: child,
        relation: 'parent',
        isPrimaryPayer: true,
        validFrom: calendarDate(-62),
      })
      await addMembership(request, admin, {
        groupId: zaki,
        personId: child,
        role: 'participant',
        validFrom: calendarDate(-62),
      })
    }
    const fee = await createFee(request, admin, {
      name: LONG_FEE,
      groupId: zaki,
      period: 'monthly',
      amount: 15000,
      dueDay: 10,
      validFrom: calendarDate(-62),
    })
    expect((await generate(request, admin, past)).status).toBe(200)
    const charges = await listCharges(request, admin, `&period=${past}`)
    const first = chargeOf(charges, children[0], fee)

    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    for (const locale of ['pl', 'en'] as const) {
      expect((await page.request.post('/api/auth/locale', { data: { locale } })).ok()).toBe(true)
      await page.goto('/backend/payments/charges')
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      const cards = page.getByTestId('charge-card')
      await expect(cards).toHaveCount(2)
      const card = cards.filter({ hasText: 'Aleksandra-Maria' })
      await expect(card).toContainText(LONG_FEE)
      // The period, the remaining amount (PLN 150 on an open charge) and the status are on the card, not off-screen.
      for (const key of ['payments.charges.columns.period', 'payments.charges.columns.remaining']) {
        await expect(card).toContainText(uiTextIn(locale, key))
      }
      await expect(card).toContainText(/150,00\s*zł|PLN\s*150\.00/)
      await expect(card.locator('[data-status-tag]').first()).toBeVisible()
      await expect(card.getByTestId('charge-overdue')).toBeVisible()
      // No row content outside the viewport: every card and every part of it ends within 375 px.
      await expectNoPageOverflow(page, 375)
      const outside = await page.getByTestId('charge-cards').evaluate((list) => {
        const width = document.documentElement.clientWidth
        return Array.from(list.querySelectorAll('*'))
          .map((element) => element.getBoundingClientRect())
          .filter((box) => box.width > 0 && (box.right > width + 0.5 || box.left < -0.5)).length
      })
      expect(outside).toBe(0)
      await testInfo.attach(`b21-charges-375-${locale}`, {
        body: await page.screenshot({ fullPage: true, path: testInfo.outputPath(`b21-charges-375-${locale}.png`) }),
        contentType: 'image/png',
      })
      // The table's rows give way to the cards on the phone.
      await expect(page.getByTestId('charge-open').first()).toBeHidden()
    }

    // Search by surname narrows the cards; the URL keeps it.
    await page.getByPlaceholder(uiText('payments.charges.search')).fill('Kowalczyk')
    await expect(page.getByTestId('charge-card')).toHaveCount(1)
    await expect(page.getByTestId('charge-card')).toContainText('Jan Kowalczyk')
    await page.getByPlaceholder(uiText('payments.charges.search')).fill('')
    await expect(page.getByTestId('charge-card')).toHaveCount(2)

    // The perspectives switch the list: Overdue holds both past charges, Without payer none.
    await page.getByRole('tab', { name: uiText('payments.charges.perspectives.overdue', { exact: true }) }).click()
    await expect(page).toHaveURL(/perspective=overdue/)
    await expect(page.getByTestId('charge-card')).toHaveCount(2)
    await page
      .getByRole('tab', { name: uiText('payments.charges.perspectives.payer_missing', { exact: true }) })
      .click()
    await expect(page.getByTestId('charge-cards-empty')).toBeVisible()
    await expect(page.getByTestId('charge-card')).toHaveCount(0)

    // The card opens the charge.
    await page.getByRole('tab', { name: uiText('payments.charges.perspectives.fees', { exact: true }) }).click()
    await page
      .getByTestId('charge-card')
      .filter({ hasText: 'Aleksandra-Maria' })
      .getByTestId('charge-card-open')
      .click()
    await expect(page).toHaveURL(new RegExp(`/backend/payments/charges/${first.id}$`))

    // From `md` the table is back and no card is drawn.
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/backend/payments/charges')
    await expect(page.getByTestId('charge-open')).toHaveCount(2)
    await expect(page.getByTestId('charge-open').first()).toBeVisible()
    await expect(page.getByTestId('charge-card')).toHaveCount(0)
  } finally {
    await club.cleanup()
  }
})
