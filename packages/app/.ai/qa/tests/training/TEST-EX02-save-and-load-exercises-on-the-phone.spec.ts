import { expect, test } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { getAuthToken } from '../_fixtures/auth'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { call, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { ownOutline, uniqueTopic } from '../_fixtures/library'
import { uiText } from '../_fixtures/ui-text'

// Exercise library spec TEST-EX02 (REQ-EX01, REQ-EX02, J-EX01, J-EX02; E52-S02, #1690): on a 375 px phone the coach of
// Żaki saves the main exercise of an outline for the club with a topic and the warm-up exercise as their own, loads the
// club exercise into the warm-up of another outline from "Add from library" (the copy shows its credit), and edits and
// deletes an exercise on its page; the pool instructor sees the club exercise only. The exercises page and the sheet
// pass axe in Polish and English, light and dark, without overflowing the phone.
test.describe.configure({ timeout: 360_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

test('TEST-EX02 a coach saves exercises from an outline and loads one into another outline on the phone', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(360_000)
  const club = await createClub(request, 'test-ex02')
  try {
    const family = await familyFor(request, club)
    const source = await ownOutline(request, family.coach.token, uniqueTopic('Źródło'))
    const target = await ownOutline(request, family.coach.token, uniqueTopic('Cel'))

    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    const password = await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    const coach = await getAuthToken(request, family.coach.email, password)

    // --- Save the main exercise for the club, with a topic ---
    await page.goto(`/club/training/outlines/${source.id}`)
    await page.getByTestId('training-part-main').getByTestId('training-exercise-save-to-library').click()
    const form = page.getByTestId('training-save-exercise-form')
    await expect(form.getByTestId('training-exercise-form-name')).toHaveValue('Gra 1×1 na małe bramki')
    await expect(form.getByTestId('training-exercise-form-parts').locator('input[data-value="main"]')).toBeChecked()
    await form.getByTestId('training-exercise-form-topics').locator('input[data-value="dribbling_1v1"]').check()
    await form.getByTestId('training-exercise-form-for-club').check()
    await form.getByTestId('training-save-exercise-submit').click()
    await expect(form).toBeHidden()
    // The warm-up exercise as the coach's own; a cleared name shows the problem at its field first.
    await page.getByTestId('training-part-warm_up').getByTestId('training-exercise-save-to-library').click()
    await form.getByTestId('training-exercise-form-name').fill('')
    await form.getByTestId('training-save-exercise-submit').click()
    await expect(form.getByTestId('training-exercise-problems')).toBeVisible()
    await expect(form.getByTestId('training-exercise-form-name')).toHaveAttribute('aria-invalid', 'true')
    await form.getByTestId('training-exercise-form-name').fill('Rondo 4×1')
    await form.getByTestId('training-save-exercise-submit').click()
    await expect(form).toBeHidden()
    const listed = await call<{ items: { id: string; name: string; visibility: string }[] }>(
      request,
      'GET',
      '/api/training/exercises?sort=name',
      coach,
    )
    expect(listed.body?.items.map((item) => [item.name, item.visibility])).toEqual([
      ['Gra 1×1 na małe bramki', 'club'],
      ['Rondo 4×1', 'own'],
    ])
    const theirs = await call<{ items: { name: string }[] }>(
      request,
      'GET',
      '/api/training/exercises',
      family.instructor.token,
    )
    expect(theirs.body?.items.map((item) => item.name)).toEqual(['Gra 1×1 na małe bramki'])

    // --- Load the club exercise into the warm-up of the other outline ---
    await page.goto(`/club/training/outlines/${target.id}`)
    await page.getByTestId('training-add-from-library-warm_up').click()
    const sheet = page.getByRole('dialog')
    await expect(sheet.getByTestId('training-library-search')).toBeFocused()
    // Opened from the warm-up, the sheet filters by it: only the own warm-up exercise; the club one fits the main part.
    await expect(sheet.getByTestId('training-library-exercise-name')).toHaveText(['Rondo 4×1'])
    await sheet.getByTestId('training-library-part-filter').uncheck()
    await sheet.getByTestId('training-library-search').fill('bramki')
    await expect(sheet.getByTestId('training-library-exercise')).toHaveCount(1)
    await sheet.getByTestId('training-library-exercise-add').click()
    await expect(sheet).toBeHidden()
    const warmUp = page.getByTestId('training-part-warm_up').getByTestId('training-exercise-editor')
    await expect(warmUp).toHaveCount(2)
    await expect(warmUp.nth(1).getByTestId('training-exercise-name')).toHaveValue('Gra 1×1 na małe bramki')
    await expect(warmUp.nth(1).getByTestId('training-exercise-origin')).toBeVisible()

    // --- Edit and delete on the exercise page ---
    const own = listed.body?.items.find((item) => item.name === 'Rondo 4×1')
    await page.goto(`/club/training/exercises/${String(own?.id)}`)
    await page.getByTestId('training-exercise-form-name').fill('Rondo 5×2')
    await page.getByTestId('training-exercise-form-save').click()
    await expect(page.getByTestId('training-exercise-title')).toHaveText('Rondo 5×2')
    await page.getByRole('button', { name: uiText('training.editor.delete', { exact: true }) }).click()
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: uiText('training.editor.delete', { exact: true }) })
      .click()
    await expect(page).toHaveURL(/\/club\/training\/exercises$/)
    await expect(page.getByTestId('training-exercise-row')).toHaveCount(1)

    // --- Both languages, light and dark: the list and the sheet ---
    await prepareForAccessibilityScan(page)
    for (const locale of ['en', 'pl'] as const) {
      await page.context().addCookies([{ name: 'locale', value: locale, url: new URL(page.url()).origin }])
      await page.goto('/club/training/exercises')
      expect(
        await scanInColorSchemes(page, testInfo, `/club/training/exercises (${locale})`, async () => {
          await expect(page.getByTestId('training-exercise-row')).toHaveCount(1)
        }),
      ).toEqual({})
      await page.emulateMedia({ colorScheme: 'light' })
      await expectNoPageOverflow(page)
      await page.setViewportSize({ width: 375, height: 812 })
      await page.goto(`/club/training/outlines/${target.id}`)
      expect(
        // The scan reloads the page for each scheme: the sheet is opened again each time.
        await scanInColorSchemes(page, testInfo, `library sheet (${locale})`, async () => {
          await page.getByTestId('training-add-from-library-main').click()
          await expect(page.getByRole('dialog').getByTestId('training-library-exercise')).toHaveCount(1)
        }),
      ).toEqual({})
      await page.emulateMedia({ colorScheme: 'light' })
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toBeHidden()
    }
  } finally {
    await club.cleanup()
  }
})
