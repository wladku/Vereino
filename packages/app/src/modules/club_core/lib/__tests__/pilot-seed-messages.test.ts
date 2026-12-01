import { describe, expect, it } from '@jest/globals'
import exampleJson from '../../../../../../../docs/ops/pilot-club.example.json'
import { buildPilotMessages, pilotMessagesCounts, pilotMessagesKeys } from '../pilot-seed/messages'
import { buildPilotPlan } from '../pilot-seed/plan'
import { parsePilotProfile } from '../pilot-seed/profile'

function plan() {
  const parsed = parsePilotProfile(JSON.stringify(exampleJson))
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.problems))
  return buildPilotPlan('orly-testowo', parsed.profile, '2026-12-01')
}

describe('buildPilotMessages (pilot club seed spec PL-REQ-11)', () => {
  const { messages, groups } = plan()

  it('writes two threads per group, with one and two follow-ups, before the anchor day', () => {
    expect(messages.threads.map((thread) => [thread.key, thread.groupKey, thread.messages.length])).toEqual([
      ['thread:1:1', 'group:1', 2],
      ['thread:1:2', 'group:1', 3],
      ['thread:2:1', 'group:2', 2],
      ['thread:2:2', 'group:2', 3],
    ])
    expect(messages.threads[1].subject).toBe('Żaki: mecz z Sokoły Przykładowo')
    for (const thread of messages.threads) {
      const dates = thread.messages.map((message) => message.date)
      expect(dates).toEqual([...dates].sort())
      expect(dates.every((date) => date < '2026-12-01')).toBe(true)
      expect(thread.messages.every((message) => message.body.length > 20)).toBe(true)
    }
    expect(messages.threads[0].messages[0]).toMatchObject({ date: '2026-11-11', time: '18:00' })
    expect(messages.threads[2].messages[1]).toMatchObject({ date: '2026-11-18', time: '18:40' })
  })

  it('writes one club-wide announcement', () => {
    expect(messages.announcement).toMatchObject({
      key: 'announcement:club',
      groupKey: null,
      subject: 'Orły Testowo: ważne informacje dla rodziców',
    })
    expect(messages.announcement.messages).toEqual([expect.objectContaining({ date: '2026-11-06', time: '12:00' })])
  })

  it('lists unique keys and counts', () => {
    const keys = pilotMessagesKeys(messages)
    expect(new Set(keys).size).toBe(keys.length)
    expect(pilotMessagesCounts(messages)).toEqual({ threads: 4, announcements: 1, threadMessages: 11 })
    const single = buildPilotMessages({
      anchorDate: '2026-12-01',
      clubName: 'Solo',
      groups: groups.slice(0, 1),
      opponentName: 'Rywal',
    })
    expect(pilotMessagesCounts(single)).toEqual({ threads: 2, announcements: 1, threadMessages: 6 })
  })
})
