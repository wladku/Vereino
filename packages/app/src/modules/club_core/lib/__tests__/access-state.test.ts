import { describe, expect, it } from '@jest/globals'
import {
  accessBannerOf,
  accessStateView,
  clubTodayIn,
  daysFromTo,
  instanceMayAct,
  nextAccessState,
  restrictionCauseOf,
  restrictionSwitchOn,
  restrictionsActive,
  stageRestricts,
  storedRestrictionCause,
  type AccessStateInput,
  type StoredAccessState,
} from '../access-state'

const RESTRICTION = {
  stage: 'read_only' as const,
  startedOn: '2027-05-02',
  readOnlyFrom: '2027-05-16',
  deletionDate: '2027-08-14',
}

const INPUT: AccessStateInput = {
  status: 'deciding',
  termEndsOn: '2027-04-30',
  firstPaidMonth: '2027-05-01',
  priceGuaranteedUntil: '2028-04-30',
  contactEmail: 'contact@example.org',
  restriction: null,
}

const SENT = new Date('2027-04-01T08:00:00Z')

function stored(overrides: Partial<StoredAccessState> = {}): StoredAccessState {
  return {
    ...INPUT,
    ending30SentAt: SENT,
    ending7SentAt: SENT,
    graceNoticeSentAt: SENT,
    readOnlyNoticeSentAt: SENT,
    deletion30SentAt: SENT,
    deletion7SentAt: SENT,
    ...overrides,
  }
}

describe('the switch and the instance (club access state spec DD-AS05, #1529)', () => {
  it('reads the restriction switch', () => {
    expect(restrictionSwitchOn({ VEREINO_PILOT_LAPSE_RULE: ' ON ' })).toBe(true)
    expect(restrictionSwitchOn({ VEREINO_PILOT_LAPSE_RULE: 'yes' })).toBe(false)
    expect(restrictionSwitchOn({})).toBe(false)
  })

  it('acts on production or with the allow flag only', () => {
    expect(instanceMayAct({ VEREINO_ENVIRONMENT: 'production' })).toBe(true)
    expect(instanceMayAct({ VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION: 'true' })).toBe(true)
    expect(instanceMayAct({ VEREINO_ENVIRONMENT: 'staging', VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION: 'no' })).toBe(
      false,
    )
    expect(instanceMayAct({})).toBe(false)
  })

  it('restricts only with both', () => {
    expect(restrictionsActive({ VEREINO_PILOT_LAPSE_RULE: 'on', VEREINO_ENVIRONMENT: 'production' })).toBe(true)
    expect(restrictionsActive({ VEREINO_PILOT_LAPSE_RULE: 'on' })).toBe(false)
    expect(restrictionsActive({ VEREINO_ENVIRONMENT: 'production' })).toBe(false)
  })

  it('knows the restricting stages', () => {
    expect(stageRestricts('read_only')).toBe(true)
    expect(stageRestricts('due_for_deletion')).toBe(true)
    expect(stageRestricts('grace')).toBe(false)
    expect(stageRestricts(null)).toBe(false)
  })
})

describe('the read model', () => {
  it('derives the banner from the status', () => {
    expect(accessBannerOf('deciding')).toBe('ending')
    expect(accessBannerOf('no_decision')).toBe('ended')
    expect(accessBannerOf('trial')).toBeNull()
  })

  it('counts days and finds the club today', () => {
    expect(daysFromTo('2027-04-01', '2027-04-30')).toBe(29)
    expect(daysFromTo('2027-05-02', '2027-04-30')).toBe(-2)
    expect(clubTodayIn(new Date('2027-03-31T23:30:00Z'), 'Europe/Warsaw')).toBe('2027-04-01')
    expect(clubTodayIn(new Date('2027-03-31T23:30:00Z'), 'Not/AZone')).toBe('2027-04-01')
  })

  it('shows the dates and hides the stage while the switch is off', () => {
    const state = { ...INPUT, status: 'no_decision' as const, restriction: RESTRICTION }
    expect(accessStateView(state, '2027-05-20', false)).toEqual({
      status: 'no_decision',
      termEndsOn: '2027-04-30',
      daysLeft: -20,
      firstPaidMonth: '2027-05-01',
      priceGuaranteedUntil: '2028-04-30',
      contactEmail: 'contact@example.org',
      banner: 'ended',
      restrictionStage: null,
      restrictionCause: null,
      readOnlyFrom: null,
      deletionDate: null,
    })
    expect(accessStateView(state, '2027-05-20', true)).toMatchObject({
      restrictionStage: 'read_only',
      restrictionCause: 'pilot_ended',
      readOnlyFrom: '2027-05-16',
      deletionDate: '2027-08-14',
    })
    expect(accessStateView({ ...INPUT, termEndsOn: null }, '2027-05-20', true).daysLeft).toBeNull()
  })
})

describe('nextAccessState', () => {
  it('creates a state with no notice sent and clears to none', () => {
    expect(nextAccessState(null, INPUT)).toEqual({
      changed: true,
      next: {
        ...INPUT,
        ending30SentAt: null,
        ending7SentAt: null,
        graceNoticeSentAt: null,
        readOnlyNoticeSentAt: null,
        deletion30SentAt: null,
        deletion7SentAt: null,
      },
    })
    expect(nextAccessState(stored(), null)).toEqual({ next: null, changed: true })
    expect(nextAccessState(null, null)).toEqual({ next: null, changed: false })
  })

  it('keeps the timestamps for equal input', () => {
    expect(nextAccessState(stored({ restriction: RESTRICTION }), { ...INPUT, restriction: RESTRICTION })).toEqual({
      next: stored({ restriction: RESTRICTION }),
      changed: false,
    })
    expect(nextAccessState(stored(), INPUT).changed).toBe(false)
  })

  it('clears the end reminders when the end moves', () => {
    const plan = nextAccessState(stored({ restriction: RESTRICTION }), {
      ...INPUT,
      termEndsOn: '2027-05-31',
      restriction: RESTRICTION,
    })
    expect(plan.changed).toBe(true)
    expect(plan.next).toMatchObject({ ending30SentAt: null, ending7SentAt: null, graceNoticeSentAt: SENT })
  })

  it('clears the restriction notices when the restriction is cleared or a new one starts', () => {
    const current = stored({ restriction: RESTRICTION })
    expect(nextAccessState(current, INPUT).next).toMatchObject({ graceNoticeSentAt: null, ending30SentAt: SENT })
    const later = { ...RESTRICTION, stage: 'grace' as const, startedOn: '2027-06-01' }
    expect(nextAccessState(current, { ...INPUT, restriction: later }).next).toMatchObject({
      readOnlyNoticeSentAt: null,
    })
    expect(nextAccessState(stored(), { ...INPUT, restriction: RESTRICTION }).next).toMatchObject({
      readOnlyNoticeSentAt: null,
    })
  })

  it('keeps them for a stage move or an earlier start of the same restriction', () => {
    const current = stored({ restriction: { ...RESTRICTION, stage: 'grace' } })
    const moved = nextAccessState(current, { ...INPUT, restriction: RESTRICTION })
    expect(moved).toMatchObject({ changed: true, next: { graceNoticeSentAt: SENT } })
    const earlier = { ...RESTRICTION, startedOn: '2027-03-01', readOnlyFrom: '2027-03-15', deletionDate: '2027-06-13' }
    expect(nextAccessState(stored({ restriction: RESTRICTION }), { ...INPUT, restriction: earlier })).toMatchObject({
      changed: true,
      next: { readOnlyNoticeSentAt: SENT },
    })
  })

  it('reports every changed field', () => {
    const current = stored({ restriction: RESTRICTION })
    const base = { ...INPUT, restriction: RESTRICTION }
    for (const patch of [
      { status: 'paid' as const },
      { firstPaidMonth: null },
      { priceGuaranteedUntil: null },
      { contactEmail: null },
      { restriction: { ...RESTRICTION, readOnlyFrom: '2027-05-17' } },
      { restriction: { ...RESTRICTION, deletionDate: '2027-08-15' } },
    ]) {
      expect(nextAccessState(current, { ...base, ...patch }).changed).toBe(true)
    }
  })
})

describe('the cause of a restriction (#1953)', () => {
  const overdue = { ...RESTRICTION, cause: 'payment_overdue' as const }

  it('reads a missing cause as a pilot that ended', () => {
    expect(restrictionCauseOf(RESTRICTION)).toBe('pilot_ended')
    expect(restrictionCauseOf({ ...RESTRICTION, cause: 'pilot_ended' })).toBe('pilot_ended')
    expect(restrictionCauseOf(overdue)).toBe('payment_overdue')
  })

  it('shows the cause with the stage only', () => {
    const state = { ...INPUT, status: 'paid' as const, termEndsOn: null, restriction: overdue }
    expect(accessStateView(state, '2027-05-20', true)).toMatchObject({
      banner: null,
      restrictionStage: 'read_only',
      restrictionCause: 'payment_overdue',
      readOnlyFrom: '2027-05-16',
      deletionDate: '2027-08-14',
    })
    expect(accessStateView(state, '2027-05-20', false).restrictionCause).toBeNull()
    expect(accessStateView(INPUT, '2027-05-20', true).restrictionCause).toBeNull()
  })

  it('treats a missing and an explicit pilot_ended cause as the same restriction', () => {
    const plan = nextAccessState(stored({ restriction: RESTRICTION }), {
      ...INPUT,
      restriction: { ...RESTRICTION, cause: 'pilot_ended' },
    })
    expect(plan.changed).toBe(false)
  })

  it('starts a new restriction (notices unsent) when the cause changes, whatever the dates', () => {
    const plan = nextAccessState(stored({ restriction: RESTRICTION }), { ...INPUT, restriction: overdue })
    expect(plan).toMatchObject({
      changed: true,
      next: {
        restriction: overdue,
        readOnlyNoticeSentAt: null,
        graceNoticeSentAt: null,
        deletion30SentAt: null,
        deletion7SentAt: null,
        ending30SentAt: SENT,
      },
    })
    const back = nextAccessState(stored({ restriction: overdue }), { ...INPUT, restriction: RESTRICTION })
    expect(back).toMatchObject({ changed: true, next: { readOnlyNoticeSentAt: null } })
  })

  it('keeps the notices of the same overdue payment', () => {
    const plan = nextAccessState(stored({ restriction: overdue }), { ...INPUT, restriction: overdue })
    expect(plan).toMatchObject({ changed: false, next: { readOnlyNoticeSentAt: SENT } })
  })
})

describe('storedRestrictionCause (#2019)', () => {
  it('keeps a known cause and reads anything else as pilot_ended', () => {
    expect(storedRestrictionCause('payment_overdue')).toBe('payment_overdue')
    expect(storedRestrictionCause('pilot_ended')).toBe('pilot_ended')
    for (const value of [null, undefined, '', 'unknown', 7]) expect(storedRestrictionCause(value)).toBe('pilot_ended')
  })
})
