import { describe, expect, it } from '@jest/globals'
import {
  dayBeforeReminderAt,
  dueReminder,
  helpTooSoon,
  nextHelpRequestAt,
  soonReminderAt,
  transition,
  unfilledNoticeDue,
} from '../rules'
import { buildShareText, shareSlots, type ShareSlot } from '../share-text'

// Phase 3 of the volunteer duty spec (REQ-VD11…REQ-VD13; #1128): swap transitions, reminder times, the "still unfilled"
// notice, the 6-hour help rule and the share text.

const at = (iso: string) => new Date(iso)
const ZONE = 'Europe/Warsaw'
// 10:00 club time (UTC+1 in December).
const START = at('2026-12-12T09:00:00Z')

describe('swap transitions', () => {
  it('asks for a swap only from a confirmed sign-up', () => {
    expect(transition('confirmed', 'request_swap')).toBe('swap_requested')
    expect(transition('swap_requested', 'request_swap')).toBeNull()
    expect(transition('withdrawn', 'request_swap')).toBeNull()
  })

  it('ends only a swap request as swapped', () => {
    expect(transition('swap_requested', 'swap')).toBe('swapped')
    expect(transition('confirmed', 'swap')).toBeNull()
    expect(transition('swapped', 'swap')).toBeNull()
  })
})

describe('reminders', () => {
  it('reminds the day before at 18:00 club time and 2 hours before the start', () => {
    expect(dayBeforeReminderAt(START, ZONE).toISOString()).toBe('2026-12-11T17:00:00.000Z')
    expect(soonReminderAt(START).toISOString()).toBe('2026-12-12T07:00:00.000Z')
  })

  it('uses the club-zone date of the start, not the UTC one', () => {
    // 00:30 on 13 December in Warsaw is still 12 December in UTC: the reminder goes on the evening of the 12th.
    expect(dayBeforeReminderAt(at('2026-12-12T23:30:00Z'), ZONE).toISOString()).toBe('2026-12-12T17:00:00.000Z')
  })

  it('answers the reminder due at each moment, never after the start', () => {
    expect(dueReminder(START, ZONE, at('2026-12-11T16:59:00Z'))).toBeNull()
    expect(dueReminder(START, ZONE, at('2026-12-11T17:00:00Z'))).toBe('reminder_day')
    expect(dueReminder(START, ZONE, at('2026-12-12T06:59:00Z'))).toBe('reminder_day')
    expect(dueReminder(START, ZONE, at('2026-12-12T07:00:00Z'))).toBe('reminder_soon')
    expect(dueReminder(START, ZONE, at('2026-12-12T08:59:00Z'))).toBe('reminder_soon')
    expect(dueReminder(START, ZONE, START)).toBeNull()
  })
})

describe('the "still unfilled" notice', () => {
  const slot = { startsAt: START, capacity: 2, taken: 1 }

  it('is due within 24 hours of the start while places are free', () => {
    expect(unfilledNoticeDue(slot, at('2026-12-11T08:59:00Z'))).toBe(false)
    expect(unfilledNoticeDue(slot, at('2026-12-11T09:00:00Z'))).toBe(true)
    expect(unfilledNoticeDue(slot, at('2026-12-12T08:59:00Z'))).toBe(true)
    expect(unfilledNoticeDue(slot, START)).toBe(false)
  })

  it('is not due for a full slot', () => {
    expect(unfilledNoticeDue({ ...slot, taken: 2 }, at('2026-12-12T08:00:00Z'))).toBe(false)
  })
})

describe('the 6-hour help rule', () => {
  it('lets the first request go at once', () => {
    expect(nextHelpRequestAt(null)).toBeNull()
    expect(helpTooSoon(null, START)).toBe(false)
  })

  it('refuses another request for 6 hours', () => {
    const last = at('2026-12-11T09:00:00Z')
    expect(nextHelpRequestAt(last)?.toISOString()).toBe('2026-12-11T15:00:00.000Z')
    expect(helpTooSoon(last, at('2026-12-11T14:59:59Z'))).toBe(true)
    expect(helpTooSoon(last, at('2026-12-11T15:00:00Z'))).toBe(false)
  })
})

describe('share text', () => {
  const slots: ShareSlot[] = [
    { name: 'Stolik', startsAt: '2026-12-12T09:00:00Z', endsAt: '2026-12-12T11:00:00Z', free: 1 },
    { name: 'Bufet', startsAt: '2026-12-12T08:00:00Z', endsAt: '2026-12-12T12:00:00Z', free: 2 },
    { name: 'Apteczka', startsAt: '2026-12-12T09:00:00Z', endsAt: '2026-12-12T11:00:00Z', free: 1 },
    { name: 'Rozstawienie', startsAt: '2026-12-12T07:00:00Z', endsAt: '2026-12-12T08:00:00Z', free: 0 },
  ]
  const lines = {
    heading: 'Dyżury — Mecz domowy, sob 12.12',
    slot: (slot: ShareSlot) => `${slot.name}: ${String(slot.free)} wolne`,
    footer: 'Zapisy w Vereino: https://club.example/club/occurrences/x#duties',
  }

  it('lists the slots with free places, earliest first and by name', () => {
    expect(shareSlots(slots).map((slot) => slot.name)).toEqual(['Bufet', 'Apteczka', 'Stolik'])
  })

  it('builds the heading, one line per open slot and the link', () => {
    expect(buildShareText(slots, lines)).toBe(
      [
        'Dyżury — Mecz domowy, sob 12.12',
        'Bufet: 2 wolne',
        'Apteczka: 1 wolne',
        'Stolik: 1 wolne',
        'Zapisy w Vereino: https://club.example/club/occurrences/x#duties',
      ].join('\n'),
    )
  })

  it('has nothing to share when every slot is full', () => {
    expect(buildShareText([{ ...slots[3] } as ShareSlot], lines)).toBeNull()
  })
})
