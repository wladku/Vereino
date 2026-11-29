import { describe, expect, it } from '@jest/globals'
import { acknowledgementExportRow, offerExportRow, requestExportRow } from '../data-export'

const base = {
  id: 'r1',
  occurrenceId: 'o1',
  direction: 'to',
  status: 'agreed',
  createdAt: new Date('2026-12-01T10:00:00Z'),
}

describe('lifts data export rows', () => {
  it('exports an offer with its own free text', () => {
    expect(offerExportRow({ ...base, seats: 3, pickupPlace: 'School', pickupTime: '16:30', note: null })).toEqual({
      id: 'r1',
      occurrenceId: 'o1',
      direction: 'to',
      status: 'agreed',
      seats: 3,
      pickupPlace: 'School',
      pickupTime: '16:30',
      note: null,
      createdAt: '2026-12-01T10:00:00.000Z',
    })
  })

  it("shows the place and message only of the subject's own requests", () => {
    const row = { ...base, requesterPersonId: 'g1', pickupPlace: 'Park', message: 'Hi' }
    expect(requestExportRow(row, 'g1')).toMatchObject({ relation: 'requester', pickupPlace: 'Park', message: 'Hi' })
    expect(requestExportRow(row, 'c1')).toMatchObject({ relation: 'passenger', pickupPlace: null, message: null })
  })

  it('exports an acknowledgement', () => {
    expect(
      acknowledgementExportRow({ id: 'a1', noticeVersion: 'v1', acknowledgedAt: new Date('2026-12-01T00:00:00Z') }),
    ).toEqual({ id: 'a1', noticeVersion: 'v1', acknowledgedAt: '2026-12-01T00:00:00.000Z' })
  })
})
