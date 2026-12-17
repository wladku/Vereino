import { expect, test } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { call, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { ownOutline, uniqueTopic } from '../_fixtures/library'
import { uiText } from '../_fixtures/ui-text'

// Exercise library spec TEST-EX04 (REQ-EX02, REQ-EX08; E52-S02, #1690): in the back office the club administrator loads
// a coach's club exercise into the main part of an outline from "Add from library" with the same result as on the
// phone (a copy with its origin), and on `/backend/training/exercises` makes a coach's own exercise a club exercise.
test.describe.configure({ timeout: 300_000 })

test('TEST-EX04 the administrator loads an exercise in the panel and makes an own exercise a club one', async ({
  page,
  request,
}) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'test-ex04')
  try {
    const family = await familyFor(request, club)
    const coach = family.coach.token
    const created = await call<{ id: string }>(request, 'POST', '/api/training/exercises', coach, {
      data: { name: 'Szybkie podania w trójkącie', minutes: 12, parts: ['main'], visibility: 'club' },
    })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const own = await call<{ id: string }>(request, 'POST', '/api/training/exercises', coach, {
      data: { name: 'Moje rozciąganie', minutes: 8, parts: ['cool_down'] },
    })
    expect(own.status, JSON.stringify(own.body)).toBe(201)
    const outline = await ownOutline(request, coach, uniqueTopic('Panel'))

    await page.setViewportSize({ width: 1280, height: 900 })
    await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    await page.goto(`/backend/training/outlines/${outline.id}`)
    const panel = page.getByTestId('training-backend-exercise-library')
    await panel.getByTestId('training-add-from-library-main').click()
    const sheet = page.getByRole('dialog')
    await expect(sheet.getByTestId('training-library-exercise')).toHaveCount(1)
    await sheet.getByTestId('training-library-exercise-add').click()
    await expect(sheet).toBeHidden()
    await expect(panel.getByText('Szybkie podania w trójkącie', { exact: true })).toBeVisible()
    const read = await call<{ parts: { main: { name: string; origin?: { kind: string; ref?: string } }[] } }>(
      request,
      'GET',
      `/api/training/outlines/${outline.id}`,
      // The browser sign-in ended the administrator's API token (lesson `sign-in-browser-ends-the-api-token`).
      coach,
    )
    expect(read.body?.parts.main.at(-1)).toMatchObject({
      name: 'Szybkie podania w trójkącie',
      origin: { kind: 'club', ref: created.body?.id },
    })

    // The administrator's list holds the coach's own exercise too; "Make a club exercise" shares it with the club.
    await page.goto('/backend/training/exercises')
    const row = page.getByRole('row').filter({ hasText: 'Moje rozciąganie' })
    await expect(row).toBeVisible()
    await row.getByRole('button').last().click()
    await page.getByRole('menuitem', { name: uiText('training.exercises.actions.makeClub', { exact: true }) }).click()
    await expect
      .poll(async () => {
        const one = await call<{ visibility: string }>(
          request,
          'GET',
          `/api/training/exercises/${String(own.body?.id)}`,
          coach,
        )
        return one.body?.visibility
      })
      .toBe('club')
  } finally {
    await club.cleanup()
  }
})
