import { expect, test, type APIRequestContext } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { getAuthToken } from '../_fixtures/auth'
import { OPTIMISTIC_LOCK_HEADER, call, createClub, uniqueSuffix } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { ensureLibrary, setLibraryLevel } from '../_fixtures/library'
import { png } from '../_fixtures/publication'
import { uiText } from '../_fixtures/ui-text'

// Exercise library spec TEST-EX06 (REQ-EX05, AC-EX05; BR-EX3, DD-EX02, DD-EX08, DD-EX09, DD-EX11, ⚠ L-EX4; E52-S04,
// #1690): a coach shares a club exercise with clubs on Vereino. A level above the club's widest one answers 403
// `visibility_above_club_level`; the first publication needs the library terms of the current version (409
// `library_terms_required`) and, for an exercise with an image, the confirmed rights to it (422
// `exercise_image_rights_required`). Another club reads the snapshot: its fields and shared tags, the club's own age
// categories left out, the image, the club's name — and no club id. An edit marks the shared version as older and
// publishing again raises the version. On the phone the share panel withdraws and shares again, and passes axe in both
// languages. Lowering the club's level withdraws the shared exercise after the commit.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

type Coded = { code?: string; error?: string }
type Published = Coded & {
  sharedId?: string
  visibility?: string
  version?: number
  republished?: boolean
  droppedAgeCategories?: string[]
}
type ExerciseRead = {
  id: string
  updatedAt: string
  sharing: {
    enabled: boolean
    maxVisibility: string
    termsAccepted: boolean
    publication: { sharedId: string; visibility: string; version: number; status: string; stale: boolean } | null
  } | null
}
type SharedView = Coded & {
  ref: string
  source: string
  name: string
  organisation: string
  imageUrl: string | null
  tags: { parts: string[]; ageCategories: string[]; topics: string[]; equipment: string[] }
  visibility: string
  clubName: string
  authorName: string | null
  version: number | null
  licence: string
}

const publish = (request: APIRequestContext, token: string, id: string, data: Record<string, unknown>) =>
  call<Published>(request, 'POST', `/api/training/exercises/${id}/publish`, token, { data })

test('TEST-EX06 sharing an exercise follows the club level, the terms and the image rights', async ({
  request,
  page,
}, testInfo) => {
  test.setTimeout(600_000)
  ensureLibrary()
  const club = await createClub(request, 'test-ex06')
  const reader = await createClub(request, 'test-ex06-reader')
  try {
    const family = await familyFor(request, club)
    const other = await familyFor(request, reader)
    let coach = family.coach.token
    const name = `Podania w kwadracie ${uniqueSuffix()}`
    const created = await call<{ id: string; updatedAt: string }>(request, 'POST', '/api/training/exercises', coach, {
      data: {
        name,
        minutes: 20,
        organisation: 'Kwadrat 15×15 m',
        parts: ['main'],
        topics: ['passing_receiving'],
        equipment: ['cones'],
        ageCategories: ['orlik', 'Grupa poranna'],
        visibility: 'club',
      },
    })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const exerciseId = String(created.body?.id)
    const readExercise = async () =>
      (await call<ExerciseRead>(request, 'GET', `/api/training/exercises/${exerciseId}`, coach)).body as ExerciseRead
    const image = await request.post(`/api/training/exercises/${exerciseId}/image`, {
      headers: {
        authorization: `Bearer ${coach}`,
        [OPTIMISTIC_LOCK_HEADER]: String(created.body?.updatedAt),
      },
      multipart: { file: png([200, 40, 40], 16) },
    })
    expect(image.status(), await image.text()).toBe(201)
    const before = await readExercise()
    expect(before.sharing).toMatchObject({
      enabled: true,
      maxVisibility: 'clubs',
      termsAccepted: false,
      publication: null,
    })

    // --- The club level caps the visibility; the terms and the image rights come first ---
    const tooWide = await publish(request, coach, exerciseId, {
      visibility: 'public',
      acceptTerms: true,
      confirmImageRights: true,
    })
    expect(tooWide.status, JSON.stringify(tooWide.body)).toBe(403)
    expect(tooWide.body?.code).toBe('visibility_above_club_level')
    const noTerms = await publish(request, coach, exerciseId, { visibility: 'clubs', confirmImageRights: true })
    expect(noTerms.status, JSON.stringify(noTerms.body)).toBe(409)
    expect(noTerms.body?.code).toBe('library_terms_required')
    // The message names the exercise, not an outline (#1743).
    expect(noTerms.body?.error).toMatch(uiText('training.errors.exercise_library_terms_required', { exact: true }))
    const noRights = await publish(request, coach, exerciseId, { visibility: 'clubs', acceptTerms: true })
    expect(noRights.status, JSON.stringify(noRights.body)).toBe(422)
    expect(noRights.body?.code).toBe('exercise_image_rights_required')
    const shared = await publish(request, coach, exerciseId, {
      visibility: 'clubs',
      acceptTerms: true,
      confirmImageRights: true,
    })
    expect(shared.status, JSON.stringify(shared.body)).toBe(201)
    expect(shared.body).toMatchObject({
      visibility: 'clubs',
      version: 1,
      republished: false,
      droppedAgeCategories: ['Grupa poranna'],
    })
    const sharedId = String(shared.body?.sharedId)

    // --- Another club reads the snapshot: shared tags only, the image, the club's name, no club id ---
    const view = await call<SharedView>(
      request,
      'GET',
      `/api/training/library/exercises/${sharedId}`,
      other.coach.token,
    )
    expect(view.status, JSON.stringify(view.body)).toBe(200)
    expect(view.body).toMatchObject({
      ref: sharedId,
      source: 'shared',
      name,
      organisation: 'Kwadrat 15×15 m',
      visibility: 'clubs',
      version: 1,
      authorName: null,
      licence: 'CC-BY-SA-4.0',
      tags: { parts: ['main'], ageCategories: ['orlik'], topics: ['passing_receiving'], equipment: ['cones'] },
    })
    expect(view.body?.clubName.length).toBeGreaterThan(0)
    const text = JSON.stringify(view.body)
    for (const id of [
      exerciseId,
      family.coach.personId,
      family.coach.userId,
      club.tenant.organizationId,
      club.tenant.tenantId,
    ]) {
      expect(text, 'no club id in the shared exercise').not.toContain(id)
    }
    expect(text).not.toContain('Grupa poranna')
    const sharedImage = await request.get(String(view.body?.imageUrl), {
      headers: { authorization: `Bearer ${other.coach.token}` },
    })
    expect(sharedImage.status()).toBe(200)
    expect(sharedImage.headers()['content-type']).toMatch(/^image\//)
    const found = await call<{ items: SharedView[]; total: number }>(
      request,
      'GET',
      `/api/training/library/exercises?${new URLSearchParams({ q: name }).toString()}`,
      other.coach.token,
    )
    expect(found.body?.items.map((item) => item.ref)).toEqual([sharedId])
    expect((await readExercise()).sharing).toMatchObject({
      termsAccepted: true,
      publication: { sharedId, visibility: 'clubs', version: 1, status: 'listed', stale: false },
    })

    // --- An edit makes the shared version older; publishing again raises it (DD-EX09) ---
    const edited = await call(request, 'PUT', `/api/training/exercises/${exerciseId}`, coach, {
      data: { coachingPoints: 'Podanie po ziemi, przyjęcie kierunkowe' },
      headers: { [OPTIMISTIC_LOCK_HEADER]: (await readExercise()).updatedAt },
    })
    expect(edited.status, JSON.stringify(edited.body)).toBe(200)
    expect((await readExercise()).sharing?.publication?.stale).toBe(true)
    const again = await publish(request, coach, exerciseId, { visibility: 'clubs', confirmImageRights: true })
    expect(again.status, JSON.stringify(again.body)).toBe(200)
    expect(again.body).toMatchObject({ sharedId, version: 2, republished: true })
    expect((await readExercise()).sharing?.publication).toMatchObject({ version: 2, stale: false })

    // --- On the phone: withdraw and share again from the panel; axe in both languages ---
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    const password = await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    coach = await getAuthToken(request, family.coach.email, password)
    await page.goto(`/club/training/exercises/${exerciseId}`)
    const panel = page.getByTestId('training-exercise-share-panel')
    await expect(panel.getByTestId('training-exercise-share-state')).toContainText('2')
    await panel.getByTestId('training-exercise-share-withdraw').click()
    await expect(panel.getByTestId('training-exercise-share-withdraw')).toHaveCount(0)
    await expect
      .poll(
        async () =>
          (await call(request, 'GET', `/api/training/library/exercises/${sharedId}`, other.coach.token)).status,
      )
      .toBe(404)
    // The terms stay accepted; the image needs its rights confirmed again.
    await expect(panel.getByTestId('training-exercise-share-terms')).toHaveCount(0)
    await expect(panel.getByTestId('training-exercise-share-submit')).toBeDisabled()
    await panel.getByTestId('training-exercise-share-rights').check()
    await panel.getByTestId('training-exercise-share-submit').click()
    await expect(panel.getByTestId('training-exercise-share-withdraw')).toBeVisible()
    const republished = (await readExercise()).sharing?.publication
    expect(republished).toMatchObject({ visibility: 'clubs', version: 1, status: 'listed' })
    const newSharedId = String(republished?.sharedId)

    await prepareForAccessibilityScan(page)
    for (const locale of ['en', 'pl'] as const) {
      await page.context().addCookies([{ name: 'locale', value: locale, url: new URL(page.url()).origin }])
      await page.goto(`/club/training/exercises/${exerciseId}`)
      expect(
        await scanInColorSchemes(page, testInfo, `exercise share panel (${locale})`, async () => {
          await expect(page.getByTestId('training-exercise-share-withdraw')).toBeVisible()
        }),
      ).toEqual({})
      await page.emulateMedia({ colorScheme: 'light' })
      await expectNoPageOverflow(page)
    }

    // --- Lowering the level to "club" withdraws it after the commit ---
    await setLibraryLevel(request, club, 'club')
    await expect
      .poll(
        async () =>
          (await call(request, 'GET', `/api/training/library/exercises/${newSharedId}`, other.coach.token)).status,
        { timeout: 60_000 },
      )
      .toBe(404)
    expect((await readExercise()).sharing).toMatchObject({ maxVisibility: 'club', publication: null })
    const refused = await publish(request, coach, exerciseId, { visibility: 'clubs', confirmImageRights: true })
    expect(refused.status, JSON.stringify(refused.body)).toBe(403)
    expect(refused.body?.code).toBe('visibility_above_club_level')
  } finally {
    await reader.cleanup()
    await club.cleanup()
  }
})
