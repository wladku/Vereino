import { describe, expect, it } from '@jest/globals'
import {
  PUSHED_LIFT_KINDS,
  PUSH_ALLOW_LIST,
  PUSH_CATEGORIES,
  allowListEntry,
  defaultCategories,
  entryForTitleKey,
  mergeCategories,
  shownCategories,
  storedCategories,
} from '../categories'
import { WEB_PUSH_CLUB_JOBS, WEB_PUSH_CLEANUP_JOB, WEB_PUSH_SWEEP_JOB } from '../club-jobs'
import { WEB_PUSH_CLUB_TABLES } from '../club-tables'
import { errorCodes } from '../error-codes'

describe('push allow-list (REQ-WP05, DD-WP04)', () => {
  it('never reads a free-text or actor variable; only session changes and the absence notice take parameters', () => {
    for (const [type, entry] of Object.entries(PUSH_ALLOW_LIST)) {
      for (const forbidden of ['name', 'reason', 'ward', 'lastName', 'category', 'note']) {
        expect(entry.params).not.toContain(forbidden)
      }
      if (type === 'activities.absence_notice_reported') {
        // #1421 (absence notices spec REQ-AN09, D-053): the first name and the session time, nothing else.
        expect(entry.params).toEqual(['firstName', 'date', 'time'])
      } else if (entry.category !== 'session_changes') {
        expect(entry.params).toEqual([])
      }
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

  it('lists the phase 1, 2 and 3 types in their categories (#1124, #1125)', () => {
    const byCategory = (category: string) =>
      Object.entries(PUSH_ALLOW_LIST)
        .filter(([, entry]) => entry.category === category)
        .map(([type]) => type)
    expect(byCategory('session_changes')).toEqual([
      'activities.occurrence_cancelled',
      'activities.occurrence_moved',
      'activities.cover_offered',
      'activities.cover_accepted',
      'activities.cover_confirmed',
      'activities.cover_withdrawn',
      'activities.substitution_assigned',
    ])
    expect(byCategory('messages')).toEqual(['communication.reply', 'communication.announcement'])
    expect(byCategory('attendance')).toEqual([
      'activities.guardian_confirmation_needed',
      'activities.absence_notice_reported',
    ])
    expect(byCategory('lifts')).toEqual(PUSHED_LIFT_KINDS.map((kind) => `lifts.${kind}`))
    expect(byCategory('reminders')).toEqual([
      'people.medical_expiring',
      'people.medical_expired',
      'activities.szsp_planning_due',
      'activities.absence_notice_return_check',
      'pilot_register.pilot_ending',
      'club_core.access_ending',
      'club_documents.confirmation_requested',
    ])
  })

  it('pushes the substitute the activity, day and time only, grouped by session (Q-CS06, #1636)', () => {
    expect(allowListEntry('activities.substitution_assigned')).toEqual({
      category: 'session_changes',
      template: 'substitutionAssigned',
      params: ['activity', 'date', 'time'],
      sessionChange: false,
      topic: 'session',
    })
    // Q-CS06: the coordinators' "a session needs a coach" stays in the app.
    expect(allowListEntry('activities.coach_needed')).toBeNull()
  })

  it('gives every reminder a generic text without parameters; the medical one its own (#1125)', () => {
    expect(allowListEntry('people.medical_expiring')).toEqual({
      category: 'reminders',
      template: 'medicalReminder',
      params: [],
      sessionChange: false,
      topic: 'source',
    })
    expect(allowListEntry('people.medical_expired')?.template).toBe('medicalReminder')
    expect(allowListEntry('activities.szsp_planning_due')?.template).toBe('reminder')
    expect(allowListEntry('pilot_register.pilot_ending')?.template).toBe('reminder')
    expect(allowListEntry('club_core.access_ending')?.template).toBe('reminder')
    expect(allowListEntry('club_documents.confirmation_requested')?.template).toBe('documentReminder')
    expect(allowListEntry('pilot_register.operator_pilot_ending')).toBeNull()
  })

  it('never pushes the lift notices of a session change (the session has its own push)', () => {
    expect(allowListEntry('lifts.session_cancelled')).toBeNull()
    expect(allowListEntry('lifts.session_moved')).toBeNull()
    expect(allowListEntry('lifts.agreed')).toEqual({
      category: 'lifts',
      template: 'lift',
      params: [],
      sessionChange: false,
      topic: 'session',
    })
  })

  it('answers an entry for a listed type and null for any other', () => {
    expect(allowListEntry('activities.occurrence_cancelled')?.template).toBe('occurrenceCancelled')
    expect(allowListEntry('communication.reply')?.topic).toBe('source')
    expect(allowListEntry('activities.coach_needed')).toBeNull()
    expect(allowListEntry('people.turns_18_soon')).toBeNull()
    expect(allowListEntry('toString')).toBeNull()
  })
})

describe('categories (REQ-WP04, Q-WP07)', () => {
  it('shows lifts only while the club has lifts on, and reminders (phase 3, #1125)', () => {
    expect(shownCategories(true)).toEqual(['session_changes', 'messages', 'attendance', 'lifts', 'reminders'])
    expect(shownCategories(false)).toEqual(['session_changes', 'messages', 'attendance', 'reminders'])
  })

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
