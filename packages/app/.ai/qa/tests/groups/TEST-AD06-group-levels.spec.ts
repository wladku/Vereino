import { expect, test, type Page } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { call, createClub, uniqueSuffix } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import {
  OTHER_LEVELS,
  SWIMMING_LEVELS,
  createSection,
  levelId,
  levelOptions,
  sectionAgeCategoryOptions,
  updateSection,
} from '../_fixtures/disciplines'
import { createGroup, getGroup, listGroups, seedAgeCategories, updateGroup } from '../_fixtures/groups'
import { publicGet, publish, putSectionPublic } from '../_fixtures/publication'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// Issue #1502 (any-discipline spec phase 2, TEST-AD06; J-AD01 step 4; REQ-AD05, AC-AD04): a swimming section's groups
// pick a level of the swimming level dictionary next to the free-text label; the group list shows "category · level"
// and filters by level, the record names it, the public catalogue shows it and filters its cards by it. A level of
// another discipline or of a football section is refused (422 `level_not_in_discipline`); a group with only a level
// blocks a discipline change (409 `section_discipline_in_use`); a move to another discipline clears the level. The
// group form's level picker, the list and the public page are checked in the browser in pl and en, at 375 px and on
// the desktop, light and dark (axe).
test.describe.configure({ timeout: 420_000 })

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

test('TEST-AD06 swimming groups carry a level: list, record and public catalogue show and filter it', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(420_000)
  const club = await createClub(request, 'test-ad06-group-levels')
  try {
    page.setDefaultTimeout(30_000)
    const admin = club.adminToken
    seedAgeCategories(club)
    const pool = await createSection(request, admin, { name: 'Basen AD06', discipline: 'swimming' })
    const football = await createSection(request, admin, { name: 'Piłka AD06' })
    const chess = await createSection(request, admin, { name: 'Szachy AD06', discipline: 'other' })

    // The pickers: the section's discipline levels in the template's order; football has none; all of them without a
    // section (the list's filter), each naming its discipline.
    const poolLevels = await levelOptions(request, admin, { sectionId: pool })
    expect(poolLevels.status).toBe(200)
    expect(poolLevels.body).toMatchObject({ discipline: 'swimming', hasLevels: true })
    expect(poolLevels.body?.items.map((item) => item.label)).toEqual(SWIMMING_LEVELS)
    expect((await levelOptions(request, admin, { sectionId: football })).body).toEqual({
      items: [],
      discipline: 'football',
      hasLevels: false,
    })
    const all = await levelOptions(request, admin)
    expect(all.body?.items.map((item) => [item.discipline, item.label])).toEqual([
      ...SWIMMING_LEVELS.map((label) => ['swimming', label]),
      ...OTHER_LEVELS.map((label) => ['other', label]),
    ])
    expect((await levelOptions(request, admin, { discipline: 'chess' })).body?.code).toBe(
      'age_category_discipline_unknown',
    )
    const beginners = await levelId(request, admin, pool, 'Początkujący')
    const advanced = await levelId(request, admin, pool, 'Zaawansowany')
    const middle = await levelId(request, admin, pool, 'Średniozaawansowany')
    const otherBeginners = await levelId(request, admin, chess, 'Początkujący')
    const kids = (await sectionAgeCategoryOptions(request, admin, pool)).body?.items.find(
      (item) => item.label === 'Dzieci 9–10',
    )?.id

    // J-AD01 step 3–4: "Delfinki" with a category and a level; the free-text label is still saved.
    const dolphins = await createGroup(request, admin, {
      sectionId: pool,
      name: 'Delfinki',
      kind: 'class_group',
      ageCategoryEntryId: kids,
      levelEntryId: beginners,
      levelLabel: 'grupa poranna',
    })
    const sharks = await createGroup(request, admin, {
      sectionId: pool,
      name: 'Rekiny',
      kind: 'class_group',
      levelEntryId: advanced,
    })
    const record = (await getGroup(request, admin, dolphins)).body
    expect(record).toMatchObject({
      levelEntryId: beginners,
      levelName: 'Początkujący',
      levelLabel: 'grupa poranna',
      ageCategoryName: 'Dzieci 9–10',
    })

    // The list shows the level and filters by it.
    const filtered = await listGroups(request, admin, `&levelEntryId=${beginners}`)
    expect(filtered.status).toBe(200)
    expect(filtered.items.map((item) => item.name)).toEqual(['Delfinki'])
    expect(filtered.items[0]).toMatchObject({ levelEntryId: beginners, levelName: 'Początkujący' })

    // A level of another discipline, of a football section or an unknown id is refused.
    const wrongDiscipline = await call<{ code?: string }>(request, 'POST', '/api/groups/groups', admin, {
      data: { sectionId: pool, name: 'Zła dyscyplina', kind: 'class_group', levelEntryId: otherBeginners },
    })
    expect(wrongDiscipline.status).toBe(422)
    expect(wrongDiscipline.body?.code).toBe('level_not_in_discipline')
    const onFootball = await call<{ code?: string }>(request, 'POST', '/api/groups/groups', admin, {
      data: { sectionId: football, name: 'Orliki z poziomem', kind: 'team', levelEntryId: beginners },
    })
    expect(onFootball.status).toBe(422)
    expect(onFootball.body?.code).toBe('level_not_in_discipline')
    const unknown = await call<{ code?: string }>(request, 'POST', '/api/groups/groups', admin, {
      data: {
        sectionId: pool,
        name: 'Nieznany poziom',
        kind: 'class_group',
        levelEntryId: '00000000-0000-4000-8000-000000000001',
      },
    })
    expect(unknown.status).toBe(422)
    expect(unknown.body?.code).toBe('groups_reference_invalid')

    // A group with only a level blocks the section's discipline change (Q-AD05); cleared, the change passes.
    const lanes = await createSection(request, admin, { name: 'Basen sportowy AD06', discipline: 'swimming' })
    const lanesGroup = await createGroup(request, admin, {
      sectionId: lanes,
      name: 'Tory',
      kind: 'class_group',
      levelEntryId: advanced,
    })
    const blocked = await updateSection(request, admin, { id: lanes, discipline: 'football' })
    expect(blocked.status).toBe(409)
    expect(blocked.body?.code).toBe('section_discipline_in_use')
    expect(blocked.body?.details?.groups).toBe(1)
    const lanesRow = (await getGroup(request, admin, lanesGroup)).body
    expect(
      (await updateGroup(request, admin, { id: lanesGroup, levelEntryId: null }, lanesRow?.updatedAt)).status,
    ).toBe(200)
    expect((await updateSection(request, admin, { id: lanes, discipline: 'football' })).status).toBe(200)

    // A group moved to a section of another discipline loses its level.
    const moved = await createGroup(request, admin, {
      sectionId: pool,
      name: 'Przenoszona',
      kind: 'class_group',
      levelEntryId: middle,
    })
    const movedRow = (await getGroup(request, admin, moved)).body
    expect((await updateGroup(request, admin, { id: moved, sectionId: chess }, movedRow?.updatedAt)).status).toBe(200)
    expect((await getGroup(request, admin, moved)).body).toMatchObject({ levelEntryId: null, levelName: null })

    // The public catalogue names the level on each public card.
    const slug = `ad06-${uniqueSuffix()}`
    expect((await putSectionPublic(request, admin, pool, { isPublic: true, publicSlug: 'basen' })).status).toBe(200)
    await publish(request, admin, slug, ['description_schedule'])
    for (const id of [dolphins, sharks]) {
      const row = (await getGroup(request, admin, id)).body
      expect((await updateGroup(request, admin, { id, isPublic: true }, row?.updatedAt)).status).toBe(200)
    }
    const sectionPage = await publicGet(request, `/api/club_core/public/${slug}/sections/basen`)
    expect(sectionPage.status).toBe(200)
    const cards = (sectionPage.body as { blocks: { groups?: { items: { name: string; levelName: string | null }[] } } })
      .blocks.groups?.items
    expect(cards?.map((card) => [card.name, card.levelName])).toEqual([
      ['Delfinki', 'Początkujący'],
      ['Rekiny', 'Zaawansowany'],
    ])

    // Browser: the list (pl, phone) shows "category · level" and filters by level through the URL.
    await prepareForAccessibilityScan(page)
    const password = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    const token = await getAuthToken(request, club.tenant.email, password)
    const violations: Record<string, unknown> = {}
    await setLocale(page, 'pl')
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/backend/groups/groups')
    const dolphinsRow = page.getByRole('row').filter({ has: page.getByRole('link', { name: 'Delfinki' }) })
    await expect(dolphinsRow).toContainText('Dzieci 9–10 · Początkujący')
    await page.goto(`/backend/groups/groups?levelEntryId=${beginners}`)
    await expect(page.getByRole('link', { name: 'Delfinki' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Rekiny' })).toHaveCount(0)
    await expectNoPageOverflow(page)
    Object.assign(
      violations,
      await scanInColorSchemes(
        page,
        testInfo,
        'groups list by level',
        async () => {
          await expect(page.getByRole('link', { name: 'Delfinki' })).toBeVisible()
        },
        { platformBaseline: true },
      ),
    )
    await page.emulateMedia({ colorScheme: 'light' })

    // The group form (desktop): the level picker offers the swimming levels and saves another one.
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(`/backend/groups/groups/${sharks}?tab=details`)
    const levelSelect = page.locator('[data-crud-field-id="levelEntryId"] select')
    await expect(levelSelect.locator('option:checked')).toHaveText('Zaawansowany')
    await pick(page, 'levelEntryId', 'Średniozaawansowany')
    await page
      .getByRole('button', { name: uiText('groups.common.save', { exact: true }) })
      .first()
      .click()
    await expect.poll(async () => (await getGroup(request, token, sharks)).body?.levelName).toBe('Średniozaawansowany')
    // A football group's form shows no level picker (J-AD04).
    const team = await createGroup(request, token, { sectionId: football, name: 'Orliki AD06', kind: 'team' })
    await page.goto(`/backend/groups/groups/${team}?tab=details`)
    await expect(page.locator('[data-crud-field-id="levelEntryId"]')).toHaveCount(0)

    // The public section page (phone): the level filter keeps the cards of one level.
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/p/${slug}/sections/basen`)
    const filter = page.getByRole('group', { name: uiTextIn('pl', 'club_core.public.classes.levels.label') })
    await expect(filter.getByRole('button')).toHaveText([
      uiTextIn('pl', 'club_core.public.classes.levels.all'),
      'Początkujący',
      'Średniozaawansowany',
    ])
    await expect(page.getByTestId(`public-group-${dolphins}`)).toBeVisible()
    await expect(page.getByTestId(`public-group-${sharks}`)).toBeVisible()
    await filter.getByRole('button', { name: 'Początkujący' }).click()
    await expect(filter.getByRole('button', { name: 'Początkujący' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId(`public-group-${dolphins}`)).toBeVisible()
    await expect(page.getByTestId(`public-group-${sharks}`)).toHaveCount(0)
    await expect(page.getByTestId(`public-group-${dolphins}`).getByTestId('public-group-level')).toHaveText(
      'Początkujący',
    )
    await expectNoPageOverflow(page)
    Object.assign(
      violations,
      await scanInColorSchemes(page, testInfo, 'public section by level', async () => {
        await expect(filter).toBeVisible()
      }),
    )
    await page.emulateMedia({ colorScheme: 'light' })

    // English: the public filter in the other catalog.
    await setLocale(page, 'en')
    await page.goto(`/p/${slug}/sections/basen`)
    await expect(
      page
        .getByRole('group', { name: uiTextIn('en', 'club_core.public.classes.levels.label') })
        .getByRole('button', { name: uiTextIn('en', 'club_core.public.classes.levels.all') }),
    ).toBeVisible()
    expect(violations).toEqual({})
  } finally {
    await club.cleanup()
  }
})
