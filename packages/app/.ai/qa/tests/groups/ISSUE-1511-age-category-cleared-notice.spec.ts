import { expect, test, type Page } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { expectNoPageOverflow } from '../_fixtures/axe'
import { createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { createSection, sectionAgeCategoryOptions } from '../_fixtures/disciplines'
import { createGroup, getGroup, seedAgeCategories } from '../_fixtures/groups'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// Issue #1511 (follow-up of #1505): a class group with a swimming age category, moved to a football section (which
// gives categories to teams only), loses its category with a notice before saving, although the category field
// disappears; a team moved the other way keeps the notice it had. Checked in pl at 375 px and in en on the desktop.
test.describe.configure({ timeout: 240_000 })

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

async function save(page: Page): Promise<void> {
  await page
    .getByRole('button', { name: uiText('groups.common.save', { exact: true }) })
    .first()
    .click()
}

test('ISSUE-1511 a section move that clears the age category always says so', async ({ page, request }) => {
  const club = await createClub(request, 'issue-1511-category-notice')
  try {
    page.setDefaultTimeout(30_000)
    seedAgeCategories(club)
    const password = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    const token = await getAuthToken(request, club.tenant.email, password)
    const academy = await createSection(request, token, { name: 'Akademia 1511' })
    const pool = await createSection(request, token, { name: 'Basen 1511', discipline: 'swimming' })
    const swimming = await sectionAgeCategoryOptions(request, token, pool)
    const football = await sectionAgeCategoryOptions(request, token, academy)
    const swimmingEntry = String(swimming.body?.items.find((item) => item.label === 'Dzieci 9–10')?.id)
    const orlik = String(football.body?.items.find((item) => item.value === 'orlik')?.id)
    const dolphins = await createGroup(request, token, {
      sectionId: pool,
      name: 'Delfinki 1511',
      kind: 'class_group',
      ageCategoryEntryId: swimmingEntry,
    })
    const team = await createGroup(request, token, {
      sectionId: academy,
      name: 'Orliki 1511',
      kind: 'team',
      ageCategoryEntryId: orlik,
    })

    // pl, phone: the class group moved to the football section loses its category with the kind notice.
    await setLocale(page, 'pl')
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/backend/groups/groups/${dolphins}?tab=details`)
    await expect(page.locator('[data-crud-field-id="ageCategoryEntryId"]')).toHaveCount(1)
    await expect(page.getByTestId('group-age-category-cleared')).toHaveCount(0)
    await pick(page, 'sectionId', 'Akademia 1511')
    const notice = page
      .getByRole('status')
      .filter({ hasText: uiTextIn('pl', 'groups.groups.fields.ageCategory.clearedForKind') })
    await expect(notice).toBeVisible()
    await expect(notice).toHaveAttribute('data-testid', 'group-age-category-cleared')
    await expect(page.locator('[data-crud-field-id="ageCategoryEntryId"]')).toHaveCount(0)
    await expectNoPageOverflow(page)
    await save(page)
    await expect.poll(async () => (await getGroup(request, token, dolphins)).body?.sectionId).toBe(academy)
    expect((await getGroup(request, token, dolphins)).body?.ageCategoryEntryId ?? null).toBeNull()

    // en, desktop: the team moved to the swimming section keeps the field and the discipline notice (unchanged).
    await setLocale(page, 'en')
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(`/backend/groups/groups/${team}?tab=details`)
    await expect(page.locator('[data-crud-field-id="ageCategoryEntryId"]')).toHaveCount(1)
    await pick(page, 'sectionId', 'Basen 1511')
    await expect(page.getByTestId('group-age-category-cleared')).toHaveText(
      uiTextIn('en', 'groups.groups.fields.ageCategory.cleared'),
    )
    await expect(page.locator('[data-crud-field-id="ageCategoryEntryId"]')).toHaveCount(1)
    // Picking a category of the new section ends the notice.
    await pick(page, 'ageCategoryEntryId', 'Dzieci 9–10')
    await expect(page.getByTestId('group-age-category-cleared')).toHaveCount(0)
    await save(page)
    await expect.poll(async () => (await getGroup(request, token, team)).body?.ageCategoryName).toBe('Dzieci 9–10')
  } finally {
    await club.cleanup()
  }
})
