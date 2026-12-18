import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { APP_ROOT, call, createClub, mercato, uniqueSuffix } from '../_fixtures/club'
import { ensureLibrary, ownOutline } from '../_fixtures/library'

// Exercise library spec TEST-EX08 (REQ-EX07, AC-EX07; DD-EX09, DD-EX13, Q-EX07, Q-EX14; E52-S05, #1736; E52-S06,
// #1738): the shell-only `training starter-sync` loads Vereino's football starter base into the library tenant. A
// second run changes nothing. A file with one extra exercise adds it; the same file with that exercise changed raises its version; the
// repository's file without it sets it to `removed` (gone from search and from loading). A new football club sees at
// least 60 starter exercises, each crediting Vereino with a source note, and loads one into an outline as a copy with
// the `starter` origin. The test's own exercise sits beside the real set, so the real rows are never removed.
test.describe.configure({ timeout: 600_000 })

type FileResult = {
  file: string
  exercises: number
  added: number
  changed: number
  restored: number
  removed: number
  unchanged: number
  keys: { add: string[]; change: string[]; restore: string[]; remove: string[] }
}
type SyncResult = { dryRun: boolean; files: FileResult[] }
type StarterView = {
  ref: string
  source: string
  name: string
  clubName: string
  authorName: string | null
  sourceNote: string | null
  version: number | null
  visibility: string
  licence: string
  discipline: string
  code?: string
}

const STARTER_FILE = path.join(APP_ROOT, 'src', 'modules', 'training', 'data', 'starter', 'football.pl.json')

const football = (result: SyncResult) => {
  const file = result.files.find((entry) => entry.file === 'football.pl.json')
  expect(file, JSON.stringify(result)).toBeDefined()
  return file as FileResult
}

test('TEST-EX08 starter-sync loads the football starter base idempotently for every new club', async ({
  request,
}, testInfo) => {
  test.setTimeout(600_000)
  ensureLibrary()
  const sync = (args: string[] = []) =>
    mercato(['training', 'starter-sync', '--discipline', 'football', ...args]) as SyncResult

  // --- The repository's set, twice: the second run changes nothing ---
  const first = football(sync())
  expect(first.exercises).toBeGreaterThanOrEqual(60)
  expect(first.added + first.changed + first.restored + first.unchanged).toBe(first.exercises)
  const second = football(sync())
  expect(second).toMatchObject({ added: 0, changed: 0, restored: 0, removed: 0, unchanged: second.exercises })

  // --- A file with one extra exercise (dry run first), then that exercise changed, then the real file again ---
  const real = JSON.parse(readFileSync(STARTER_FILE, 'utf8')) as {
    sources: Record<string, unknown>
    exercises: Record<string, unknown>[]
  }
  const key = `qa-ex08-${uniqueSuffix()}`
  const name = `Starter QA ${key}`
  const extra = {
    key,
    source: Object.keys(real.sources)[0],
    name,
    minutes: 10,
    organisation: 'Kwadrat 10×10 m',
    coachingPoints: 'Głowa w górze',
    parts: ['main'],
    ageCategories: ['orlik'],
    topics: ['ball_mastery'],
    equipment: ['balls'],
    playersMin: 4,
    playersMax: 12,
  }
  const directory = testInfo.outputPath('starter')
  mkdirSync(directory, { recursive: true })
  const testFile = path.join(directory, 'football.pl.json')
  const write = (exercise: Record<string, unknown>) => {
    writeFileSync(testFile, JSON.stringify({ ...real, exercises: [...real.exercises, exercise] }), 'utf8')
  }

  write(extra)
  const planned = football(sync(['--file', testFile, '--dry-run']))
  expect(planned.keys).toEqual({ add: [key], change: [], restore: [], remove: [] })
  const club = await createClub(request, 'test-ex08')
  try {
    const family = await familyFor(request, club)
    const coach = family.coach.token
    const search = (query: Record<string, string>) =>
      call<{ items: StarterView[]; total: number; code?: string }>(
        request,
        'GET',
        `/api/training/library/exercises?${new URLSearchParams({ source: 'starter', ...query }).toString()}`,
        coach,
      )
    expect((await search({ q: key })).body?.total).toBe(0)

    expect(football(sync(['--file', testFile])).keys.add).toEqual([key])
    const added = await search({ q: key })
    expect(added.status, JSON.stringify(added.body)).toBe(200)
    expect(added.body?.items).toHaveLength(1)
    const starter = added.body?.items[0] as StarterView
    expect(starter).toMatchObject({
      source: 'starter',
      name,
      clubName: 'Vereino',
      authorName: null,
      version: 1,
      visibility: 'clubs',
      licence: 'CC-BY-SA-4.0',
      discipline: 'football',
    })
    expect(String(starter.sourceNote)).toContain('Na podstawie idei')

    write({ ...extra, coachingPoints: 'Głowa w górze, piłka blisko stopy' })
    expect(football(sync(['--file', testFile])).keys.change).toEqual([key])
    const changed = await call<StarterView>(request, 'GET', `/api/training/library/exercises/${starter.ref}`, coach)
    expect(changed.status, JSON.stringify(changed.body)).toBe(200)
    expect(changed.body?.version).toBe(2)

    // --- A new club's coach loads it: a copy with the `starter` origin and Vereino's credit ---
    const outline = await ownOutline(request, coach, `Starter ${key}`)
    const loaded = await call<{ code?: string }>(
      request,
      'POST',
      `/api/training/outlines/${outline.id}/exercises`,
      coach,
      {
        data: { part: 'main', source: { kind: 'starter', ref: starter.ref }, outlineUpdatedAt: outline.updatedAt },
      },
    )
    expect(loaded.status, JSON.stringify(loaded.body)).toBe(201)
    const read = await call<{ parts: Record<string, { name: string; origin?: Record<string, unknown> }[]> }>(
      request,
      'GET',
      `/api/training/outlines/${outline.id}`,
      coach,
    )
    expect(read.body?.parts.main.at(-1)).toMatchObject({
      name,
      origin: { kind: 'starter', ref: starter.ref, version: 2, clubName: 'Vereino' },
    })

    // --- The repository's file again: the test's exercise left it and is removed ---
    const removed = football(sync())
    expect(removed.keys.remove).toEqual([key])
    expect(removed.removed).toBe(1)
    expect((await search({ q: key })).body?.total).toBe(0)
    expect((await call(request, 'GET', `/api/training/library/exercises/${starter.ref}`, coach)).status).toBe(404)

    // --- The exit gate: a new football club sees at least 60 starter exercises, each with a source note ---
    const all: StarterView[] = []
    for (let page = 1; page <= 10; page += 1) {
      const listed = await search({ discipline: 'football', pageSize: '50', page: String(page) })
      expect(listed.status, JSON.stringify(listed.body)).toBe(200)
      all.push(...(listed.body?.items ?? []))
      if (all.length >= (listed.body?.total ?? 0)) break
    }
    expect(all.length).toBeGreaterThanOrEqual(60)
    for (const item of all) {
      expect(item.source).toBe('starter')
      expect(item.clubName).toBe('Vereino')
      expect(String(item.sourceNote).length).toBeGreaterThan(0)
    }
  } finally {
    await club.cleanup()
  }
})

// Phase 5 (E52-S06, #1738; REQ-EX07 for every discipline): a sync without `--discipline` loads every starter file —
// football, swimming and the general set — twice without a change, and a new club finds each discipline's set.
const STARTER_MINIMUM: Record<string, number> = { football: 60, swimming: 30, other: 20 }

test('TEST-EX08 starter-sync loads the starter set of every discipline', async ({ request }) => {
  test.setTimeout(600_000)
  ensureLibrary()
  const sync = () => mercato(['training', 'starter-sync']) as SyncResult
  const first = sync()
  expect(first.files.map((entry) => entry.file)).toEqual(['football.pl.json', 'other.pl.json', 'swimming.pl.json'])
  for (const file of first.files) {
    const discipline = file.file.split('.')[0]
    expect(file.exercises, file.file).toBeGreaterThanOrEqual(STARTER_MINIMUM[discipline])
    expect(file.added + file.changed + file.restored + file.unchanged, file.file).toBe(file.exercises)
  }
  for (const file of sync().files) {
    expect(file, file.file).toMatchObject({ added: 0, changed: 0, restored: 0, removed: 0, unchanged: file.exercises })
  }

  const club = await createClub(request, 'test-ex08-all')
  try {
    const family = await familyFor(request, club)
    for (const [discipline, minimum] of Object.entries(STARTER_MINIMUM)) {
      const listed = await call<{ items: StarterView[]; total: number }>(
        request,
        'GET',
        `/api/training/library/exercises?${new URLSearchParams({ source: 'starter', discipline, pageSize: '50' }).toString()}`,
        family.coach.token,
      )
      expect(listed.status, JSON.stringify(listed.body)).toBe(200)
      expect(listed.body?.total ?? 0, discipline).toBeGreaterThanOrEqual(minimum)
      for (const item of listed.body?.items ?? []) {
        expect(item).toMatchObject({ source: 'starter', discipline, clubName: 'Vereino', visibility: 'clubs' })
        expect(String(item.sourceNote)).toContain('Na podstawie idei')
      }
    }
  } finally {
    await club.cleanup()
  }
})
