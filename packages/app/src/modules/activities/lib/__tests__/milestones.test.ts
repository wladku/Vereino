import { describe, expect, it } from '@jest/globals'
import { activitiesMilestones } from '../milestones'

// `first_session_with_attendance` (#1950): the start of the earliest session with attendance rows that is not cancelled
// and has started; a second club's rows never count.
const A = { tenantId: 't-a', organizationId: 'o-a' }
const B = { tenantId: 't-b', organizationId: 'o-b' }
const NOW = new Date('2026-05-10T12:00:00Z')

describe('activitiesMilestones', () => {
  it('takes the earliest held session with attendance of the club', () => {
    const rows = [
      { ...B, startAt: new Date('2026-05-01T16:00:00Z'), status: 'done', hasAttendance: true },
      { ...A, startAt: new Date('2026-05-02T16:00:00Z'), status: 'cancelled', hasAttendance: true },
      { ...A, startAt: new Date('2026-05-03T16:00:00Z'), status: 'planned', hasAttendance: false },
      { ...A, startAt: '2026-05-04T16:00:00.000Z', status: 'done', hasAttendance: true },
      { ...A, startAt: new Date('2026-05-11T16:00:00Z'), status: 'planned', hasAttendance: true },
    ]
    expect(activitiesMilestones(rows, A, ['first_session_with_attendance'], NOW)).toEqual({
      first_session_with_attendance: { at: '2026-05-04T16:00:00.000Z', precision: 'exact' },
    })
  })

  it('leaves the key out for a future session or another club only', () => {
    const rows = [
      { ...B, startAt: new Date('2026-05-01T16:00:00Z'), status: 'done', hasAttendance: true },
      { ...A, startAt: new Date('2026-05-11T16:00:00Z'), status: 'planned', hasAttendance: true },
    ]
    expect(activitiesMilestones(rows, A, ['first_session_with_attendance'], NOW)).toEqual({})
  })
})
