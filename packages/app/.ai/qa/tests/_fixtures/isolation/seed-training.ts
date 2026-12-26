// training records of the cross-club isolation guard (#628; training outlines spec phase 2, #683): a weekly training
// series of Żaki of its own (three sessions) with a series outline, so each session holds its own copy; an own outline
// of Żaki's coach with an image on its first exercise; the session outline of the first session; and (#1690) a club
// exercise saved from the own outline's main exercise, with a copy of its image (`exercise`). Phase 4 (#685):
// the club opens its library level to `public`, shares the own outline (with its image) with the public
// (`libraryPublicEntry`) and the series outline with clubs on Vereino (`libraryEntry`) — the library tenant is created
// first (`training library-init`, idempotent; the harness configures it); the ref of the public outline's main
// exercise is `libraryExercise` (exercise library phase 2, #1723). The season plan (#2027): Żaki's coach plans the week
// of the first session, linked to the own outline (`planWeek`).
import { expect } from '@playwright/test'
import { addDays, safeDay, weekdayOf } from '../activities'
import { OPTIMISTIC_LOCK_HEADER, mercato } from '../club'
import { png } from '../publication'
import type { ModuleSeed } from './seed'

type Created = { id?: string; updatedAt?: string; copyIds?: string[] }

const exercise = (name: string, minutes: number) => ({
  name,
  minutes,
  organisation: 'Pole 20×20 m',
  coachingPoints: '',
})

export const outlineBody = (topic: string) => ({
  language: 'pl',
  topic,
  goal: 'Doskonalenie gry 1×1',
  ageCategory: 'U11',
  durationMinutes: 75,
  playersCount: 12,
  equipment: 'Pachołki, piłki',
  parts: {
    warm_up: [exercise('Rondo 4×1', 15)],
    main: [exercise('Gra 1×1 na małe bramki', 40)],
    cool_down: [exercise('Rozciąganie', 10)],
  },
})

export const seedTraining: ModuleSeed = async ({ request, seeded, api }) => {
  const { refs } = seeded
  // An outline has a person as its author: the coach of Żaki writes them.
  const coach = seeded.tokens.coach
  const day = safeDay(undefined, 3)
  const series = await api<Created>('POST', '/api/activities/activities', {
    data: {
      groupId: refs.group,
      name: 'Trening z konspektem',
      type: 'training',
      placeId: refs.place,
      coachPersonId: refs.coachPerson,
      recurrenceRule: `FREQ=WEEKLY;BYDAY=${weekdayOf(day)};UNTIL=${addDays(day, 14).replace(/-/g, '')}`,
      startsOn: day,
      startTime: '06:00',
      endTime: '07:00',
    },
    status: 201,
  })
  refs.trainingActivity = String(series.body?.id)
  const sessions = await api<{ items?: { id: string }[] }>(
    'GET',
    `/api/activities/occurrences?pageSize=10&sortField=occurrenceDate&sortDir=asc&activityId=${refs.trainingActivity}`,
  )
  const items = sessions.body?.items ?? []
  expect(items.length, 'the series has sessions').toBeGreaterThanOrEqual(2)
  refs.trainingOccurrence = items[0].id
  const seriesOutline = await api<Created>('POST', '/api/training/outlines', {
    token: coach,
    data: { ...outlineBody('Cykl: gra 1×1'), activityId: refs.trainingActivity },
    status: 201,
  })
  refs.seriesOutline = String(seriesOutline.body?.id)
  expect(seriesOutline.body?.copyIds?.length ?? 0, 'every planned session got a copy').toBeGreaterThanOrEqual(2)
  const own = await api<Created>('POST', '/api/training/outlines', {
    token: coach,
    data: { ...outlineBody('Moje rondo'), groupId: refs.group },
    status: 201,
  })
  refs.outline = String(own.body?.id)
  const image = await request.fetch(`/api/training/outlines/${refs.outline}/images`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${coach}`,
      'x-om-ext-optimistic-lock-expected-updated-at': String(own.body?.updatedAt),
    },
    multipart: { file: png([30, 140, 60]), part: 'main', index: '0' },
    timeout: 60_000,
  })
  const imageBody = (await image.json().catch(() => null)) as { attachmentId?: string } | null
  seeded.responses.push(imageBody)
  expect(image.status(), JSON.stringify(imageBody)).toBe(201)
  refs.outlineImage = String(imageBody?.attachmentId)
  // A file of the whole outline (#1732): a PDF on the own outline.
  const outlineFile = await request.fetch(`/api/training/outlines/${refs.outline}/files`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${coach}`,
      'x-om-ext-optimistic-lock-expected-updated-at': String((imageBody as { updatedAt?: string } | null)?.updatedAt),
    },
    multipart: {
      file: {
        name: 'Plan.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n'),
      },
    },
    timeout: 60_000,
  })
  const fileBody = (await outlineFile.json().catch(() => null)) as { file?: { attachmentId?: string } } | null
  seeded.responses.push(fileBody)
  expect(outlineFile.status(), JSON.stringify(fileBody)).toBe(201)
  refs.outlineFile = String(fileBody?.file?.attachmentId)
  const listed = await api<{ items?: { id: string }[] }>(
    'GET',
    `/api/training/outlines?occurrenceId=${refs.trainingOccurrence}`,
    { token: coach },
  )
  refs.sessionOutline = String(listed.body?.items?.[0]?.id)
  // The exercise library (#1690): the coach saves the image's exercise for the club (its image is copied).
  const saved = await api<Created>('POST', '/api/training/exercises', {
    token: coach,
    data: {
      ...exercise('Gra 1×1 na małe bramki', 40),
      visibility: 'club',
      parts: ['main'],
      topics: ['dribbling_1v1'],
      fromOutline: { outlineId: refs.outline, part: 'main', index: 0 },
    },
    status: 201,
  })
  refs.exercise = String(saved.body?.id)
  // The season plan (#2027): under the default setting the coach writes it.
  const week = await api<Created>('POST', '/api/training/plan/weeks', {
    token: coach,
    data: {
      groupId: refs.group,
      weekStart: day,
      theme: 'Gra 1×1',
      goal: 'Odwaga w dryblingu',
      outlineId: refs.outline,
    },
    status: 201,
  })
  refs.planWeek = String(week.body?.id)
  seeded.markers.push(
    refs.outline,
    refs.seriesOutline,
    refs.sessionOutline,
    refs.outlineImage,
    refs.outlineFile,
    refs.exercise,
    refs.planWeek,
  )
}

/** Opens the club's library level to `public` and shares two outlines (#685): `libraryPublicEntry`, `libraryEntry`. */
export const seedTrainingLibrary: ModuleSeed = async ({ seeded, api }) => {
  const { refs } = seeded
  mercato(['training', 'library-init'])
  const current = await api<{ updatedAt?: string | null }>('GET', '/api/club_core/settings')
  const lock = current.body?.updatedAt
  await api('PUT', '/api/club_core/settings', {
    data: { outlineLibraryMaxVisibility: 'public' },
    headers: lock ? { [OPTIMISTIC_LOCK_HEADER]: lock } : {},
    status: 200,
  })
  const coach = seeded.tokens.coach
  const shared = await api<{ entryId?: string }>('POST', `/api/training/outlines/${refs.outline}/publish`, {
    token: coach,
    data: { visibility: 'public', acceptTerms: true },
    status: 201,
  })
  refs.libraryPublicEntry = String(shared.body?.entryId)
  const series = await api<{ entryId?: string }>('POST', `/api/training/outlines/${refs.seriesOutline}/publish`, {
    token: coach,
    data: { visibility: 'clubs' },
    status: 201,
  })
  refs.libraryEntry = String(series.body?.entryId)
  // The exercise library phase 2 (#1723): the main exercise of the public outline, with its image, by its ref.
  const exercises = await api<{ items?: { ref: string; entryId: string; part: string }[] }>(
    'GET',
    '/api/training/library/exercises?part=main&pageSize=50',
    { token: coach, status: 200 },
  )
  const found = (exercises.body?.items ?? []).find((item) => item.entryId === refs.libraryPublicEntry)
  if (!found) throw new Error('[seed-training] the shared outline’s exercise is not in the library search')
  refs.libraryExercise = found.ref
  // The exercise library phase 3 (#1690): the club's exercise (it has an image) shared with the public.
  const sharedExercise = await api<{ sharedId?: string }>('POST', `/api/training/exercises/${refs.exercise}/publish`, {
    token: coach,
    data: { visibility: 'public', confirmImageRights: true },
    status: 201,
  })
  refs.librarySharedExercise = String(sharedExercise.body?.sharedId)
}
