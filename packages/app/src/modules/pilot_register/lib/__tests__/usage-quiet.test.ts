import { describe, expect, it } from '@jest/globals'
import {
  QUIET_DAYS_DEFAULT,
  isQuietOn,
  isQuietWatched,
  quietNoticeKey,
  quietStep,
  quietThreshold,
  quietWatchStart,
  usageMailAllowed,
  type QuietRow,
} from '../usage-quiet'

const counted: QuietRow = {
  counted: true,
  stagingPilot: false,
  status: 'pilot',
  startDate: '2027-01-15',
  stagingPilotSince: null,
  clubDeleted: false,
}
const staging: QuietRow = { ...counted, counted: false, stagingPilot: true, stagingPilotSince: '2027-02-01' }

describe('quietThreshold', () => {
  it('is 14 days unless VEREINO_USAGE_QUIET_DAYS names 1–90 whole days', () => {
    expect(QUIET_DAYS_DEFAULT).toBe(14)
    expect(quietThreshold({})).toBe(14)
    expect(quietThreshold({ VEREINO_USAGE_QUIET_DAYS: ' 21 ' })).toBe(21)
    expect(quietThreshold({ VEREINO_USAGE_QUIET_DAYS: '1' })).toBe(1)
    expect(quietThreshold({ VEREINO_USAGE_QUIET_DAYS: '90' })).toBe(90)
    expect(quietThreshold({ VEREINO_USAGE_QUIET_DAYS: '0' })).toBe(14)
    expect(quietThreshold({ VEREINO_USAGE_QUIET_DAYS: '91' })).toBe(14)
    expect(quietThreshold({ VEREINO_USAGE_QUIET_DAYS: '7.5' })).toBe(14)
    expect(quietThreshold({ VEREINO_USAGE_QUIET_DAYS: 'two weeks' })).toBe(14)
  })
})

describe('isQuietWatched and quietWatchStart', () => {
  it('watches a started counted row and a staging pilot', () => {
    expect(isQuietWatched(counted)).toBe(true)
    expect(isQuietWatched({ ...counted, status: 'paid' })).toBe(true)
    expect(isQuietWatched(staging)).toBe(true)
    expect(quietWatchStart(counted)).toBe('2027-01-15')
    expect(quietWatchStart(staging)).toBe('2027-02-01')
  })

  it('never watches a row awaiting activation, an ended row, a deleted club or an unmarked not counted row', () => {
    expect(isQuietWatched({ ...counted, status: 'awaiting_activation' })).toBe(false)
    expect(isQuietWatched({ ...counted, status: 'ended' })).toBe(false)
    expect(isQuietWatched({ ...staging, clubDeleted: true })).toBe(false)
    expect(isQuietWatched({ ...staging, stagingPilot: false })).toBe(false)
  })
})

describe('isQuietOn', () => {
  it('carries the latest staff value forward to the recorded day', () => {
    expect(isQuietOn('2027-03-16', { day: '2027-03-16', daysSince: 14 }, null, 14)).toBe(true)
    expect(isQuietOn('2027-03-16', { day: '2027-03-16', daysSince: 13 }, null, 14)).toBe(false)
    expect(isQuietOn('2027-03-16', { day: '2027-03-14', daysSince: 12 }, null, 14)).toBe(true)
    // A staff value from after the day is not carried backwards.
    expect(isQuietOn('2027-03-14', { day: '2027-03-16', daysSince: 13 }, null, 14)).toBe(false)
  })

  it('without a staff value, is quiet once the watch started at least the threshold before', () => {
    expect(isQuietOn('2027-03-16', null, '2027-03-02', 14)).toBe(true)
    expect(isQuietOn('2027-03-16', null, '2027-03-03', 14)).toBe(false)
    expect(isQuietOn('2027-03-16', null, null, 14)).toBe(false)
  })
})

describe('quietStep', () => {
  const none = { quietSince: null, lastNotice: null }
  const spell = { quietSince: '2027-03-02', lastNotice: 0 }

  it('starts a spell with the start e-mail', () => {
    expect(quietStep({ watched: true, quiet: true, today: '2027-03-02', state: none })).toEqual({
      next: { quietSince: '2027-03-02', lastNotice: 0 },
      changed: true,
      notice: { kind: 'start' },
      event: 'started',
    })
  })

  it('sends reminder n from quietSince + 7·n, only the latest due one, once', () => {
    expect(quietStep({ watched: true, quiet: true, today: '2027-03-08', state: spell }).changed).toBe(false)
    expect(quietStep({ watched: true, quiet: true, today: '2027-03-09', state: spell })).toEqual({
      next: { quietSince: '2027-03-02', lastNotice: 1 },
      changed: true,
      notice: { kind: 'reminder', n: 1 },
      event: null,
    })
    expect(
      quietStep({ watched: true, quiet: true, today: '2027-03-15', state: { ...spell, lastNotice: 1 } }).notice,
    ).toBeNull()
    // A skipped week: only reminder 3 goes.
    expect(
      quietStep({ watched: true, quiet: true, today: '2027-03-24', state: { ...spell, lastNotice: 1 } }).notice,
    ).toEqual({ kind: 'reminder', n: 3 })
    expect(
      quietStep({ watched: true, quiet: true, today: '2027-03-09', state: { ...spell, lastNotice: null } }).notice,
    ).toEqual({ kind: 'reminder', n: 1 })
  })

  it('ends the spell with the back e-mail when staff sign in again', () => {
    expect(quietStep({ watched: true, quiet: false, today: '2027-03-20', state: spell })).toEqual({
      next: none,
      changed: true,
      notice: { kind: 'back' },
      event: 'ended',
    })
  })

  it('clears the spell without an e-mail when the row stops being watched', () => {
    expect(quietStep({ watched: false, quiet: true, today: '2027-03-20', state: spell })).toEqual({
      next: none,
      changed: true,
      notice: null,
      event: 'ended',
    })
  })

  it('changes nothing for a row without a spell that is not quiet or not watched', () => {
    expect(quietStep({ watched: true, quiet: false, today: '2027-03-20', state: none }).changed).toBe(false)
    expect(quietStep({ watched: false, quiet: true, today: '2027-03-20', state: none }).changed).toBe(false)
  })
})

describe('quietNoticeKey and usageMailAllowed', () => {
  it('keys each e-mail per spell and reminder number', () => {
    expect(quietNoticeKey('org', '2027-03-02', { kind: 'start' })).toBe('usage-quiet:org:2027-03-02:start')
    expect(quietNoticeKey('org', '2027-03-02', { kind: 'reminder', n: 2 })).toBe(
      'usage-quiet:org:2027-03-02:reminder:2',
    )
    expect(quietNoticeKey('org', '2027-03-02', { kind: 'back' })).toBe('usage-quiet:org:2027-03-02:back')
  })

  it('mails about a counted row only where the register acts, and about a staging pilot always', () => {
    expect(usageMailAllowed({ counted: true, stagingPilot: false }, true)).toBe(true)
    expect(usageMailAllowed({ counted: true, stagingPilot: false }, false)).toBe(false)
    expect(usageMailAllowed({ counted: false, stagingPilot: true }, false)).toBe(true)
    expect(usageMailAllowed({ counted: false, stagingPilot: false }, true)).toBe(false)
  })
})
