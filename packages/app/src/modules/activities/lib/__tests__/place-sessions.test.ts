import { describe, expect, it } from '@jest/globals'
import { PLACE_SESSION_EXTRA_STATUSES, placeSessionStatuses } from '../place-sessions'

describe('placeSessionStatuses', () => {
  it('reads the planned sessions only by default, as before (#1700)', () => {
    expect(placeSessionStatuses()).toEqual(['planned'])
    expect(placeSessionStatuses({})).toEqual(['planned'])
    expect(placeSessionStatuses({ include: [] })).toEqual(['planned'])
  })

  it('adds the requested cancelled and done sessions once each, in the closed order', () => {
    expect(placeSessionStatuses({ include: ['done'] })).toEqual(['planned', 'done'])
    expect(placeSessionStatuses({ include: ['cancelled'] })).toEqual(['planned', 'cancelled'])
    expect(placeSessionStatuses({ include: ['done', 'cancelled', 'done'] })).toEqual(['planned', 'cancelled', 'done'])
  })

  it('ignores a status outside the closed list', () => {
    const unknown = ['planned', 'deleted'] as unknown as readonly ('cancelled' | 'done')[]
    expect(placeSessionStatuses({ include: unknown })).toEqual(['planned'])
    expect(PLACE_SESSION_EXTRA_STATUSES).toEqual(['cancelled', 'done'])
  })
})
