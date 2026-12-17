import { describe, expect, it } from '@jest/globals'
import { CLUB_DOCUMENTS_EXPORT_ACTIVITY, CLUB_DOCUMENTS_EXPORT_MODULE, confirmationExportRow } from '../data-export'
import { birthYear, hashLabel, referenceNumber } from '../print'
import { REMINDER_WINDOW_DAYS, nextAllowedDate, recipientsToRemind, reminderKey, windowKeys } from '../reminders'

describe('reminders', () => {
  it('keys a reminder by document, recipient and club date', () => {
    expect(reminderKey('d', 'p', '2026-12-17')).toBe('club_documents:remind:d:p:2026-12-17')
  })

  it('looks back over a 3-day window', () => {
    expect(REMINDER_WINDOW_DAYS).toBe(3)
    expect(windowKeys('d', 'p', '2026-12-01')).toEqual([
      'club_documents:remind:d:p:2026-12-01',
      'club_documents:remind:d:p:2026-11-30',
      'club_documents:remind:d:p:2026-11-29',
    ])
  })

  it('skips recipients reminded within the window, once each', () => {
    const existing = new Set([reminderKey('d', 'a', '2026-12-15'), reminderKey('d', 'b', '2026-12-14')])
    expect(recipientsToRemind('d', ['a', 'b', 'c', 'c'], '2026-12-17', existing)).toEqual(['b', 'c'])
  })

  it('allows the next reminder 3 days later', () => {
    expect(nextAllowedDate('2026-12-30')).toBe('2027-01-02')
  })
})

describe('print', () => {
  it('builds the reference number from the id', () => {
    expect(referenceNumber('7f3a91c2-0000-4000-8000-000000000000')).toBe('7F3A-91C2')
    expect(referenceNumber('ab')).toBe('AB')
  })

  it('shows the birth year only', () => {
    expect(birthYear('2015-03-04')).toBe(2015)
    expect(birthYear(null)).toBeNull()
    expect(birthYear('bad')).toBeNull()
  })

  it('shortens the hash', () => {
    expect(hashLabel('4be1aaaaaaaa9c0d')).toBe('4be1…9c0d')
    expect(hashLabel('abcd')).toBe('abcd')
  })
})

describe('confirmationExportRow', () => {
  it('lists the confirmation with the title and times', () => {
    const row = confirmationExportRow(
      {
        id: 'c',
        documentId: 'd',
        versionId: 'v',
        versionNumber: 2,
        bodySha256: 'h',
        byRole: 'guardian',
        channel: 'app',
        confirmedAt: new Date('2026-12-16T17:04:00Z'),
        recordedAt: new Date('2026-12-16T17:04:01Z'),
        locale: 'pl',
      },
      'Regulamin',
    )
    expect(row).toEqual({
      id: 'c',
      documentId: 'd',
      documentTitle: 'Regulamin',
      versionId: 'v',
      versionNumber: 2,
      bodySha256: 'h',
      byRole: 'guardian',
      channel: 'app',
      confirmedAt: '2026-12-16T17:04:00.000Z',
      recordedAt: '2026-12-16T17:04:01.000Z',
      locale: 'pl',
    })
    expect(
      confirmationExportRow({ ...row, confirmedAt: new Date(0), recordedAt: new Date(0), byRole: undefined }, null),
    ).toMatchObject({ byRole: null, documentTitle: null })
    expect([CLUB_DOCUMENTS_EXPORT_MODULE, CLUB_DOCUMENTS_EXPORT_ACTIVITY]).toEqual(['club_documents', 'A1'])
  })
})
