import { expect, test, type APIRequestContext } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { OPTIMISTIC_LOCK_HEADER, call, createClub } from '../_fixtures/club'
import { documentOf, exportPerson, section } from '../_fixtures/data-export'
import { ownOutline, uniqueTopic } from '../_fixtures/library'
import { png } from '../_fixtures/publication'

// Exercise library spec TEST-EX03 and the club part of TEST-EX10 (REQ-EX01, REQ-EX02, REQ-EX08, BR-EX1, DD-EX03,
// DD-EX10; E52-S02, #1690): the coach of Żaki saves the main exercise of an outline (with its image) for the club and
// another exercise as their own; the pool instructor sees the club exercise but not the own one (404) and may not
// change it (403); a load copies the exercise with its origin and a copy of its image into another outline; a later
// change of the exercise changes no outline; an update with a forged origin keeps the stored one; a stale version
// answers 409, a full part 409 `part_full`; a tag outside the discipline's lists 422; the person data export lists
// the coach's exercises.
test.describe.configure({ timeout: 300_000 })

type Written = { id?: string; updatedAt?: string; code?: string; part?: string; index?: number; imageSkipped?: boolean }
type OutlineView = {
  updatedAt: string
  parts: Record<
    'warm_up' | 'main' | 'cool_down',
    {
      name: string
      minutes: number
      image: { attachmentId: string; ownerOutlineId: string } | null
      origin?: { kind: string; ref?: string; clubName: string }
    }[]
  >
}

async function readOutline(request: APIRequestContext, token: string, id: string) {
  const read = await call<OutlineView>(request, 'GET', `/api/training/outlines/${id}`, token)
  expect(read.status, JSON.stringify(read.body)).toBe(200)
  return read.body as OutlineView
}

test('TEST-EX03 a saved exercise loads into an outline as a copy with its origin and image', async ({ request }) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'test-ex03')
  try {
    const family = await familyFor(request, club)
    const coach = family.coach.token
    const instructor = family.instructor.token

    // --- The coach's outline with an image on its main exercise ---
    const source = await ownOutline(request, coach, uniqueTopic('Źródło ćwiczeń'))
    const image = png([30, 140, 60], 16)
    const upload = await request.fetch(`/api/training/outlines/${source.id}/images`, {
      method: 'POST',
      headers: { authorization: `Bearer ${coach}`, [OPTIMISTIC_LOCK_HEADER]: source.updatedAt },
      multipart: { file: image, part: 'main', index: '0' },
    })
    expect(upload.status(), await upload.text()).toBe(201)

    // --- Save: the main exercise for the club (image copied), the warm-up as the coach's own ---
    const badTag = await call<Written>(request, 'POST', '/api/training/exercises', coach, {
      data: { name: 'X', minutes: 10, parts: ['main'], topics: ['breathing'] },
    })
    expect(badTag.status, JSON.stringify(badTag.body)).toBe(422)
    expect(badTag.body?.code).toBe('exercise_tag_unknown')
    const clubExercise = await call<Written>(request, 'POST', '/api/training/exercises', coach, {
      data: {
        name: 'Gra 1×1 na małe bramki',
        minutes: 40,
        organisation: 'Pole 20×20 m',
        parts: ['main'],
        topics: ['dribbling_1v1'],
        equipment: ['mini_goals', 'cones'],
        playersMin: 2,
        playersMax: 12,
        visibility: 'club',
        fromOutline: { outlineId: source.id, part: 'main', index: 0 },
      },
    })
    expect(clubExercise.status, JSON.stringify(clubExercise.body)).toBe(201)
    const clubId = String(clubExercise.body?.id)
    const ownExercise = await call<Written>(request, 'POST', '/api/training/exercises', coach, {
      data: {
        name: 'Rondo 4×1',
        minutes: 15,
        parts: ['warm_up'],
        fromOutline: { outlineId: source.id, part: 'warm_up', index: 0 },
      },
    })
    expect(ownExercise.status, JSON.stringify(ownExercise.body)).toBe(201)
    const ownId = String(ownExercise.body?.id)
    const saved = await call<{ imageUrl: string | null; topics: string[]; equipment: string[]; editable: boolean }>(
      request,
      'GET',
      `/api/training/exercises/${clubId}`,
      coach,
    )
    expect(saved.body).toMatchObject({ topics: ['dribbling_1v1'], equipment: ['cones', 'mini_goals'], editable: true })
    expect(saved.body?.imageUrl).toBeTruthy()
    const savedImage = await request.get(String(saved.body?.imageUrl), {
      headers: { authorization: `Bearer ${coach}` },
    })
    expect(savedImage.status()).toBe(200)
    expect(savedImage.headers()['content-type']).toBe('image/png')

    // --- Who sees what: the instructor reads the club exercise, not the own one, and changes neither ---
    const theirs = await call<{ items: { id: string }[] }>(request, 'GET', '/api/training/exercises', instructor)
    expect(theirs.body?.items.map((item) => item.id)).toEqual([clubId])
    expect((await call(request, 'GET', `/api/training/exercises/${ownId}`, instructor)).status).toBe(404)
    const notEditable = await call<Written>(request, 'PUT', `/api/training/exercises/${clubId}`, instructor, {
      data: { name: 'Zmiana' },
      headers: { [OPTIMISTIC_LOCK_HEADER]: String(clubExercise.body?.updatedAt) },
    })
    expect(notEditable.status, JSON.stringify(notEditable.body)).toBe(403)
    expect(notEditable.body?.code).toBe('exercise_not_editable')
    const mine = await call<{ items: { id: string }[] }>(request, 'GET', '/api/training/exercises?scope=mine', coach)
    expect(mine.body?.items.map((item) => item.id).sort()).toEqual([clubId, ownId].sort())
    const filtered = await call<{ items: { id: string }[] }>(
      request,
      'GET',
      '/api/training/exercises?topic=dribbling_1v1&players=10&q=bramki',
      coach,
    )
    expect(filtered.body?.items.map((item) => item.id)).toEqual([clubId])

    // --- Load: a copy with its origin and a copy of the image ---
    const target = await ownOutline(request, coach, uniqueTopic('Cel ćwiczeń'))
    const stale = await call<Written>(request, 'POST', `/api/training/outlines/${target.id}/exercises`, coach, {
      data: {
        part: 'warm_up',
        source: { kind: 'exercise', ref: clubId },
        outlineUpdatedAt: '2020-01-01T00:00:00.000Z',
      },
    })
    expect(stale.status, JSON.stringify(stale.body)).toBe(409)
    const loaded = await call<Written>(request, 'POST', `/api/training/outlines/${target.id}/exercises`, coach, {
      data: { part: 'warm_up', source: { kind: 'exercise', ref: clubId }, outlineUpdatedAt: target.updatedAt },
    })
    expect(loaded.status, JSON.stringify(loaded.body)).toBe(201)
    expect(loaded.body).toMatchObject({ part: 'warm_up', index: 1, imageSkipped: false })
    let outline = await readOutline(request, coach, target.id)
    const copy = outline.parts.warm_up[1]
    expect(copy).toMatchObject({ name: 'Gra 1×1 na małe bramki', minutes: 40, origin: { kind: 'club', ref: clubId } })
    expect(copy.origin?.clubName).toBeTruthy()
    expect(copy.image?.ownerOutlineId).toBe(target.id)
    const copiedImage = await request.get(
      `/api/training/outlines/${target.id}/images/${String(copy.image?.attachmentId)}`,
      { headers: { authorization: `Bearer ${coach}` } },
    )
    expect(copiedImage.status()).toBe(200)
    // The instructor cannot load another coach's own exercise (404), nor into an outline they may not edit.
    const foreignLoad = await call<Written>(
      request,
      'POST',
      `/api/training/outlines/${target.id}/exercises`,
      instructor,
      {
        data: { part: 'main', source: { kind: 'exercise', ref: ownId }, outlineUpdatedAt: outline.updatedAt },
      },
    )
    expect(foreignLoad.status, JSON.stringify(foreignLoad.body)).toBe(404)

    // --- BR-EX1: changing the exercise changes no outline ---
    const renamed = await call<Written>(request, 'PUT', `/api/training/exercises/${clubId}`, coach, {
      data: { name: 'Gra 2×2' },
      headers: { [OPTIMISTIC_LOCK_HEADER]: String(clubExercise.body?.updatedAt) },
    })
    expect(renamed.status, JSON.stringify(renamed.body)).toBe(200)
    outline = await readOutline(request, coach, target.id)
    expect(outline.parts.warm_up[1].name).toBe('Gra 1×1 na małe bramki')

    // --- A forged origin is dropped, the stored one kept across a reorder ---
    const forged = {
      ...outline.parts,
      warm_up: [
        outline.parts.warm_up[1],
        { ...outline.parts.warm_up[0], origin: { kind: 'shared', ref: 'x', clubName: 'Fałszywy klub' } },
      ],
    }
    const reordered = await call<Written>(request, 'PUT', '/api/training/outlines', coach, {
      data: { id: target.id, parts: forged },
      headers: { [OPTIMISTIC_LOCK_HEADER]: outline.updatedAt },
    })
    expect(reordered.status, JSON.stringify(reordered.body)).toBe(200)
    outline = await readOutline(request, coach, target.id)
    expect(outline.parts.warm_up[0].origin).toMatchObject({ kind: 'club', ref: clubId })
    expect(outline.parts.warm_up[1].origin).toBeUndefined()
    expect(JSON.stringify(outline.parts)).not.toContain('Fałszywy klub')

    // --- A full part answers 409 `part_full` ---
    const twelve = Array.from({ length: 12 }, (_, index) => ({ name: `Ćw. ${String(index + 1)}`, minutes: 5 }))
    const filled = await call<Written>(request, 'PUT', '/api/training/outlines', coach, {
      data: { id: target.id, parts: { ...outline.parts, cool_down: twelve } },
      headers: { [OPTIMISTIC_LOCK_HEADER]: outline.updatedAt },
    })
    expect(filled.status, JSON.stringify(filled.body)).toBe(200)
    const full = await call<Written>(request, 'POST', `/api/training/outlines/${target.id}/exercises`, coach, {
      data: {
        part: 'cool_down',
        source: { kind: 'exercise', ref: ownId },
        outlineUpdatedAt: String(filled.body?.updatedAt),
      },
    })
    expect(full.status, JSON.stringify(full.body)).toBe(409)
    expect(full.body?.code).toBe('part_full')

    // --- TEST-EX10 (club part): the coach's person data export lists their exercises, without a credit ---
    const exported = documentOf(await exportPerson(request, club.adminToken, family.coach.personId))
    const exercises = section(exported, 'training_exercises')
    expect(exercises).toMatchObject({ module: 'training', activity: 'A16' })
    expect(exercises.rows.map((row) => row.id).sort()).toEqual([clubId, ownId].sort())
    const other = documentOf(await exportPerson(request, club.adminToken, family.instructor.personId))
    expect(section(other, 'training_exercises').rows).toEqual([])

    // --- Delete: the exercise leaves the list; the outline keeps its copy ---
    const current = await call<{ updatedAt: string }>(request, 'GET', `/api/training/exercises/${clubId}`, coach)
    const deleted = await call(request, 'DELETE', `/api/training/exercises/${clubId}`, coach, {
      headers: { [OPTIMISTIC_LOCK_HEADER]: String(current.body?.updatedAt) },
    })
    expect(deleted.status, JSON.stringify(deleted.body)).toBe(200)
    expect((await call(request, 'GET', `/api/training/exercises/${clubId}`, coach)).status).toBe(404)
    outline = await readOutline(request, coach, target.id)
    expect(outline.parts.warm_up[0].name).toBe('Gra 1×1 na małe bramki')
  } finally {
    await club.cleanup()
  }
})
