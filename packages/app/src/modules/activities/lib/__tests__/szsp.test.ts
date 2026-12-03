import { describe, expect, it } from '@jest/globals'
import {
  SZSP_LIST_MAX_DAYS,
  isHigherSzspLevel,
  isSzspListPeriod,
  szspEntryInstant,
  szspPlanningDeadlineDay,
  szspPlanningDeadlineEndDay,
  szspPlanningDigests,
  szspPlanningPeriodOf,
  szspPlanningReminderKey,
  szspReminderPeriod,
  szspViewPath,
} from '../szsp'
import { szspPlannedChanged, szspPlannedFingerprint, type SzspPlannedFields } from '../szsp-fingerprint'

// TEST-SZ08 (SZSP copy view spec, phase-1 functions; #1020): periods, deadlines, the reminder window, digests and the
// planned fingerprint.
describe('SZSP periods and deadlines', () => {
  it('tells the higher levels from green', () => {
    expect(isHigherSzspLevel('green')).toBe(false)
    expect(['bronze', 'silver', 'gold'].every((level) => isHigherSzspLevel(level as 'bronze'))).toBe(true)
  })

  it('accepts list periods of 1 to 92 days only', () => {
    expect(isSzspListPeriod('2026-12-01', '2026-12-01')).toBe(true)
    expect(isSzspListPeriod('2026-12-01', '2027-03-02')).toBe(true)
    expect(SZSP_LIST_MAX_DAYS).toBe(92)
    expect(isSzspListPeriod('2026-12-01', '2027-03-03')).toBe(false)
    expect(isSzspListPeriod('2026-12-02', '2026-12-01')).toBe(false)
    expect(isSzspListPeriod('2026-02-30', '2026-03-01')).toBe(false)
    expect(isSzspListPeriod('2026-12-01', 'tomorrow')).toBe(false)
  })

  it('takes the Monday–Sunday week at green and the calendar month above', () => {
    expect(szspPlanningPeriodOf('green', '2026-12-10')).toEqual({ from: '2026-12-07', to: '2026-12-13' })
    expect(szspPlanningPeriodOf('green', '2026-12-07')).toEqual({ from: '2026-12-07', to: '2026-12-13' })
    expect(szspPlanningPeriodOf('green', '2026-12-13')).toEqual({ from: '2026-12-07', to: '2026-12-13' })
    expect(szspPlanningPeriodOf('silver', '2026-12-10')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    expect(szspPlanningPeriodOf('gold', '2028-02-29')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
    expect(szspPlanningPeriodOf('bronze', '2027-02-01')).toEqual({ from: '2027-02-01', to: '2027-02-28' })
  })

  it('puts the deadline on the Sunday before the week (green) and 7 days before the 1st (higher)', () => {
    expect(szspPlanningDeadlineDay('green', '2026-12-07')).toBe('2026-12-06')
    expect(szspPlanningDeadlineEndDay('green', '2026-12-07')).toBe('2026-12-07')
    expect(szspPlanningDeadlineDay('bronze', '2027-01-01')).toBe('2026-12-25')
    expect(szspPlanningDeadlineEndDay('bronze', '2027-01-01')).toBe('2026-12-26')
  })
})

describe('SZSP planning reminder window', () => {
  it('reminds about next week on Saturday and Sunday at green, not before', () => {
    // 2026-12-05 is a Saturday, 2026-12-06 a Sunday; the next week starts on Monday 2026-12-07.
    const next = { from: '2026-12-07', to: '2026-12-13', deadlineDay: '2026-12-06' }
    expect(szspReminderPeriod('green', '2026-12-05')).toEqual(next)
    expect(szspReminderPeriod('green', '2026-12-06')).toEqual(next)
    expect(szspReminderPeriod('green', '2026-12-04')).toBeNull()
    expect(szspReminderPeriod('green', '2026-12-07')).toBeNull()
  })

  it('reminds about next month 8 and 7 days before its 1st at the higher levels', () => {
    const next = { from: '2027-01-01', to: '2027-01-31', deadlineDay: '2026-12-25' }
    expect(szspReminderPeriod('silver', '2026-12-24')).toEqual(next)
    expect(szspReminderPeriod('silver', '2026-12-25')).toEqual(next)
    expect(szspReminderPeriod('silver', '2026-12-23')).toBeNull()
    expect(szspReminderPeriod('silver', '2026-12-26')).toBeNull()
    expect(szspReminderPeriod('gold', '2027-02-21')).toEqual({
      from: '2027-03-01',
      to: '2027-03-31',
      deadlineDay: '2027-02-22',
    })
  })

  it('keeps calendar dates through the DST weeks', () => {
    // Europe/Warsaw shifts on 2027-03-28 and 2027-10-31 (Sundays); the arithmetic is on dates, so nothing moves.
    expect(szspReminderPeriod('green', '2027-03-27')).toEqual({
      from: '2027-03-29',
      to: '2027-04-04',
      deadlineDay: '2027-03-28',
    })
    expect(szspPlanningPeriodOf('green', '2027-10-31')).toEqual({ from: '2027-10-25', to: '2027-10-31' })
  })
})

describe('SZSP digests and links', () => {
  it('takes the creation, or the last change of a moved session, as its entry into the period', () => {
    const createdAt = new Date('2026-12-01T10:00:00Z')
    const updatedAt = new Date('2026-12-08T10:00:00Z')
    expect(szspEntryInstant({ createdAt, updatedAt, moved: false })).toBe(createdAt)
    expect(szspEntryInstant({ createdAt, updatedAt, moved: true })).toBe(updatedAt)
    expect(szspEntryInstant({ createdAt: updatedAt, updatedAt: createdAt, moved: true })).toBe(updatedAt)
  })

  it('keys a digest by person and period', () => {
    expect(szspPlanningReminderKey('p-1', '2026-12-07')).toBe('szsp-plan:p-1:2026-12-07')
  })

  it('builds one digest per recipient with the teams to plan, by name', () => {
    const digests = szspPlanningDigests([
      { groupId: 'g-2', name: 'U12', unplanned: 2, recipientIds: ['coach-b', 'coord', 'coord'] },
      { groupId: 'g-1', name: 'U10', unplanned: 3, recipientIds: ['coach-a', 'coord'] },
      { groupId: 'g-3', name: 'U10', unplanned: 1, recipientIds: ['coord'] },
      { groupId: 'g-4', name: 'U14', unplanned: 0, recipientIds: ['coach-c', 'coord'] },
    ])
    expect([...digests.keys()].sort()).toEqual(['coach-a', 'coach-b', 'coord'])
    expect(digests.get('coord')).toEqual([
      { groupId: 'g-1', name: 'U10', unplanned: 3 },
      { groupId: 'g-3', name: 'U10', unplanned: 1 },
      { groupId: 'g-2', name: 'U12', unplanned: 2 },
    ])
    expect(digests.get('coach-a')).toEqual([{ groupId: 'g-1', name: 'U10', unplanned: 3 }])
  })

  it('links a team and a period to the view', () => {
    expect(szspViewPath('g-1', { from: '2026-12-07', to: '2026-12-13' })).toBe(
      '/club/reports/pzpn?groupId=g-1&from=2026-12-07&to=2026-12-13',
    )
  })
})

describe('SZSP planned fingerprint', () => {
  const fields: SzspPlannedFields = {
    date: '2026-12-08',
    start: '17:00',
    end: '18:30',
    place: 'Orlik Słoneczna',
    topic: 'Prowadzenie piłki',
    cancelled: false,
    type: 'Trening',
    subtype: 'Trening regularny',
  }

  it('is versioned and stable, v2 by default (#1021)', () => {
    const fingerprint = szspPlannedFingerprint(fields)
    expect(fingerprint).toMatch(/^v2:[0-9a-f]{64}$/)
    expect(szspPlannedFingerprint({ ...fields })).toBe(fingerprint)
    expect(szspPlannedChanged(fingerprint, fields)).toBe(false)
    expect(szspPlannedFingerprint(fields, 'v1')).toMatch(/^v1:[0-9a-f]{64}$/)
  })

  it('changes with every copied value, the cancellation, the type and the subtype', () => {
    const fingerprint = szspPlannedFingerprint(fields)
    const changes: Partial<SzspPlannedFields>[] = [
      { date: '2026-12-09' },
      { start: '17:15' },
      { end: '18:00' },
      { place: 'Hala' },
      { place: null },
      { topic: 'Strzały' },
      { cancelled: true },
      { type: 'Mecz' },
      { subtype: '' },
    ]
    for (const change of changes) expect(szspPlannedChanged(fingerprint, { ...fields, ...change })).toBe(true)
  })

  it('compares a phase 1 mark on the v1 fields only (DD-SZ07)', () => {
    const v1 = szspPlannedFingerprint(fields, 'v1')
    expect(szspPlannedChanged(v1, { ...fields, type: 'Mecz', subtype: '' })).toBe(false)
    expect(szspPlannedChanged(v1, { ...fields, place: null })).toBe(true)
  })

  it('counts a fingerprint of an unknown version as changed', () => {
    expect(szspPlannedChanged('v9:abc', fields)).toBe(true)
    expect(szspPlannedChanged('toString:abc', fields)).toBe(true)
    expect(szspPlannedChanged('garbage', fields)).toBe(true)
  })
})
