import { describe, expect, it } from '@jest/globals'
import {
  TRAINING_EXPORT_ACTIVITY,
  TRAINING_EXPORT_MODULE,
  authorTermsExportRow,
  exerciseExportRow,
  exportParts,
  outlineExportRow,
  planWeekExportRow,
  type OutlineExportSource,
} from '../data-export'
import type { OutlineParts } from '../outline'

const ID = '11111111-1111-4111-8111-111111111111'
const IMAGE = '22222222-2222-4222-8222-222222222222'
const OWNER = '33333333-3333-4333-8333-333333333333'
const ENTRY = '44444444-4444-4444-8444-444444444444'
const CREATED = new Date('2026-12-01T10:00:00.000Z')
const UPDATED = new Date('2026-12-02T11:30:00.000Z')

const parts: OutlineParts = {
  warm_up: [{ name: 'Rondo 4×1', minutes: 15, organisation: 'Pole 20×20 m', coachingPoints: 'Tempo', image: null }],
  main: [
    {
      name: 'Gra 1×1',
      minutes: 40,
      organisation: 'Małe bramki',
      coachingPoints: '',
      image: { attachmentId: IMAGE, ownerOutlineId: OWNER },
    },
  ],
  cool_down: [],
}

const source = (overrides: Partial<OutlineExportSource> = {}): OutlineExportSource => ({
  id: ID,
  language: 'pl',
  topic: 'Obrona 1×1',
  goal: 'Doskonalenie gry w obronie',
  specificGoals: 'Ustawienie ciała',
  ageCategory: 'U11',
  durationMinutes: 75,
  playersCount: 12,
  equipment: 'Pachołki',
  parts,
  files: [],
  sectionId: null,
  groupId: null,
  activityId: null,
  occurrenceId: null,
  sourceOutlineId: null,
  originEntryId: null,
  publishedEntryId: null,
  publishedVisibility: null,
  createdAt: CREATED,
  updatedAt: UPDATED,
  ...overrides,
})

describe('training data export rows', () => {
  it('names the module and the RoPA activity', () => {
    expect(TRAINING_EXPORT_MODULE).toBe('training')
    expect(TRAINING_EXPORT_ACTIVITY).toBe('A16')
  })

  it('exports the parts in template order with image attachment ids only', () => {
    expect(exportParts(parts)).toEqual({
      warm_up: [
        {
          name: 'Rondo 4×1',
          minutes: 15,
          organisation: 'Pole 20×20 m',
          coachingPoints: 'Tempo',
          imageAttachmentId: null,
        },
      ],
      main: [
        { name: 'Gra 1×1', minutes: 40, organisation: 'Małe bramki', coachingPoints: '', imageAttachmentId: IMAGE },
      ],
      cool_down: [],
    })
    expect(Object.keys(exportParts(parts))).toEqual(['warm_up', 'main', 'cool_down'])
  })

  it('treats a missing part as empty', () => {
    expect(exportParts({ warm_up: [], main: [] })).toEqual({ warm_up: [], main: [], cool_down: [] })
  })

  it('exports an own outline with its header fields', () => {
    expect(outlineExportRow(source())).toEqual({
      id: ID,
      language: 'pl',
      topic: 'Obrona 1×1',
      goal: 'Doskonalenie gry w obronie',
      specificGoals: 'Ustawienie ciała',
      ageCategory: 'U11',
      durationMinutes: 75,
      playersCount: 12,
      equipment: 'Pachołki',
      parts: exportParts(parts),
      files: [],
      sectionId: null,
      groupId: null,
      activityId: null,
      occurrenceId: null,
      sourceOutlineId: null,
      copiedFromLibrary: false,
      publishedVisibility: null,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-02T11:30:00.000Z',
    })
  })

  it('lists the files by name, kind and size, never the owner, and reads a malformed list as none', () => {
    const file = {
      attachmentId: IMAGE,
      ownerOutlineId: OWNER,
      kind: 'pdf' as const,
      fileName: 'Plan.pdf',
      size: 2048,
      addedAt: '2026-12-18T08:00:00.000Z',
    }
    expect(outlineExportRow(source({ files: [file] })).files).toEqual([
      { attachmentId: IMAGE, kind: 'pdf', fileName: 'Plan.pdf', size: 2048, addedAt: '2026-12-18T08:00:00.000Z' },
    ])
    expect(outlineExportRow(source({ files: 'broken' })).files).toEqual([])
  })

  it('says a library copy is one without its origin credit, and shows a live publication', () => {
    const row = outlineExportRow(
      source({ originEntryId: ENTRY, publishedEntryId: ENTRY, publishedVisibility: 'clubs', playersCount: null }),
    )
    expect(row).toMatchObject({ copiedFromLibrary: true, publishedVisibility: 'clubs', playersCount: null })
    expect(Object.keys(row)).not.toContain('originCredit')
    expect(JSON.stringify(row)).not.toContain(OWNER)
  })

  it('hides a stale visibility once the outline is no longer published', () => {
    expect(outlineExportRow(source({ publishedVisibility: 'public' })).publishedVisibility).toBeNull()
  })

  it('exports the accepted library terms', () => {
    expect(authorTermsExportRow({ id: ID, termsVersion: '2026-11', acceptedAt: CREATED })).toEqual({
      id: ID,
      termsVersion: '2026-11',
      acceptedAt: '2026-12-01T10:00:00.000Z',
    })
  })
})

describe('training data export: exercises (#1690)', () => {
  const exercise = {
    id: ID,
    visibility: 'club',
    sectionId: null,
    discipline: 'football',
    language: 'pl',
    name: 'Rondo 4×1',
    minutes: 10,
    organisation: 'Pole 20×20 m',
    coachingPoints: 'Tempo',
    image: { attachmentId: IMAGE },
    parts: ['warm_up'],
    ageCategories: ['orlik'],
    topics: ['passing_receiving'],
    equipment: ['cones'],
    playersMin: 5,
    playersMax: 10,
    origin: { kind: 'club', clubName: 'Klub B' },
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    updatedAt: new Date('2026-12-02T11:30:00.000Z'),
  }

  it('exports the fields and tags, the image as its id, and no credit', () => {
    const row = exerciseExportRow(exercise)
    expect(row).toMatchObject({
      name: 'Rondo 4×1',
      imageAttachmentId: IMAGE,
      topics: ['passing_receiving'],
      savedFromElsewhere: true,
      createdAt: '2026-12-01T10:00:00.000Z',
    })
    expect(JSON.stringify(row)).not.toContain('Klub B')
    expect(exerciseExportRow({ ...exercise, image: null, origin: null })).toMatchObject({
      imageAttachmentId: null,
      savedFromElsewhere: false,
    })
  })
})

describe('planWeekExportRow (#2027)', () => {
  it('exports the texts, the group, the week and the outline link', () => {
    expect(
      planWeekExportRow({
        id: ID,
        groupId: OWNER,
        weekStart: '2027-01-04',
        theme: 'Rondo',
        goal: 'Utrzymanie piłki',
        note: '',
        outlineId: ENTRY,
        createdAt: CREATED,
        updatedAt: UPDATED,
      }),
    ).toEqual({
      id: ID,
      groupId: OWNER,
      weekStart: '2027-01-04',
      theme: 'Rondo',
      goal: 'Utrzymanie piłki',
      note: '',
      outlineId: ENTRY,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-02T11:30:00.000Z',
    })
  })
})
