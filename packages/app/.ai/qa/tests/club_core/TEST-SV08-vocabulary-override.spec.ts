import { expect, test, type Page } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { expectNoPageOverflow } from '../_fixtures/axe'
import { OPTIMISTIC_LOCK_HEADER, call, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { getSection, updateSection } from '../_fixtures/disciplines'
import { updateClubSettings } from '../_fixtures/members'
import { uiText, uiTextIn } from '../_fixtures/ui-text'
import { mixedClub, vocabularyOf } from '../_fixtures/vocabulary'

// TEST-SV08 (section vocabulary spec phase 4, REQ-SV11, J-SV04 step 2, AC-SV08; #1740): the club override of the
// words for people. In the mixed club of TEST-SV03 (football, swimming, other) the administrator sets the swimming
// section to `sport` and back, then the club-wide wording to `sport` and back, through `PUT /api/club_core/sections`
// and `PUT /api/club_core/settings`; the vocabulary map follows; an unknown id answers 422
// `section_vocabulary_unknown` / `club_vocabulary_unknown` at the field; a stale lock token answers 409. In the browser
// (pl and en, desktop and 375 px) the section form and the club settings page offer the select, and after the
// club-wide wording is set to `sport` the people list says "Trener" again while the sections keep their own words.
test.describe.configure({ timeout: 420_000 })

/** Picks an option of a native select of a `CrudForm` field once its options have loaded. */
async function pick(page: Page, fieldId: string, label: string): Promise<void> {
  await expect(async () => {
    const select = page.locator(`[data-crud-field-id="${fieldId}"] select`)
    const labels = await select.locator('option').allTextContents()
    expect(labels).toContain(label)
    await select.selectOption({ label }, { timeout: 2_000 })
  }).toPass({ timeout: 30_000 })
}

async function setLocale(page: Page, locale: 'en' | 'pl'): Promise<void> {
  const response = await page.request.post('/api/auth/locale', { data: { locale } })
  expect(response.ok()).toBe(true)
}

const VOCABULARY_LABELS = ['sport', 'instruction', 'classes'].map((id) => `club_core.vocabulary.${id}`)

test('TEST-SV08 the administrator overrides a section’s and the club-wide words; unknown ids answer 422', async ({
  page,
  request,
}) => {
  test.setTimeout(420_000)
  const club = await createClub(request, 'test-sv08')
  try {
    const family = await mixedClub(request, club)
    const sectionWords = async () =>
      new Map((await vocabularyOf(request, club.adminToken)).sections.map((row) => [row.sectionId, row.vocabulary]))

    // Before any override: the disciplines' words, `classes` for the mixed club.
    expect((await vocabularyOf(request, club.adminToken)).club).toBe('classes')
    expect((await sectionWords()).get(family.pool)).toBe('instruction')
    expect((await getSection(request, club.adminToken, family.pool))?.vocabulary ?? null).toBeNull()

    // The swimming section speaks `sport`: the update and the list answer it, the map follows.
    const toSport = await updateSection(request, club.adminToken, { id: family.pool, vocabulary: 'sport' })
    expect(toSport.status, JSON.stringify(toSport.body)).toBe(200)
    expect((toSport.body as { vocabulary?: string | null }).vocabulary).toBe('sport')
    expect((await getSection(request, club.adminToken, family.pool))?.vocabulary).toBe('sport')
    expect((await sectionWords()).get(family.pool)).toBe('sport')
    // The swimmer's map: the pool section and the participant's words are `sport` now.
    const swimmer = await vocabularyOf(request, family.swimmer.token)
    expect(swimmer.sections).toEqual([{ sectionId: family.pool, vocabulary: 'sport' }])
    expect(swimmer.person.participant).toBe('sport')

    // An unknown id: 422 at the field; nothing changes.
    const unknownSection = await updateSection(request, club.adminToken, { id: family.pool, vocabulary: 'pirate' })
    expect(unknownSection.status).toBe(422)
    expect(unknownSection.body?.code ?? unknownSection.body?.error).toBe('section_vocabulary_unknown')
    expect(Object.keys(unknownSection.body?.fieldErrors ?? {})).toEqual(['vocabulary'])
    expect((await sectionWords()).get(family.pool)).toBe('sport')

    // A stale lock token: 409, the stored words stay.
    const stale = (await getSection(request, club.adminToken, family.pool))?.updatedAt
    expect((await updateSection(request, club.adminToken, { id: family.pool, description: 'Basen 25 m' })).status).toBe(
      200,
    )
    const conflict = await call(request, 'PUT', '/api/club_core/sections', club.adminToken, {
      data: { id: family.pool, vocabulary: 'classes' },
      headers: { [OPTIMISTIC_LOCK_HEADER]: String(stale) },
    })
    expect(conflict.status).toBe(409)
    expect((await sectionWords()).get(family.pool)).toBe('sport')

    // Back to the discipline's default.
    expect((await updateSection(request, club.adminToken, { id: family.pool, vocabulary: null })).status).toBe(200)
    expect((await sectionWords()).get(family.pool)).toBe('instruction')

    // The club-wide wording: `sport` wins over the derived `classes`; the sections keep their own words.
    const clubSport = await updateClubSettings(request, club.adminToken, { clubVocabulary: 'sport' })
    expect(clubSport.status, JSON.stringify(clubSport.body)).toBe(200)
    expect((clubSport.body as { clubVocabulary?: string | null }).clubVocabulary).toBe('sport')
    const overridden = await vocabularyOf(request, club.adminToken)
    expect(overridden.club).toBe('sport')
    expect(new Map(overridden.sections.map((row) => [row.sectionId, row.vocabulary])).get(family.pool)).toBe(
      'instruction',
    )
    // The instructor coaches in football and swimming: the sections differ, so the club's words — now `sport`.
    expect((await vocabularyOf(request, family.instructor.token)).person.coach).toBe('sport')

    const unknownClub = await updateClubSettings(request, club.adminToken, { clubVocabulary: 'pirate' })
    expect(unknownClub.status).toBe(422)
    const unknownClubBody = unknownClub.body as { code?: string; error?: string; fieldErrors?: Record<string, string> }
    expect(unknownClubBody.code ?? unknownClubBody.error).toBe('club_vocabulary_unknown')
    expect(Object.keys(unknownClubBody.fieldErrors ?? {})).toEqual(['clubVocabulary'])
    expect((await vocabularyOf(request, club.adminToken)).club).toBe('sport')

    // Back to the derived rule.
    expect((await updateClubSettings(request, club.adminToken, { clubVocabulary: null })).status).toBe(200)
    expect((await vocabularyOf(request, club.adminToken)).club).toBe('classes')

    // The browser: the administrator sets the words in the forms (J-SV04 step 2).
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 1280, height: 900 })
    // The browser sign-in ends the administrator's API tokens (lesson `sign-in-browser-ends-the-api-token`).
    const password = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    club.adminToken = await getAuthToken(request, club.tenant.email, password)

    for (const locale of ['pl', 'en'] as const) {
      await setLocale(page, locale)
      // The section form offers the discipline default and the three vocabularies.
      await page.goto(`/backend/club/sections/${family.pool}/edit`)
      const select = page.locator('[data-crud-field-id="vocabulary"] select')
      await expect(select.locator('option')).toHaveText([
        uiTextIn(locale, 'club_core.vocabulary.disciplineDefault'),
        ...VOCABULARY_LABELS.map((key) => uiTextIn(locale, key)),
      ])
      await expect(select.locator('option:checked')).toHaveText(
        uiTextIn(locale, 'club_core.vocabulary.disciplineDefault'),
      )
      // The club settings page offers "Automatic" and the three vocabularies.
      await page.goto('/backend/club/settings')
      const clubSelect = page.locator('[data-crud-field-id="clubVocabulary"] select')
      await expect(clubSelect.locator('option')).toHaveText([
        uiTextIn(locale, 'club_core.vocabulary.auto'),
        ...VOCABULARY_LABELS.map((key) => uiTextIn(locale, key)),
      ])
      await expect(clubSelect.locator('option:checked')).toHaveText(uiTextIn(locale, 'club_core.vocabulary.auto'))
    }

    // pl: the swimming section speaks `classes` through its form; the round trip keeps the choice.
    await setLocale(page, 'pl')
    await page.goto(`/backend/club/sections/${family.pool}/edit`)
    await pick(page, 'vocabulary', uiTextIn('pl', 'club_core.vocabulary.classes'))
    await page
      .getByRole('button', { name: uiText('club_core.common.save', { exact: true }) })
      .first()
      .click()
    await expect(page.getByText(uiTextIn('pl', 'club_core.sections.flash.saved'))).toBeVisible()
    await expect.poll(async () => (await getSection(request, club.adminToken, family.pool))?.vocabulary).toBe('classes')
    await page.reload()
    await expect(page.locator('[data-crud-field-id="vocabulary"] select option:checked')).toHaveText(
      uiTextIn('pl', 'club_core.vocabulary.classes'),
    )

    // The people list says "Prowadzący" (the derived `classes`) before the club-wide override …
    const coachRow = () => page.getByRole('row').filter({ hasText: 'Instruktor Irena' })
    await page.goto('/backend/people/persons')
    await expect(
      coachRow().getByText(uiTextIn('pl', 'people.persons.roleBadges.coach__classes'), { exact: true }),
    ).toBeVisible()

    // … and "Trener" after it, set on the club settings page (375 px: the select fits the phone).
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/backend/club/settings')
    await pick(page, 'clubVocabulary', uiTextIn('pl', 'club_core.vocabulary.sport'))
    await expectNoPageOverflow(page)
    await page
      .getByRole('button', { name: uiText('club_core.settings.save', { exact: true }) })
      .first()
      .click()
    await expect.poll(async () => (await vocabularyOf(request, club.adminToken)).club).toBe('sport')
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/backend/people/persons')
    await expect(
      coachRow().getByText(uiTextIn('pl', 'people.persons.roleBadges.coach'), { exact: true }),
    ).toBeVisible()
    // The sections keep their own words: the pool section's `classes`, the football section's `sport`.
    const words = await sectionWords()
    expect(words.get(family.pool)).toBe('classes')
    expect(words.get(family.academy)).toBe('sport')

    // en: the people list follows the club-wide `sport` too.
    await setLocale(page, 'en')
    await page.goto('/backend/people/persons')
    await expect(
      coachRow().getByText(uiTextIn('en', 'people.persons.roleBadges.coach'), { exact: true }),
    ).toBeVisible()
  } finally {
    await club.cleanup()
  }
})
