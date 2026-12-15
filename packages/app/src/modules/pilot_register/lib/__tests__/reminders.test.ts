import { describe, expect, it } from '@jest/globals'
import {
  dueReminder,
  operatorContactAddress,
  operatorReminderAddress,
  reminderKey,
  reminderSentField,
  type ReminderState,
} from '../reminders'
import { DECIDING_DAYS, dailyStatus } from '../status'

const SENT = new Date('2027-03-15T02:30:00Z')

function state(overrides: Partial<ReminderState>): ReminderState {
  return { status: 'pilot', daysLeft: 30, reminder30SentAt: null, reminder7SentAt: null, ...overrides }
}

describe('dailyStatus (#995)', () => {
  it('moves a running pilot to deciding from 30 days before the end', () => {
    expect(DECIDING_DAYS).toBe(30)
    expect(dailyStatus('pilot', 31)).toBe('pilot')
    expect(dailyStatus('pilot', 30)).toBe('deciding')
    expect(dailyStatus('pilot', 0)).toBe('deciding')
    expect(dailyStatus('deciding', 12)).toBe('deciding')
  })

  it('moves pilot and deciding to no_decision from the day after the end', () => {
    expect(dailyStatus('deciding', -1)).toBe('no_decision')
    expect(dailyStatus('pilot', -40)).toBe('no_decision')
  })

  it('leaves every other status and a row without an end alone', () => {
    expect(dailyStatus('pilot', null)).toBe('pilot')
    expect(dailyStatus('awaiting_activation', 3)).toBe('awaiting_activation')
    expect(dailyStatus('paid', -3)).toBe('paid')
    expect(dailyStatus('ended', 3)).toBe('ended')
    expect(dailyStatus('no_decision', -3)).toBe('no_decision')
  })
})

describe('dueReminder (#995)', () => {
  it('sends nothing before 30 days, after the end, without an end or for a decided club', () => {
    expect(dueReminder(state({ daysLeft: 31 }))).toBeNull()
    expect(dueReminder(state({ daysLeft: -1 }))).toBeNull()
    expect(dueReminder(state({ daysLeft: null }))).toBeNull()
    expect(dueReminder(state({ status: 'paid', daysLeft: 5 }))).toBeNull()
    expect(dueReminder(state({ status: 'ended', daysLeft: 20 }))).toBeNull()
    expect(dueReminder(state({ status: 'no_decision', daysLeft: 3 }))).toBeNull()
    expect(dueReminder(state({ status: 'awaiting_activation', daysLeft: 3 }))).toBeNull()
  })

  it('sends the 30-day reminder once while more than 7 days remain', () => {
    expect(dueReminder(state({ daysLeft: 30 }))).toBe(30)
    expect(dueReminder(state({ status: 'deciding', daysLeft: 8 }))).toBe(30)
    expect(dueReminder(state({ daysLeft: 20, reminder30SentAt: SENT }))).toBeNull()
  })

  it('sends the 7-day reminder once until the last day, skipping a missed 30-day one', () => {
    expect(dueReminder(state({ status: 'deciding', daysLeft: 7, reminder30SentAt: SENT }))).toBe(7)
    expect(dueReminder(state({ status: 'deciding', daysLeft: 0 }))).toBe(7)
    expect(dueReminder(state({ status: 'deciding', daysLeft: 3, reminder7SentAt: SENT }))).toBeNull()
  })

  it('names the field and the idempotency keys', () => {
    expect(reminderSentField(30)).toBe('reminder30SentAt')
    expect(reminderSentField(7)).toBe('reminder7SentAt')
    expect(reminderKey('org-1', '2027-04-14', 30, 'club')).toBe('pilot:org-1:2027-04-14:30')
    expect(reminderKey('org-1', '2027-04-14', 7, 'operator')).toBe('pilot:org-1:2027-04-14:7:operator')
  })
})

describe('operator addresses (#995, Q-PR08)', () => {
  it('reads the two addresses from the environment', () => {
    expect(operatorReminderAddress({ VEREINO_OPERATOR_EMAIL: ' ops@vereino.example ' })).toBe('ops@vereino.example')
    expect(operatorReminderAddress({})).toBeNull()
    expect(operatorReminderAddress({ VEREINO_OPERATOR_EMAIL: 'not an address' })).toBeNull()
    expect(operatorContactAddress({ VEREINO_OPERATOR_CONTACT_EMAIL: 'hello@vereino.example' })).toBe(
      'hello@vereino.example',
    )
    expect(operatorContactAddress({ VEREINO_OPERATOR_CONTACT_EMAIL: '' })).toBeNull()
  })
})
