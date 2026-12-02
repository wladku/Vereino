import { describe, expect, it } from '@jest/globals'
import { szspOutlineReminderKey } from '../szsp-fingerprint'
import {
  SZSP_OUTLINE_DEADLINE_HOURS,
  SZSP_OUTLINE_REMINDER_HOURS,
  szspOutlineDeadlineAt,
  szspOutlineDigests,
  szspOutlineReminderDue,
  szspOutlineReminderWindow,
  type SzspOutlineSessionEntry,
} from '../szsp-outline'

// TEST-SZ08 (SZSP copy view spec, phase-4 functions; #1023): the outline deadline, the outline reminder window, the
// due rule, the digests and their idempotency key.
const HOUR = 3_600_000
const START = new Date('2026-12-09T16:00:00Z')
const at = (hoursBeforeStart: number) => new Date(START.getTime() - hoursBeforeStart * HOUR)

describe('SZSP outline deadline', () => {
  it('is 3 h before the start at the higher levels and absent at green', () => {
    expect(SZSP_OUTLINE_DEADLINE_HOURS).toBe(3)
    expect(SZSP_OUTLINE_REMINDER_HOURS).toBe(24)
    expect(szspOutlineDeadlineAt('green', START)).toBeNull()
    for (const level of ['bronze', 'silver', 'gold'] as const) {
      expect(szspOutlineDeadlineAt(level, START)).toEqual(at(3))
    }
  })

  it('reads the starts in (now + 3 h, now + 27 h] at the higher levels, nothing at green', () => {
    const now = new Date('2026-12-08T13:00:00Z')
    expect(szspOutlineReminderWindow('green', now)).toBeNull()
    expect(szspOutlineReminderWindow('silver', now)).toEqual({
      after: new Date('2026-12-08T16:00:00Z'),
      until: new Date('2026-12-09T16:00:00Z'),
    })
  })
})

describe('SZSP outline reminder due', () => {
  const planned = { status: 'planned', startAt: START }

  it('is due from 27 h until 3 h before the start', () => {
    expect(szspOutlineReminderDue('silver', planned, at(27.5))).toBe(false)
    expect(szspOutlineReminderDue('silver', planned, at(27))).toBe(true)
    expect(szspOutlineReminderDue('bronze', planned, at(10))).toBe(true)
    expect(szspOutlineReminderDue('gold', planned, at(3.01))).toBe(true)
    expect(szspOutlineReminderDue('gold', planned, at(3))).toBe(false)
    expect(szspOutlineReminderDue('gold', planned, at(-1))).toBe(false)
  })

  it('is never due at green, for a session not planned, or once reminded', () => {
    expect(szspOutlineReminderDue('green', planned, at(10))).toBe(false)
    expect(szspOutlineReminderDue('silver', { ...planned, status: 'cancelled' }, at(10))).toBe(false)
    expect(szspOutlineReminderDue('silver', { ...planned, status: 'done' }, at(10))).toBe(false)
    expect(szspOutlineReminderDue('silver', { ...planned, szspOutlineRemindedAt: at(11) }, at(10))).toBe(false)
    expect(szspOutlineReminderDue('silver', { ...planned, szspOutlineRemindedAt: null }, at(10))).toBe(true)
  })
})

describe('SZSP outline digests', () => {
  const entry = (
    occurrenceId: string,
    hours: number,
    recipientIds: string[],
    leaderIds: string[],
  ): SzspOutlineSessionEntry => ({
    occurrenceId,
    groupId: `g-${occurrenceId}`,
    team: `Team ${occurrenceId}`,
    startAt: new Date(START.getTime() + hours * HOUR),
    endAt: new Date(START.getTime() + (hours + 1) * HOUR),
    recipientIds,
    leaderIds,
  })

  it('gives each recipient one digest of their sessions by start and links the first as coach or coordinator', () => {
    const late = entry('b', 2, ['coach', 'coordinator', 'coach'], ['coach'])
    const early = entry('a', 1, ['coordinator', 'assistant'], ['assistant'])
    const sameStart = entry('c', 1, ['coordinator'], [])
    const digests = szspOutlineDigests([late, early, sameStart])
    expect([...digests.keys()].sort()).toEqual(['assistant', 'coach', 'coordinator'])
    expect(digests.get('coach')).toEqual({ sessions: [late], leadsFirst: true })
    expect(digests.get('assistant')).toEqual({ sessions: [early], leadsFirst: true })
    expect(digests.get('coordinator')).toEqual({ sessions: [early, sameStart, late], leadsFirst: false })
    expect(szspOutlineDigests([]).size).toBe(0)
  })

  it('keys a digest by person and the sorted session ids', () => {
    const key = szspOutlineReminderKey('p1', ['b', 'a'])
    expect(key).toMatch(/^szsp-outline:p1:[0-9a-f]{32}$/)
    expect(szspOutlineReminderKey('p1', ['a', 'b'])).toBe(key)
    expect(szspOutlineReminderKey('p1', ['a'])).not.toBe(key)
    expect(szspOutlineReminderKey('p2', ['a', 'b'])).not.toBe(key)
  })
})
