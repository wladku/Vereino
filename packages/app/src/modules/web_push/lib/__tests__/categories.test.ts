import { describe, expect, it } from '@jest/globals'
import {
  PUSH_ALLOW_LIST,
  PUSH_CATEGORIES,
  allowListEntry,
  defaultCategories,
  entryForTitleKey,
  mergeCategories,
  storedCategories,
} from '../categories'
import { WEB_PUSH_CLUB_JOBS, WEB_PUSH_CLEANUP_JOB, WEB_PUSH_SWEEP_JOB } from '../club-jobs'
import { WEB_PUSH_CLUB_TABLES } from '../club-tables'
import { errorCodes } from '../error-codes'

describe('push allow-list (REQ-WP05, DD-WP04)', () => {
  it('phase 1 pushes session changes only, and never reads a free-text or actor variable', () => {
    expect(Object.values(PUSH_ALLOW_LIST).map((entry) => entry.category)).toEqual([
      'session_changes',
      'session_changes',
    ])
    for (const entry of Object.values(PUSH_ALLOW_LIST)) {
      expect(entry.params).not.toContain('name')
      expect(entry.params).not.toContain('reason')
    }
  })

  it('picks a variant by the notification title key, else keeps the entry (#1136)', () => {
    const moved = PUSH_ALLOW_LIST['activities.occurrence_moved']
    const restored = entryForTitleKey(moved, 'activities.notifications.occurrenceMoved.restoredTitle')
    expect(restored).toMatchObject({ category: 'session_changes', template: 'occurrenceRestored', sessionChange: true })
    expect(restored.params).toEqual(['activity', 'date'])
    expect(entryForTitleKey(moved, 'activities.notifications.occurrenceMoved.title')).toBe(moved)
    expect(entryForTitleKey(moved, 'toString')).toBe(moved)
    expect(entryForTitleKey(moved, null)).toBe(moved)
    const cancelled = PUSH_ALLOW_LIST['activities.occurrence_cancelled']
    expect(entryForTitleKey(cancelled, 'activities.notifications.occurrenceMoved.restoredTitle')).toBe(cancelled)
  })

  it('answers an entry for a listed type and null for any other', () => {
    expect(allowListEntry('activities.occurrence_cancelled')?.template).toBe('occurrenceCancelled')
    expect(allowListEntry('communication.reply')).toBeNull()
    expect(allowListEntry('toString')).toBeNull()
  })
})

describe('categories (REQ-WP04, Q-WP07)', () => {
  it('turns every category on by default', () => {
    expect(Object.values(defaultCategories())).toEqual(PUSH_CATEGORIES.map(() => true))
  })

  it('merges known boolean keys and refuses anything else', () => {
    expect(mergeCategories(defaultCategories(), { messages: false })?.messages).toBe(false)
    expect(mergeCategories(defaultCategories(), { duties: true })).toBeNull()
    expect(mergeCategories(defaultCategories(), { messages: 'no' })).toBeNull()
    expect(mergeCategories(defaultCategories(), null)).toBeNull()
    expect(mergeCategories(defaultCategories(), [true])).toBeNull()
  })

  it('reads a stored value leniently', () => {
    expect(storedCategories({ lifts: false, unknown: false, messages: 'x' })).toEqual({
      ...defaultCategories(),
      lifts: false,
    })
    expect(storedCategories(null)).toEqual(defaultCategories())
    expect(storedCategories([1])).toEqual(defaultCategories())
  })
})

describe('module tables, jobs and error codes', () => {
  it('lists the three club tables and two club jobs', () => {
    expect(WEB_PUSH_CLUB_TABLES).toHaveLength(3)
    expect(WEB_PUSH_CLUB_JOBS.map((job) => job.key)).toEqual([WEB_PUSH_SWEEP_JOB, WEB_PUSH_CLEANUP_JOB])
    expect(errorCodes.find((entry) => entry.code === 'push_unavailable')?.status).toBe(409)
  })
})
