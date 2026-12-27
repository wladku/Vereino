import { describe, expect, it } from '@jest/globals'
import {
  OUTLINE_REVIEW_STATUSES,
  REVIEW_LIST_STATUSES,
  REVIEW_NOTE_MAX,
  cleanNote,
  listStatuses,
  outlineReviewSchema,
  outlineSubmitSchema,
  readReviewStatus,
  reviewMove,
  sameInstant,
  submitMove,
} from '../review'

const ID = '11111111-1111-4111-8111-111111111111'
const READ = '2026-12-27T10:00:00.000Z'
const STORED = new Date(READ)

describe('readReviewStatus (#2028)', () => {
  it('keeps a known status and reads anything else as draft', () => {
    for (const status of OUTLINE_REVIEW_STATUSES) expect(readReviewStatus(status)).toBe(status)
    expect(readReviewStatus('archived')).toBe('draft')
    expect(readReviewStatus(null)).toBe('draft')
    expect(readReviewStatus(undefined)).toBe('draft')
  })
})

describe('schemas (#2028)', () => {
  it('submit takes the id only', () => {
    expect(outlineSubmitSchema.parse({ id: ID })).toEqual({ id: ID })
    expect(outlineSubmitSchema.safeParse({ id: ID, status: 'approved' }).success).toBe(false)
  })

  it('review takes a decision, an optional note and the updatedAt read', () => {
    expect(outlineReviewSchema.parse({ id: ID, decision: 'approve', updatedAt: READ })).toEqual({
      id: ID,
      decision: 'approve',
      updatedAt: READ,
    })
    expect(outlineReviewSchema.safeParse({ id: ID, decision: 'return', note: 'x', updatedAt: READ }).success).toBe(true)
    expect(outlineReviewSchema.safeParse({ id: ID, decision: 'reject', updatedAt: READ }).success).toBe(false)
    expect(outlineReviewSchema.safeParse({ id: ID, decision: 'approve' }).success).toBe(false)
    expect(outlineReviewSchema.safeParse({ id: ID, decision: 'approve', updatedAt: 'yesterday' }).success).toBe(false)
    // A long note passes the schema: `reviewMove` answers 422 `note_too_long` for it.
    const long = 'x'.repeat(REVIEW_NOTE_MAX + 1)
    expect(outlineReviewSchema.safeParse({ id: ID, decision: 'return', note: long, updatedAt: READ }).success).toBe(
      true,
    )
    const absurd = 'x'.repeat(REVIEW_NOTE_MAX * 4 + 1)
    expect(outlineReviewSchema.safeParse({ id: ID, decision: 'return', note: absurd, updatedAt: READ }).success).toBe(
      false,
    )
  })
})

describe('cleanNote (#2028)', () => {
  it('trims and turns a blank note into null', () => {
    expect(cleanNote('  Add a cool-down  ')).toBe('Add a cool-down')
    expect(cleanNote('   ')).toBeNull()
    expect(cleanNote(null)).toBeNull()
    expect(cleanNote(undefined)).toBeNull()
  })
})

describe('submitMove (#2028, design choice 3)', () => {
  it('refuses an outline attached to no session and no activity', () => {
    expect(submitMove({ occurrenceId: null, activityId: null, reviewStatus: 'draft' })).toEqual({
      kind: 'refuse',
      code: 'outline_not_attached',
    })
    expect(submitMove({ reviewStatus: 'returned' })).toEqual({ kind: 'refuse', code: 'outline_not_attached' })
  })

  it('moves a draft or returned outline of a session or an activity to submitted', () => {
    expect(submitMove({ occurrenceId: ID, reviewStatus: 'draft' })).toEqual({ kind: 'move', status: 'submitted' })
    expect(submitMove({ activityId: ID, reviewStatus: 'returned' })).toEqual({ kind: 'move', status: 'submitted' })
  })

  it('leaves a submitted or approved outline as it is', () => {
    expect(submitMove({ occurrenceId: ID, reviewStatus: 'submitted' })).toEqual({ kind: 'unchanged' })
    expect(submitMove({ activityId: ID, reviewStatus: 'approved' })).toEqual({ kind: 'unchanged' })
  })
})

describe('sameInstant (#2028)', () => {
  it('compares to the millisecond and never matches an unreadable time', () => {
    expect(sameInstant(READ, STORED)).toBe(true)
    expect(sameInstant('2026-12-27T11:00:00+01:00', STORED)).toBe(true)
    expect(sameInstant('2026-12-27T10:00:00.001Z', STORED)).toBe(false)
    expect(sameInstant('not a time', STORED)).toBe(false)
  })
})

describe('reviewMove (#2028)', () => {
  const SESSION = '22222222-2222-4222-8222-222222222222'
  const submitted = { occurrenceId: SESSION, reviewStatus: 'submitted' as const, updatedAt: STORED }

  it('answers outline_changed first when the outline moved since it was read', () => {
    expect(
      reviewMove(
        { reviewStatus: 'draft', updatedAt: new Date('2026-12-27T10:05:00Z') },
        {
          decision: 'approve',
          updatedAt: READ,
        },
      ),
    ).toEqual({ kind: 'refuse', code: 'outline_changed' })
  })

  it('refuses an outline that is not submitted', () => {
    for (const reviewStatus of ['draft', 'approved', 'returned'] as const) {
      expect(
        reviewMove(
          { occurrenceId: SESSION, reviewStatus, updatedAt: STORED },
          { decision: 'approve', updatedAt: READ },
        ),
      ).toEqual({
        kind: 'refuse',
        code: 'outline_not_submitted',
      })
    }
  })

  it('refuses an outline attached to neither a session nor a recurring activity (#2042)', () => {
    for (const detached of [
      { reviewStatus: 'submitted' as const, updatedAt: STORED },
      { occurrenceId: null, activityId: null, reviewStatus: 'submitted' as const, updatedAt: STORED },
    ]) {
      expect(reviewMove(detached, { decision: 'approve', updatedAt: READ })).toEqual({
        kind: 'refuse',
        code: 'outline_not_attached',
      })
    }
    expect(
      reviewMove(
        { activityId: SESSION, reviewStatus: 'submitted', updatedAt: STORED },
        { decision: 'approve', updatedAt: READ },
      ).kind,
    ).toBe('move')
  })

  it('approves with an optional note', () => {
    expect(reviewMove(submitted, { decision: 'approve', updatedAt: READ })).toEqual({
      kind: 'move',
      status: 'approved',
      note: null,
    })
    expect(reviewMove(submitted, { decision: 'approve', note: ' Good ', updatedAt: READ })).toEqual({
      kind: 'move',
      status: 'approved',
      note: 'Good',
    })
  })

  it('returns only with a note', () => {
    expect(reviewMove(submitted, { decision: 'return', note: 'Add a cool-down', updatedAt: READ })).toEqual({
      kind: 'move',
      status: 'returned',
      note: 'Add a cool-down',
    })
    expect(reviewMove(submitted, { decision: 'return', note: '  ', updatedAt: READ })).toEqual({
      kind: 'refuse',
      code: 'note_required',
    })
    expect(reviewMove(submitted, { decision: 'return', updatedAt: READ })).toEqual({
      kind: 'refuse',
      code: 'note_required',
    })
  })

  it('refuses a note over 1000 characters', () => {
    const note = 'x'.repeat(REVIEW_NOTE_MAX + 1)
    expect(reviewMove(submitted, { decision: 'return', note, updatedAt: READ })).toEqual({
      kind: 'refuse',
      code: 'note_too_long',
    })
    expect(reviewMove(submitted, { decision: 'return', note: 'x'.repeat(REVIEW_NOTE_MAX), updatedAt: READ }).kind).toBe(
      'move',
    )
  })
})

describe('listStatuses (#2028, design choice 6)', () => {
  it('narrows an ordinary list only when a status is asked for', () => {
    expect(listStatuses(undefined, undefined)).toBeNull()
    expect(listStatuses('all', 'draft')).toEqual(['draft'])
    expect(listStatuses('sessions', 'returned')).toEqual(['returned'])
  })

  it('keeps the review list to the review statuses, never a draft', () => {
    expect(listStatuses('review', undefined)).toEqual(REVIEW_LIST_STATUSES)
    expect(listStatuses('review', 'submitted')).toEqual(['submitted'])
    expect(listStatuses('review', 'draft')).toEqual([])
  })
})
