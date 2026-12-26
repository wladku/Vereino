import { describe, expect, it } from '@jest/globals'
import { NOTICE_CHANNELS, baseTitleKey, clubTitleKey, inAppOnly, splitByClubTitle } from '../club-title'

const KEY = 'communication.notifications.reply.title'

function batch(userIds: string[], extra: Record<string, unknown> = {}) {
  return { recipientUserIds: userIds, titleKey: KEY, title: KEY, type: 'communication.reply', ...extra }
}

describe('clubTitleKey and baseTitleKey', () => {
  it('appends the suffix and strips it again', () => {
    expect(clubTitleKey(KEY)).toBe(`${KEY}WithClub`)
    expect(baseTitleKey(`${KEY}WithClub`)).toBe(KEY)
  })

  it('leaves a key without the suffix and an empty key alone', () => {
    expect(baseTitleKey(KEY)).toBe(KEY)
    expect(baseTitleKey(null)).toBeNull()
    expect(baseTitleKey(undefined)).toBeUndefined()
    expect(baseTitleKey('')).toBe('')
  })

  it('strips the words suffix before the club suffix (#1683)', () => {
    expect(baseTitleKey(`${KEY}WithClub__instruction`)).toBe(KEY)
    expect(baseTitleKey(`${KEY}__classes`)).toBe(KEY)
  })
})

describe('splitByClubTitle', () => {
  it('returns the batch unchanged without a prefix, a club name or a linked recipient', () => {
    const input = batch(['u1', 'u2'])
    expect(splitByClubTitle(input, null)).toEqual([input])
    expect(splitByClubTitle(input, { club: '  ', userIds: ['u1'] })).toEqual([input])
    expect(splitByClubTitle(input, { club: 'KS Orzeł', userIds: ['other'] })).toEqual([input])
    const keyless = { recipientUserIds: ['u1'], title: 'Plain text' }
    expect(splitByClubTitle(keyless, { club: 'KS Orzeł', userIds: ['u1'] })).toEqual([keyless])
  })

  it('splits the linked recipients off with the club title key and the club variable', () => {
    const input = batch(['u1', 'u2', 'u3'], { titleVariables: { activity: 'Żaki' } })
    const [plain, linked] = splitByClubTitle(input, { club: ' KS Orzeł ', userIds: ['u2', 'u9'] })
    expect(plain).toEqual({ ...input, recipientUserIds: ['u1', 'u3'] })
    expect(linked).toEqual({
      ...input,
      recipientUserIds: ['u2'],
      titleKey: `${KEY}WithClub`,
      title: `${KEY}WithClub`,
      titleVariables: { activity: 'Żaki', club: 'KS Orzeł' },
    })
  })

  it('returns only the club part when every recipient is linked', () => {
    const parts = splitByClubTitle(batch(['u1']), { club: 'KS', userIds: ['u1'] })
    expect(parts).toHaveLength(1)
    expect(parts[0]).toMatchObject({ recipientUserIds: ['u1'], titleVariables: { club: 'KS' } })
  })

  it('keeps a title other than the key and adds no title where there was none', () => {
    const custom = splitByClubTitle(batch(['u1'], { title: 'Plain text' }), { club: 'KS', userIds: ['u1'] })
    expect(custom[0].title).toBe('Plain text')
    const untitled = { recipientUserIds: ['u1'], titleKey: KEY }
    const parts = splitByClubTitle(untitled, { club: 'KS', userIds: ['u1'] })
    expect('title' in parts[0]).toBe(false)
  })
})

describe('inAppOnly (AC-M04, #1977)', () => {
  it('targets every part of a split batch at the in-app channel only', () => {
    const parts = splitByClubTitle(batch(['u1', 'u2']), { club: 'KS Orzeł', userIds: ['u2'] }).map(inAppOnly)
    expect(parts).toHaveLength(2)
    for (const part of parts) expect(part.channels).toEqual(['in_app'])
  })

  it('replaces channels the caller set and never shares the constant', () => {
    const part = inAppOnly(batch(['u1'], { channels: ['in_app', 'email'] }))
    expect(part).toMatchObject({ recipientUserIds: ['u1'], titleKey: KEY, channels: ['in_app'] })
    part.channels.push('email')
    expect(NOTICE_CHANNELS).toEqual(['in_app'])
  })
})
