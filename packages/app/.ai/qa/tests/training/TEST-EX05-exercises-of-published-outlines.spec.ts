import { expect, test } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { getAuthToken } from '../_fixtures/auth'
import { OPTIMISTIC_LOCK_HEADER, call, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import {
  closeSessionWith,
  ensureLibrary,
  outlineContent,
  ownOutline,
  publishOutline,
  uniqueTopic,
} from '../_fixtures/library'
import { uiText } from '../_fixtures/ui-text'

// Exercise library spec TEST-EX05 (REQ-EX03, REQ-EX04, DD-EX04, DD-EX05, BR-EX2, BR-EX2a; E52-S03, #1723): club A shares
// an Orlik outline with clubs on Vereino; club B finds its main exercise in the library's exercises by text, with the
// outline's credit and no club A id; part, age category and discipline filters keep or drop it, a topic filter leaves
// outline exercises out. Club B loads it into an outline (a copy with the `outline` origin), on the phone too from the
// sheet's "Library" tab. Club B rates the outline after a use and the ref still loads (a rating is no change of the
// exercise). Club A edits the exercise and shares again: the old ref answers 409 `exercise_changed`. Club A withdraws the
// outline: its exercises are gone from the search on the next request and the ref answers 404. The sheet's "Library"
// tab passes axe in both languages, light and dark, at 375 px.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

type LibraryExercise = {
  ref: string
  source: string
  entryId: string
  part: string
  index: number
  name: string
  minutes: number
  topic: string
  ageCategory: string
  discipline: string
  clubName: string
  averageRating: number | null
  ownClub: boolean
}
type Page = { items: LibraryExercise[]; total: number; code?: string }
type OutlineView = {
  id: string
  updatedAt: string
  parts: Record<string, { name: string; minutes: number; origin?: { kind: string; ref?: string; clubName: string } }[]>
}

test('TEST-EX05 exercises of listed outlines are found, loaded, refused when changed and gone when withdrawn', async ({
  request,
  page,
}, testInfo) => {
  test.setTimeout(600_000)
  ensureLibrary()
  const clubA = await createClub(request, 'test-ex05-a')
  const clubB = await createClub(request, 'test-ex05-b')
  try {
    const familyA = await familyFor(request, clubA)
    const familyB = await familyFor(request, clubB)
    const topic = uniqueTopic('Pressing')
    const name = `Pressing w trójkach ${topic.slice(-6)}`
    const search = (token: string, query: Record<string, string>) =>
      call<Page>(request, 'GET', `/api/training/library/exercises?${new URLSearchParams(query).toString()}`, token)

    // --- Club A shares an Orlik outline whose main exercise is unique ---
    const content = outlineContent(topic)
    const created = await call<{ id: string; updatedAt: string }>(
      request,
      'POST',
      '/api/training/outlines',
      familyA.coach.token,
      {
        data: {
          ...content,
          ageCategory: 'Orlik (U10–U11)',
          parts: { ...content.parts, main: [{ ...content.parts.main[0], name }] },
        },
      },
    )
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const outlineA = String(created.body?.id)
    const shared = await publishOutline(request, familyA.coach.token, outlineA, {
      visibility: 'clubs',
      acceptTerms: true,
    })
    expect(shared.status, JSON.stringify(shared.body)).toBe(201)
    const entryId = String(shared.body?.entryId)

    // --- Club B finds the exercise: the outline's credit, no club A id ---
    const found = await search(familyB.coach.token, { q: name })
    expect(found.status, JSON.stringify(found.body)).toBe(200)
    expect(found.body?.total).toBe(1)
    const exercise = found.body?.items[0] as LibraryExercise
    expect(exercise).toMatchObject({
      source: 'outline',
      entryId,
      part: 'main',
      index: 0,
      name,
      topic,
      ageCategory: 'Orlik (U10–U11)',
      discipline: 'football',
      ownClub: false,
    })
    expect(exercise.clubName.length).toBeGreaterThan(0)
    const text = JSON.stringify(found.body)
    for (const id of [outlineA, familyA.coach.personId, clubA.tenant.organizationId, clubA.tenant.tenantId]) {
      expect(text, 'no club A id in the search').not.toContain(id)
    }
    const read = await call<LibraryExercise>(
      request,
      'GET',
      `/api/training/library/exercises/${exercise.ref}`,
      familyB.coach.token,
    )
    expect(read.status, JSON.stringify(read.body)).toBe(200)
    expect(read.body?.ref).toBe(exercise.ref)

    // --- Filters (BR-EX2a): part, age category and discipline match; topic, equipment and players leave it out ---
    const total = async (query: Record<string, string>) =>
      (await search(familyB.coach.token, { q: name, ...query })).body?.total
    expect(await total({ part: 'main' })).toBe(1)
    expect(await total({ part: 'warm_up' })).toBe(0)
    expect(await total({ ageCategory: 'orlik' })).toBe(1)
    expect(await total({ ageCategory: 'zak' })).toBe(0)
    expect(await total({ discipline: 'football', ageCategory: 'orlik' })).toBe(1)
    expect(await total({ discipline: 'swimming' })).toBe(0)
    expect(await total({ topic: 'passing_receiving' })).toBe(0)
    expect(await total({ players: '8' })).toBe(0)
    expect(await total({ source: 'starter' })).toBe(0)

    // --- Club B loads it into an outline: a copy with the `outline` origin and club A's name ---
    const target = await ownOutline(request, familyB.coach.token, uniqueTopic('Cel'))
    // Signing in on the phone ends the coach's API token (lesson `sign-in-browser-ends-the-api-token`).
    let tokenB = familyB.coach.token
    const load = async (ref: string, outlineUpdatedAt: string) =>
      call<{ updatedAt?: string; part?: string; index?: number; code?: string }>(
        request,
        'POST',
        `/api/training/outlines/${target.id}/exercises`,
        tokenB,
        { data: { part: 'warm_up', source: { kind: 'outline', ref }, outlineUpdatedAt } },
      )
    const loaded = await load(exercise.ref, target.updatedAt)
    expect(loaded.status, JSON.stringify(loaded.body)).toBe(201)
    expect(loaded.body).toMatchObject({ part: 'warm_up', index: 1 })
    const readTarget = async () =>
      (await call<OutlineView>(request, 'GET', `/api/training/outlines/${target.id}`, tokenB)).body as OutlineView
    const afterLoad = await readTarget()
    expect(afterLoad.parts.warm_up[1].name).toBe(name)
    expect(afterLoad.parts.warm_up[1].origin).toEqual({
      kind: 'outline',
      ref: exercise.ref,
      clubName: exercise.clubName,
    })

    // --- Another club rates the outline after a use: the ref still loads (DD-EX04) ---
    const copy = await call<{ id: string }>(
      request,
      'POST',
      `/api/training/library/${entryId}/copy`,
      familyB.coach.token,
    )
    expect(copy.status, JSON.stringify(copy.body)).toBe(201)
    await closeSessionWith(request, clubB, familyB, String(copy.body?.id))
    await expect
      .poll(
        async () =>
          (
            await call<{ status?: number }>(
              request,
              'PUT',
              `/api/training/library/${entryId}/rating`,
              familyB.coach.token,
              {
                data: { stars: 5 },
              },
            )
          ).status,
        { timeout: 60_000 },
      )
      .toBe(200)
    const rated = await search(familyB.coach.token, { q: name })
    expect(rated.body?.items[0]?.averageRating).toBe(5)
    expect(rated.body?.items[0]?.ref).toBe(exercise.ref)
    const again = await load(exercise.ref, afterLoad.updatedAt)
    expect(again.status, JSON.stringify(again.body)).toBe(201)

    // --- On the phone: the sheet's "Library" tab finds and adds it ---
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    const password = await signInBrowser(page, request, clubB, familyB.coach.userId, familyB.coach.email)
    const coachB = await getAuthToken(request, familyB.coach.email, password)
    tokenB = coachB
    await page.goto(`/club/training/outlines/${target.id}`)
    await page.getByTestId('training-add-from-library-cool_down').click()
    const sheet = page.getByRole('dialog')
    await sheet.getByRole('tab', { name: uiText('training.exercises.sheet.tabLibrary', { exact: true }) }).click()
    await expect(sheet.getByTestId('training-library-outline-search')).toBeFocused()
    // Opened from the cool-down, the tab filters by it: the main exercise shows once the part filter is cleared.
    await sheet.getByTestId('training-library-outline-search').fill(name)
    await expect(sheet.getByTestId('training-library-outline-empty')).toBeVisible()
    await sheet.getByTestId('training-library-outline-part-filter').uncheck()
    await expect(sheet.getByTestId('training-library-outline-exercise')).toHaveCount(1)
    await sheet.getByTestId('training-library-outline-exercise-add').click()
    await expect(sheet).toBeHidden()
    const coolDown = page.getByTestId('training-part-cool_down').getByTestId('training-exercise-editor')
    await expect(coolDown).toHaveCount(2)
    await expect(coolDown.nth(1).getByTestId('training-exercise-name')).toHaveValue(name)
    await expect(coolDown.nth(1).getByTestId('training-exercise-origin')).toBeVisible()

    // The "Library" tab passes axe in Polish and English, light and dark, without overflowing the phone.
    await prepareForAccessibilityScan(page)
    for (const locale of ['en', 'pl'] as const) {
      await page.context().addCookies([{ name: 'locale', value: locale, url: new URL(page.url()).origin }])
      await page.goto(`/club/training/outlines/${target.id}`)
      expect(
        // The scan reloads the page for each scheme: the sheet is opened again each time.
        await scanInColorSchemes(page, testInfo, `library tab (${locale})`, async () => {
          await page.getByTestId('training-add-from-library-main').click()
          const dialog = page.getByRole('dialog')
          await dialog
            .getByRole('tab', { name: uiText('training.exercises.sheet.tabLibrary', { exact: true }) })
            .click()
          await dialog.getByTestId('training-library-outline-search').fill(name)
          await expect(dialog.getByTestId('training-library-outline-exercise')).toHaveCount(1)
        }),
      ).toEqual({})
      await page.emulateMedia({ colorScheme: 'light' })
      await expectNoPageOverflow(page)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toBeHidden()
    }

    // --- Club A edits the exercise and shares again: the old ref is refused, the new one loads ---
    const outline = (
      await call<OutlineView & { parts: Record<string, unknown[]> }>(
        request,
        'GET',
        `/api/training/outlines/${outlineA}`,
        familyA.coach.token,
      )
    ).body as OutlineView
    const edited = await call(request, 'PUT', '/api/training/outlines', familyA.coach.token, {
      data: {
        id: outlineA,
        parts: { ...outline.parts, main: [{ ...outline.parts.main[0], minutes: 35 }] },
      },
      headers: { [OPTIMISTIC_LOCK_HEADER]: outline.updatedAt },
    })
    expect(edited.status, JSON.stringify(edited.body)).toBe(200)
    const republished = await publishOutline(request, familyA.coach.token, outlineA, { visibility: 'clubs' })
    expect(republished.status, JSON.stringify(republished.body)).toBe(200)
    const current = await readTarget()
    const stale = await load(exercise.ref, current.updatedAt)
    expect(stale.status, JSON.stringify(stale.body)).toBe(409)
    expect(stale.body?.code).toBe('exercise_changed')
    const staleRead = await call<{ code?: string }>(
      request,
      'GET',
      `/api/training/library/exercises/${exercise.ref}`,
      coachB,
    )
    expect(staleRead.status).toBe(409)
    const fresh = (await search(coachB, { q: name })).body?.items[0] as LibraryExercise
    expect(fresh.minutes).toBe(35)
    expect(fresh.ref).not.toBe(exercise.ref)

    // --- Club A withdraws the outline: its exercises are gone on the next request (exit gate) ---
    const withdrawn = await call(request, 'DELETE', `/api/training/outlines/${outlineA}/publish`, familyA.coach.token)
    expect(withdrawn.status, JSON.stringify(withdrawn.body)).toBe(200)
    expect((await search(coachB, { q: name })).body?.total).toBe(0)
    const gone = await call<{ code?: string }>(request, 'GET', `/api/training/library/exercises/${fresh.ref}`, coachB)
    expect(gone.status).toBe(404)
    const goneLoad = await call<{ code?: string }>(
      request,
      'POST',
      `/api/training/outlines/${target.id}/exercises`,
      coachB,
      { data: { part: 'main', source: { kind: 'outline', ref: fresh.ref }, outlineUpdatedAt: current.updatedAt } },
    )
    expect(goneLoad.status, JSON.stringify(goneLoad.body)).toBe(404)
    expect(goneLoad.body?.code).toBe('exercise_not_found')
  } finally {
    await clubA.cleanup()
    await clubB.cleanup()
  }
})
