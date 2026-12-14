import { describe, expect, it } from '@jest/globals'
import {
  dueAccessNotices,
  dueEndingNotice,
  dueRestrictionNotice,
  endingDays,
  endingNoticeKey,
  isEndingNotice,
  noticeStampField,
  restrictionNoticeKey,
} from '../access-notices'
import type { StoredAccessState } from '../access-state'

const SENT = new Date('2027-04-01T08:00:00Z')
const ORG = '11111111-1111-4111-8111-111111111111'

function state(overrides: Partial<StoredAccessState> = {}): StoredAccessState {
  return {
    status: 'trial',
    termEndsOn: '2027-04-30',
    firstPaidMonth: '2027-05-01',
    priceGuaranteedUntil: '2028-04-30',
    contactEmail: null,
    restriction: null,
    ending30SentAt: null,
    ending7SentAt: null,
    graceNoticeSentAt: null,
    readOnlyNoticeSentAt: null,
    deletion30SentAt: null,
    deletion7SentAt: null,
    ...overrides,
  }
}

const READ_ONLY = {
  stage: 'read_only' as const,
  startedOn: '2027-05-02',
  readOnlyFrom: '2027-05-16',
  deletionDate: '2027-08-14',
}

describe('end reminders (REQ-PR08 through club_core, #1529)', () => {
  it('sends the 30-day and the 7-day reminder once, a late run only the one that fits', () => {
    expect(dueEndingNotice(state(), '2027-03-30')).toBeNull()
    expect(dueEndingNotice(state(), '2027-03-31')).toBe('ending_30')
    expect(dueEndingNotice(state({ status: 'deciding', ending30SentAt: SENT }), '2027-04-10')).toBeNull()
    expect(dueEndingNotice(state(), '2027-04-23')).toBe('ending_7')
    expect(dueEndingNotice(state({ ending7SentAt: SENT }), '2027-04-30')).toBeNull()
    expect(dueEndingNotice(state(), '2027-05-01')).toBeNull()
  })

  it('needs a running term with an end', () => {
    expect(dueEndingNotice(state({ status: 'paid' }), '2027-04-23')).toBeNull()
    expect(dueEndingNotice(state({ termEndsOn: null }), '2027-04-23')).toBeNull()
  })
})

describe('restriction notices (REQ-PR12)', () => {
  const grace = { ...READ_ONLY, stage: 'grace' as const }

  it('sends the grace and the read-only notice once', () => {
    expect(dueRestrictionNotice(state({ restriction: grace }), '2027-05-02')).toBe('grace')
    expect(dueRestrictionNotice(state({ restriction: grace, graceNoticeSentAt: SENT }), '2027-05-03')).toBeNull()
    expect(dueRestrictionNotice(state({ restriction: READ_ONLY }), '2027-05-16')).toBe('read_only')
  })

  it('sends the 30- and 7-day deletion notices, a late run only the one that fits', () => {
    const sent = { restriction: READ_ONLY, readOnlyNoticeSentAt: SENT }
    expect(dueRestrictionNotice(state(sent), '2027-07-14')).toBeNull()
    expect(dueRestrictionNotice(state(sent), '2027-07-15')).toBe('del30')
    expect(dueRestrictionNotice(state({ ...sent, deletion30SentAt: SENT }), '2027-07-20')).toBeNull()
    expect(dueRestrictionNotice(state(sent), '2027-08-07')).toBe('del7')
    expect(dueRestrictionNotice(state({ ...sent, deletion7SentAt: SENT }), '2027-08-08')).toBeNull()
  })

  it('sends nothing without a restriction, without an end or when due for deletion', () => {
    expect(dueRestrictionNotice(state(), '2027-05-02')).toBeNull()
    expect(dueRestrictionNotice(state({ restriction: grace, termEndsOn: null }), '2027-05-02')).toBeNull()
    const due = { ...READ_ONLY, stage: 'due_for_deletion' as const }
    expect(dueRestrictionNotice(state({ restriction: due }), '2027-08-14')).toBeNull()
  })
})

describe('dueAccessNotices', () => {
  const both = state({ status: 'deciding', restriction: { ...READ_ONLY, stage: 'grace' } })

  it('applies the gates', () => {
    expect(dueAccessNotices(both, '2027-04-23', { mayAct: true, restrictionsActive: true })).toEqual([
      'ending_7',
      'grace',
    ])
    expect(dueAccessNotices(both, '2027-04-23', { mayAct: false, restrictionsActive: false })).toEqual([])
  })
})

describe('fields and keys', () => {
  it('names the stamp field of each notice', () => {
    expect(noticeStampField('ending_30')).toBe('ending30SentAt')
    expect(noticeStampField('ending_7')).toBe('ending7SentAt')
    expect(noticeStampField('grace')).toBe('graceNoticeSentAt')
    expect(noticeStampField('read_only')).toBe('readOnlyNoticeSentAt')
    expect(noticeStampField('del30')).toBe('deletion30SentAt')
    expect(noticeStampField('del7')).toBe('deletion7SentAt')
  })

  it('keeps the pilot register dispatch keys', () => {
    expect(isEndingNotice('ending_30')).toBe(true)
    expect(isEndingNotice('ending_7')).toBe(true)
    expect(isEndingNotice('grace')).toBe(false)
    expect(endingDays('ending_30')).toBe(30)
    expect(endingDays('ending_7')).toBe(7)
    expect(endingNoticeKey(ORG, '2027-04-30', 'ending_7')).toBe(`pilot:${ORG}:2027-04-30:7`)
    expect(restrictionNoticeKey(ORG, '2027-05-02', 'del30')).toBe(`pilot-lapse:${ORG}:2027-05-02:del30`)
  })
})
