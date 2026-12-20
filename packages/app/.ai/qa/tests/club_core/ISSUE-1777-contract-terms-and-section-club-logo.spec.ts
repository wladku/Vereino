import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { signInBrowserContext } from '../_fixtures/auth'
import { call, calendarDate, createClub } from '../_fixtures/club'
import { create } from '../_fixtures/club-structure'
import { getSection, getSettings, png, upload } from '../_fixtures/publication'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1777 (E57-S04, mockup B-07 `app.ts:1490` and B-04 `app.ts:1439`): the contracts table shows a management
// agreement's rental terms in a Terms column (a dash for any other kind), and the sections table captions a section
// that shows the club's logo with "club", while a section with its own logo has no caption. Fictional club KS Victoria.

/** A full-page screenshot kept in the test's output folder (browser evidence for the PR). */
async function shot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  await page.waitForLoadState('networkidle')
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true })
}

async function postContract(
  request: Parameters<typeof create>[0],
  token: string,
  data: Record<string, unknown>,
): Promise<string> {
  const saved = await call<{ id?: string }>(request, 'POST', '/api/club_core/contracts', token, { data })
  expect(saved.status, JSON.stringify(saved.body)).toBe(201)
  return String(saved.body?.id)
}

test('ISSUE-1777 the Terms column of a management agreement and the "club" caption of an inherited section logo', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(240_000)
  const club = await createClub(request, 'issue-1777')
  try {
    const admin = club.adminToken
    const today = calendarDate()
    const gmina = await create(request, admin, 'institutions', { name: 'Gmina Victoria', type: 'municipality' })
    const school = await create(request, admin, 'institutions', { name: 'Szkoła Victoria', type: 'school' })
    const withTerms = await postContract(request, admin, {
      partyType: 'institution',
      partyId: gmina,
      kind: 'facility_management',
      validFrom: today,
      validTo: null,
      terms: { paymentDeadlineDays: 5, autoExpireUnpaid: true },
    })
    const withDefaults = await postContract(request, admin, {
      partyType: 'institution',
      partyId: school,
      kind: 'facility_management',
      validFrom: today,
      validTo: null,
    })
    const other = await postContract(request, admin, {
      partyType: 'institution',
      partyId: school,
      kind: 'other',
      validFrom: today,
      validTo: null,
    })

    // Two sections: the club logo for both, then the academy gets its own.
    const academy = await create(request, admin, 'sections', { name: 'Akademia Victoria' })
    const pool = await create(request, admin, 'sections', { name: 'Basen Victoria' })
    const clubLogo = await upload(
      request,
      admin,
      '/api/club_core/logo',
      png([200, 30, 30]),
      {},
      (await getSettings(request, admin)).updatedAt,
    )
    expect(clubLogo.status, JSON.stringify(clubLogo.body)).toBe(200)
    const academyLogo = await upload(
      request,
      admin,
      `/api/club_core/sections/${academy}/logo`,
      png([30, 30, 200]),
      {},
      (await getSection(request, admin, academy)).updatedAt,
    )
    expect(academyLogo.status, JSON.stringify(academyLogo.body)).toBe(200)

    await signInBrowserContext(page.request, club.tenant.email, club.tenant.password)
    const consoleErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })

    // B-07: the Terms column.
    await page.goto('/backend/club/contracts')
    await expect(
      page.getByRole('columnheader', { name: uiText('club_core.contracts.columns.terms', { exact: true }) }),
    ).toBeVisible()
    const terms = page.getByTestId(`contract-terms-${withTerms}`)
    await expect(terms).toContainText(uiText('club_core.contracts.terms.payment.many', { params: { days: 5 } }))
    await expect(terms).toContainText(uiText('club_core.contracts.terms.autoExpire'))
    const defaults = page.getByTestId(`contract-terms-${withDefaults}`)
    await expect(defaults).toContainText(uiText('club_core.contracts.terms.paymentDefault'))
    await expect(defaults).toContainText(uiText('club_core.contracts.terms.noAutoExpire'))
    await expect(page.getByTestId(`contract-terms-${other}`)).toHaveCount(0)
    // The whole line shows: the cell wraps instead of cutting the text with an ellipsis.
    expect(await terms.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    expect(await terms.evaluate((node) => getComputedStyle(node.closest('td') ?? node).textOverflow)).not.toBe(
      'ellipsis',
    )
    await shot(page, testInfo, 'issue-1777-contracts-terms')

    // B-04: the pool shows the club's logo with the caption; the academy shows its own logo without one.
    await page.goto('/backend/club/sections')
    const caption = page.getByTestId(`section-club-logo-${pool}`)
    await expect(caption).toHaveText(uiText('club_core.sections.clubLogo', { exact: true }))
    await expect(page.getByTestId(`section-club-logo-${academy}`)).toHaveCount(0)
    await expect(page.locator('[data-logo-source="section"]')).toHaveCount(1)
    await shot(page, testInfo, 'issue-1777-sections-club-logo')
    expect(consoleErrors).toEqual([])
  } finally {
    await club.cleanup()
  }
})
