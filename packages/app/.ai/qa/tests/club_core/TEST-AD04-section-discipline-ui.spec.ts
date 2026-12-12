import { expect, test, type Page } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { call, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { SWIMMING_LABELS, getSection } from '../_fixtures/disciplines'
import { getGroup, listGroups, seedAgeCategories } from '../_fixtures/groups'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// Issue #1501 (any-discipline spec phase 1, TEST-AD04; J-AD01 steps 1–3, J-AD04; REQ-AD01, REQ-AD02, REQ-AD12): the club
// administrator creates "Basen" with the discipline swimming in the section form; the age category page gets a
// swimming tab with the template's categories; a class group of "Basen" picks a swimming category on the group form.
// Checked in pl and en, at 375 px and on the desktop, in light and dark mode (axe).
test.describe.configure({ timeout: 300_000 })

async function setLocale(page: Page, locale: 'en' | 'pl'): Promise<void> {
  const response = await page.request.post('/api/auth/locale', { data: { locale } })
  expect(response.ok()).toBe(true)
}

/** Picks an option of a native select of a `CrudForm` field once its options have loaded. */
async function pick(page: Page, fieldId: string, label: string): Promise<void> {
  await expect(async () => {
    const select = page.locator(`[data-crud-field-id="${fieldId}"] select`)
    const labels = await select.locator('option').allTextContents()
    expect(labels).toContain(label)
    await select.selectOption({ label }, { timeout: 2_000 })
  }).toPass({ timeout: 30_000 })
}

test('TEST-AD04 the administrator creates a swimming section in the form and its groups pick swimming categories', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-ad04-discipline-ui')
  try {
    page.setDefaultTimeout(30_000)
    seedAgeCategories(club)
    await prepareForAccessibilityScan(page)
    const password = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    const token = await getAuthToken(request, club.tenant.email, password)
    const violations: Record<string, unknown> = {}

    // J-AD01 step 1 (pl, phone): Sekcje → Dodaj sekcję → "Basen", Dyscyplina: Pływanie.
    await setLocale(page, 'pl')
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/backend/club/sections/create')
    await page.locator('[data-crud-field-id="name"] input').fill('Basen')
    const discipline = page.locator('[data-crud-field-id="discipline"] select')
    await expect(discipline.locator('option:checked')).toHaveText(uiTextIn('pl', 'club_core.disciplines.football'))
    await expect(discipline.locator('option')).toHaveText([
      uiTextIn('pl', 'club_core.disciplines.football'),
      uiTextIn('pl', 'club_core.disciplines.swimming'),
      uiTextIn('pl', 'club_core.disciplines.other'),
    ])
    await expectNoPageOverflow(page)
    await pick(page, 'discipline', uiTextIn('pl', 'club_core.disciplines.swimming'))
    await page
      .getByRole('button', { name: uiText('club_core.common.create', { exact: true }) })
      .first()
      .click()
    await expect(page).toHaveURL(/\/backend\/club\/sections(\?|$)/)
    const sections = await call<{ items?: { id: string; name: string }[] }>(
      request,
      'GET',
      '/api/club_core/sections?pageSize=100',
      token,
    )
    const pool = sections.body?.items?.find((item) => item.name === 'Basen')
    expect(pool).toBeDefined()
    expect((await getSection(request, token, String(pool?.id)))?.discipline).toBe('swimming')

    // J-AD01 step 2: the age category page has a swimming tab with the template's categories.
    await page.goto('/backend/groups/age-categories')
    const swimmingTab = page.getByRole('tab', { name: uiTextIn('pl', 'groups.ageCategories.disciplines.swimming') })
    await expect(
      page.getByRole('tab', { name: uiTextIn('pl', 'groups.ageCategories.disciplines.football') }),
    ).toBeVisible()
    await swimmingTab.click()
    for (const label of SWIMMING_LABELS) await expect(page.getByRole('row').filter({ hasText: label })).toHaveCount(1)
    await expect(page.getByRole('row').filter({ hasText: 'Orlik (U10–U11)' })).toHaveCount(0)
    await expectNoPageOverflow(page)

    // J-AD01 step 3 (desktop): a class group of "Basen" offers the swimming categories and saves one.
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/backend/groups/groups/create')
    await page.locator('[data-crud-field-id="name"] input').fill('Delfinki')
    await pick(page, 'kind', uiTextIn('pl', 'groups.groups.kind.class_group'))
    // A football section shows no category on a class group (J-AD04).
    await expect(page.locator('[data-crud-field-id="ageCategoryEntryId"]')).toHaveCount(0)
    await pick(page, 'sectionId', 'Basen')
    await pick(page, 'ageCategoryEntryId', 'Dzieci do 8 lat')
    await page
      .getByRole('button', { name: uiText('groups.common.create', { exact: true }) })
      .first()
      .click()
    await expect(page).toHaveURL(/\/backend\/groups\/groups\/[0-9a-f-]{36}$/)
    const created = (await listGroups(request, token)).items.find((item) => item.name === 'Delfinki')
    expect(created?.kind).toBe('class_group')
    expect((await getGroup(request, token, String(created?.id))).body?.ageCategoryName).toBe('Dzieci do 8 lat')

    // Light and dark mode: the section form and the swimming tab pass axe.
    await page.goto(`/backend/club/sections/${String(pool?.id)}/edit`)
    Object.assign(
      violations,
      await scanInColorSchemes(
        page,
        testInfo,
        'section form',
        async () => {
          await expect(page.locator('[data-crud-field-id="discipline"] select option:checked')).toHaveText(
            uiTextIn('pl', 'club_core.disciplines.swimming'),
          )
        },
        { platformBaseline: true },
      ),
    )
    await page.goto('/backend/groups/age-categories')
    Object.assign(
      violations,
      await scanInColorSchemes(
        page,
        testInfo,
        'age categories',
        async () => {
          await expect(
            page.getByRole('tab', { name: uiTextIn('pl', 'groups.ageCategories.disciplines.swimming') }),
          ).toBeVisible()
        },
        { platformBaseline: true },
      ),
    )
    await page.emulateMedia({ colorScheme: 'light' })

    // English: the same form and tab in the other catalog.
    await setLocale(page, 'en')
    await page.goto('/backend/club/sections/create')
    await expect(page.locator('[data-crud-field-id="discipline"] select option')).toHaveText([
      uiTextIn('en', 'club_core.disciplines.football'),
      uiTextIn('en', 'club_core.disciplines.swimming'),
      uiTextIn('en', 'club_core.disciplines.other'),
    ])
    await page.goto('/backend/groups/age-categories')
    await expect(
      page.getByRole('tab', { name: uiTextIn('en', 'groups.ageCategories.disciplines.swimming') }),
    ).toBeVisible()
    expect(violations).toEqual({})
  } finally {
    await club.cleanup()
  }
})
