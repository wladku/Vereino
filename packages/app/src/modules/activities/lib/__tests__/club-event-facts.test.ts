import { describe, expect, it } from '@jest/globals'
import { clubEventSpan } from '../club-event-facts'

const at = (iso: string) => new Date(iso)

describe('clubEventSpan', () => {
  it('is empty without parts', () => {
    expect(clubEventSpan([], new Map())).toEqual({ startsAt: null, endsAt: null })
  })

  it('takes the earliest start and the latest end of open parts and part sessions', () => {
    const sessions = new Map([
      ['a1', { startAt: at('2026-12-13T09:00:00Z'), endAt: at('2026-12-13T12:00:00Z') }],
      ['a2', { startAt: at('2026-12-14T08:00:00Z'), endAt: at('2026-12-14T18:00:00Z') }],
    ])
    const span = clubEventSpan(
      [
        { activityId: 'a1', startsAt: null, endsAt: null },
        { activityId: null, startsAt: at('2026-12-13T07:30:00Z'), endsAt: at('2026-12-13T10:00:00Z') },
        { activityId: 'a2', startsAt: null, endsAt: null },
      ],
      sessions,
    )
    expect(span).toEqual({ startsAt: at('2026-12-13T07:30:00Z'), endsAt: at('2026-12-14T18:00:00Z') })
  })

  it('skips a part whose session is missing and an open part without times', () => {
    const span = clubEventSpan(
      [
        { activityId: 'gone', startsAt: null, endsAt: null },
        { activityId: null, startsAt: null, endsAt: null },
        { activityId: null, startsAt: at('2026-12-13T10:00:00Z'), endsAt: at('2026-12-13T11:00:00Z') },
        { activityId: null, startsAt: at('2026-12-13T10:30:00Z'), endsAt: at('2026-12-13T10:45:00Z') },
      ],
      new Map(),
    )
    expect(span).toEqual({ startsAt: at('2026-12-13T10:00:00Z'), endsAt: at('2026-12-13T11:00:00Z') })
  })
})
