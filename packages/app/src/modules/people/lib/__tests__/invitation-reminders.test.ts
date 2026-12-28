// The one reminder to a family that has not joined (family invitations spec REQ-FI05, DD-FI05, DD-FI08; #1848).
import { describe, expect, it } from '@jest/globals'
import {
  FIRST_INVITATION_LINK_WINDOW_MS,
  INVITATION_REMINDER_CATCH_UP_DAYS,
  invitationReminderDecision,
  invitationReminderKey,
  invitationRemindersOn,
  liveLinkHoldsReminder,
} from '../invitation-reminders'

const TODAY = '2026-12-22'
const due = (invitedOn: string, overrides: Partial<Parameters<typeof invitationReminderDecision>[0]> = {}) =>
  invitationReminderDecision({ days: 5, invitedOn, today: TODAY, reminded: false, liveLink: false, ...overrides })

describe('invitationReminderKey', () => {
  it('names the person, so one person is reminded once whatever the setting or a new account', () => {
    expect(invitationReminderKey('p-1')).toBe('people:invitation-reminder:p-1')
  })
})

describe('invitationRemindersOn', () => {
  it('sends only with VEREINO_INVITATION_REMINDERS=on', () => {
    expect(invitationRemindersOn({ VEREINO_INVITATION_REMINDERS: 'on' })).toBe(true)
    expect(invitationRemindersOn({ VEREINO_INVITATION_REMINDERS: ' ON ' })).toBe(true)
    expect(invitationRemindersOn({ VEREINO_INVITATION_REMINDERS: '1' })).toBe(false)
    expect(invitationRemindersOn({ VEREINO_INVITATION_REMINDERS: 'off' })).toBe(false)
    expect(invitationRemindersOn({})).toBe(false)
  })
})

describe('invitationReminderDecision', () => {
  it('is due from N days after the invitation until N + 14 days (DD-FI08)', () => {
    expect(INVITATION_REMINDER_CATCH_UP_DAYS).toBe(14)
    expect(due('2026-12-18')).toEqual({ due: false, reason: 'outside_window' })
    expect(due('2026-12-17')).toEqual({ due: true })
    expect(due('2026-12-03')).toEqual({ due: true })
    expect(due('2026-12-02')).toEqual({ due: false, reason: 'outside_window' })
    // Across a month and a year boundary.
    expect(due('2026-12-28', { today: '2027-01-02' })).toEqual({ due: true })
  })

  it('sends nothing with N = 0', () => {
    expect(due('2026-12-17', { days: 0 })).toEqual({ due: false, reason: 'off' })
  })

  it('follows the club setting N', () => {
    expect(due('2026-12-15', { days: 7 })).toEqual({ due: true })
    expect(due('2026-12-16', { days: 7 })).toEqual({ due: false, reason: 'outside_window' })
  })

  it('never reminds twice, and leaves a live link in place', () => {
    expect(due('2026-12-17', { reminded: true })).toEqual({ due: false, reason: 'sent' })
    expect(due('2026-12-17', { liveLink: true })).toEqual({ due: false, reason: 'live_link' })
    expect(due('2026-12-17', { reminded: true, liveLink: true })).toEqual({ due: false, reason: 'sent' })
  })
})

describe('liveLinkHoldsReminder (#2049)', () => {
  const invitedAt = new Date('2026-12-17T10:00:00Z')
  const at = (offsetMs: number) => new Date(invitedAt.getTime() + offsetMs)

  it('holds nothing back without a live link', () => {
    expect(liveLinkHoldsReminder(null, invitedAt)).toBe(false)
  })

  it('lets the unstarted link of the first invitation e-mail through, so the reminder comes on day N', () => {
    expect(liveLinkHoldsReminder({ createdAt: at(2_000), usedCount: 0 }, invitedAt)).toBe(false)
    expect(liveLinkHoldsReminder({ createdAt: at(FIRST_INVITATION_LINK_WINDOW_MS), usedCount: 0 }, invitedAt)).toBe(
      false,
    )
  })

  it('holds the reminder back for a link the guardian started, even the first one (a setup under way)', () => {
    expect(liveLinkHoldsReminder({ createdAt: at(2_000), usedCount: 1 }, invitedAt)).toBe(true)
  })

  it('holds the reminder back for a link staff issued later (shared or sent again)', () => {
    expect(liveLinkHoldsReminder({ createdAt: at(FIRST_INVITATION_LINK_WINDOW_MS + 1), usedCount: 0 }, invitedAt)).toBe(
      true,
    )
    expect(liveLinkHoldsReminder({ createdAt: at(3 * 24 * 60 * 60 * 1000), usedCount: 0 }, invitedAt)).toBe(true)
  })
})
