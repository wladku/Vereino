import { describe, expect, it } from '@jest/globals'
import { messageAudienceOf, messageCounts } from '../usage-audience'

describe('usage audience of messages (#1400)', () => {
  it('maps staff and family roles and ignores system messages', () => {
    expect(messageAudienceOf('coach')).toBe('staff')
    expect(messageAudienceOf('club_admin')).toBe('staff')
    expect(messageAudienceOf('guardian')).toBe('family')
    expect(messageAudienceOf('self')).toBe('family')
    expect(messageAudienceOf('system')).toBeNull()
    expect(messageAudienceOf('unknown')).toBeNull()
  })

  it('folds per-role counts into the two metrics', () => {
    expect(
      messageCounts([
        { acting_role: 'coach', count: '2' },
        { acting_role: 'coordinator', count: 1 },
        { acting_role: 'guardian', count: '3' },
        { acting_role: 'system', count: 9 },
      ]),
    ).toEqual({ 'messages.staff': 3, 'messages.family': 3 })
    expect(messageCounts([])).toEqual({ 'messages.staff': 0, 'messages.family': 0 })
  })
})
