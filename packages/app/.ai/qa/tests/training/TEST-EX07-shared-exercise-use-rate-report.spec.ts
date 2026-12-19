import { expect, test, type APIRequestContext } from '@playwright/test'
import { familyFor, type Family } from '../_fixtures/attendance'
import { call, createClub, mercato, uniqueSuffix, type Club } from '../_fixtures/club'
import { closeSessionWith, ensureLibrary, ownOutline } from '../_fixtures/library'
import { uiText } from '../_fixtures/ui-text'

// Exercise library spec TEST-EX07 (REQ-EX06, AC-EX06; BR-EX4, DD-EX06, DD-EX07; E52-S04, #1690): club A shares two
// exercises with clubs on Vereino. Club B rates one before using it (409 `rating_requires_use`), loads it into an
// outline (a copy with the `shared` origin, its version and club A's name), closes a session with that outline — the
// completed session records the use — and rates it: the rated exercise ranks first. One report per coach (409 the
// second time); reports from two clubs keep it listed, from a third club hide it from every reader and from the
// search until the operator decides. `training library-moderate list` shows it; `restore --exercise` lists it again
// (its reports settled), `remove --exercise` takes it out for good and the author's panel says so.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

type Coded = { code?: string; error?: string }
type SharedView = Coded & {
  ref: string
  source: string
  name: string
  clubName: string
  averageRating: number | null
  ratingCount: number
  userCount: number
  mine: { used: boolean; stars: number | null; reported: boolean } | null
}
type Moderation = {
  exercises: { id: string; kind: string; name: string; status: string; reportCount: number }[]
}
type ExerciseRead = { sharing: { publication: { status: string } | null } | null }

async function shareExercise(request: APIRequestContext, family: Family, name: string, acceptTerms: boolean) {
  const created = await call<{ id: string }>(request, 'POST', '/api/training/exercises', family.coach.token, {
    data: { name, minutes: 15, organisation: 'Pole 30×20 m', parts: ['main'], visibility: 'club' },
  })
  expect(created.status, JSON.stringify(created.body)).toBe(201)
  const exerciseId = String(created.body?.id)
  const shared = await call<{ sharedId?: string }>(
    request,
    'POST',
    `/api/training/exercises/${exerciseId}/publish`,
    family.coach.token,
    { data: { visibility: 'clubs', ...(acceptTerms ? { acceptTerms: true } : {}) } },
  )
  expect(shared.status, JSON.stringify(shared.body)).toBe(201)
  return { exerciseId, sharedId: String(shared.body?.sharedId) }
}

test('TEST-EX07 a shared exercise is rated after a use, hidden by three clubs and moderated', async ({ request }) => {
  test.setTimeout(600_000)
  ensureLibrary()
  const clubs: Club[] = []
  try {
    for (const label of ['a', 'b', 'c', 'd']) clubs.push(await createClub(request, `test-ex07-${label}`))
    const [author, user, second, third] = await Promise.all(clubs.map((club) => familyFor(request, club)))
    const prefix = `Gra pozycyjna ${uniqueSuffix()}`
    const rated = await shareExercise(request, author, `${prefix} rated`, true)
    const plain = await shareExercise(request, author, `${prefix} plain`, false)
    const read = (token: string, id = rated.sharedId) =>
      call<SharedView>(request, 'GET', `/api/training/library/exercises/${id}`, token)
    const rate = (token: string) =>
      call<Coded>(request, 'PUT', `/api/training/library/exercises/${rated.sharedId}/rating`, token, {
        data: { stars: 5 },
      })
    const report = (token: string) =>
      call<Coded>(request, 'POST', `/api/training/library/exercises/${rated.sharedId}/report`, token, {
        data: { reason: 'copyright', note: 'Skan z książki' },
      })
    const search = (token: string) =>
      call<{ items: SharedView[]; total: number }>(
        request,
        'GET',
        `/api/training/library/exercises?${new URLSearchParams({ q: prefix }).toString()}`,
        token,
      )

    // --- A rating needs a use first ---
    const early = await rate(user.coach.token)
    expect(early.status, JSON.stringify(early.body)).toBe(409)
    expect(early.body?.code).toBe('rating_requires_use')
    // The messages name the exercise, not an outline (#1743).
    expect(early.body?.error).toMatch(uiText('training.errors.exercise_rating_requires_use', { exact: true }))
    expect((await read(user.coach.token)).body?.mine).toEqual({ used: false, stars: null, reported: false })

    // --- Club B loads it into an outline: a copy with the `shared` origin ---
    const target = await ownOutline(request, user.coach.token, `Cel ${prefix}`)
    const loaded = await call<{ part?: string; index?: number } & Coded>(
      request,
      'POST',
      `/api/training/outlines/${target.id}/exercises`,
      user.coach.token,
      {
        data: {
          part: 'main',
          source: { kind: 'shared', ref: rated.sharedId },
          outlineUpdatedAt: target.updatedAt,
        },
      },
    )
    expect(loaded.status, JSON.stringify(loaded.body)).toBe(201)
    const outline = await call<{ parts: Record<string, { name: string; origin?: Record<string, unknown> }[]> }>(
      request,
      'GET',
      `/api/training/outlines/${target.id}`,
      user.coach.token,
    )
    const copied = outline.body?.parts.main.at(-1)
    expect(copied?.name).toBe(`${prefix} rated`)
    expect(copied?.origin).toMatchObject({ kind: 'shared', ref: rated.sharedId, version: 1 })
    expect(String(copied?.origin?.clubName).length).toBeGreaterThan(0)

    // --- The completed session records the use; then the coach rates it ---
    await closeSessionWith(request, clubs[1], user, target.id)
    await expect.poll(async () => (await rate(user.coach.token)).status, { timeout: 60_000 }).toBe(200)
    const afterRating = await read(user.coach.token)
    expect(afterRating.body).toMatchObject({
      averageRating: 5,
      ratingCount: 1,
      userCount: 1,
      mine: { used: true, stars: 5, reported: false },
    })
    // The ranking: the rated exercise first, the unrated one after it.
    const ranked = await search(second.coach.token)
    expect(ranked.body?.items.map((item) => item.ref)).toEqual([rated.sharedId, plain.sharedId])

    // --- Reports: one per coach; two clubs keep it listed, a third hides it ---
    expect((await report(user.coach.token)).status).toBe(201)
    const twice = await report(user.coach.token)
    expect(twice.status, JSON.stringify(twice.body)).toBe(409)
    expect(twice.body?.code).toBe('library_report_exists')
    expect(twice.body?.error).toMatch(uiText('training.errors.exercise_library_report_exists', { exact: true }))
    expect((await report(second.coach.token)).status).toBe(201)
    expect((await read(third.coach.token)).status).toBe(200)
    expect((await read(second.coach.token)).body?.mine?.reported).toBe(true)
    expect((await report(third.coach.token)).status).toBe(201)
    for (const token of [third.coach.token, user.coach.token, author.coach.token]) {
      expect((await read(token)).status).toBe(404)
    }
    expect((await search(second.coach.token)).body?.items.map((item) => item.ref)).toEqual([plain.sharedId])
    const panel = async () =>
      (await call<ExerciseRead>(request, 'GET', `/api/training/exercises/${rated.exerciseId}`, author.coach.token)).body
        ?.sharing?.publication?.status
    expect(await panel()).toBe('hidden_reported')
    // A hidden exercise cannot be loaded either.
    const hiddenLoad = await call<Coded>(
      request,
      'POST',
      `/api/training/outlines/${target.id}/exercises`,
      user.coach.token,
      {
        data: {
          part: 'warm_up',
          source: { kind: 'shared', ref: rated.sharedId },
          outlineUpdatedAt: (
            await call<{ updatedAt: string }>(request, 'GET', `/api/training/outlines/${target.id}`, user.coach.token)
          ).body?.updatedAt,
        },
      },
    )
    expect(hiddenLoad.status, JSON.stringify(hiddenLoad.body)).toBe(404)

    // --- The operator lists it, restores it (the reports are settled), then removes it ---
    const listed = mercato(['training', 'library-moderate', 'list']) as Moderation
    expect(listed.exercises.find((row) => row.id === rated.sharedId)).toMatchObject({
      kind: 'shared',
      status: 'hidden_reported',
      reportCount: 3,
    })
    expect(mercato(['training', 'library-moderate', 'restore', '--exercise', rated.sharedId])).toMatchObject({
      id: rated.sharedId,
      status: 'listed',
      reportCount: 0,
    })
    const restored = await read(third.coach.token)
    expect(restored.status).toBe(200)
    expect(restored.body?.mine?.reported).toBe(false)
    expect(restored.body?.ratingCount).toBe(1)
    expect(mercato(['training', 'library-moderate', 'remove', '--exercise', rated.sharedId])).toMatchObject({
      status: 'removed',
    })
    expect((await read(user.coach.token)).status).toBe(404)
    expect(await panel()).toBe('removed')
  } finally {
    for (const club of clubs.reverse()) await club.cleanup()
  }
})
