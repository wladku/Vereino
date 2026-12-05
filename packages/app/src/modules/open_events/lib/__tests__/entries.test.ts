import { describe, expect, it } from '@jest/globals'
import {
  acceptNeedsOverLimit,
  birthYearFits,
  cleanName,
  comparableName,
  confirmedState,
  entrantKeySource,
  entryCounts,
  eventEnded,
  eventRetentionCutoff,
  eventStarted,
  freedCategories,
  freedPlaceKey,
  isCategoryFull,
  normalizeEmail,
  normalizePhone,
  signupAllowedOnInstance,
  unconfirmedCutoff,
  waitingNumbers,
} from '../entries'
import { feeForTier, tierClaimProblem } from '../fees'
import {
  entryTransitions,
  isClosedState,
  isDecidableState,
  isLiveState,
  isWithdrawableState,
  tabOf,
  tabStates,
} from '../states'

describe('entry states (DD-OE08)', () => {
  it('allows the moves of the life cycle and nothing else', () => {
    expect(entryTransitions.canTransition('unconfirmed', 'new')).toBe(true)
    expect(entryTransitions.canTransition('unconfirmed', 'waiting')).toBe(true)
    expect(entryTransitions.canTransition('waiting', 'new')).toBe(true)
    expect(entryTransitions.canTransition('accepted', 'withdrawn')).toBe(true)
    expect(entryTransitions.canTransition('accepted', 'cancelled')).toBe(true)
    expect(entryTransitions.canTransition('accepted', 'rejected')).toBe(false)
    expect(entryTransitions.canTransition('unconfirmed', 'accepted')).toBe(false)
    expect(entryTransitions.canTransition('rejected', 'new')).toBe(false)
  })

  it('classifies states', () => {
    expect(isLiveState('accepted')).toBe(true)
    expect(isLiveState('withdrawn')).toBe(false)
    expect(isDecidableState('waiting')).toBe(true)
    expect(isDecidableState('accepted')).toBe(false)
    expect(isWithdrawableState('accepted')).toBe(true)
    expect(isWithdrawableState('unconfirmed')).toBe(false)
    expect(isClosedState('cancelled')).toBe(true)
    expect(isClosedState('new')).toBe(false)
  })

  it('maps tabs to states and states to tabs', () => {
    expect(tabStates('new')).toEqual(['new'])
    expect(tabStates('accepted')).toEqual(['accepted'])
    expect(tabStates('closed')).toEqual(['rejected', 'withdrawn', 'cancelled'])
    expect(tabOf('unconfirmed')).toBeNull()
    expect(tabOf('waiting')).toBe('waiting')
    expect(tabOf('new')).toBe('new')
    expect(tabOf('accepted')).toBe('accepted')
    expect(tabOf('rejected')).toBe('closed')
  })
})

describe('contact data (BR-OE1)', () => {
  it('normalises addresses, names and phones', () => {
    expect(normalizeEmail('  Ala@Example.TEST ')).toBe('ala@example.test')
    expect(cleanName('  Jan   Maria ')).toBe('Jan Maria')
    expect(comparableName(' Łucja  Żółć ')).toBe('łucja zołc')
    expect(normalizePhone('601 234 567')).toBe('+48601234567')
    expect(normalizePhone('0049 (30) 1234-5678')).toBe('+493012345678')
    expect(normalizePhone('+48 601.234.567')).toBe('+48601234567')
    expect(normalizePhone('12345')).toBeNull()
  })

  it('builds the same entrant key source for the same entry typed twice (BR-OE3)', () => {
    expect(entrantKeySource({ kind: 'team', email: 'A@b.test ', teamName: 'Orlik  Wola' })).toBe(
      'team|a@b.test|orlik wola',
    )
    expect(
      entrantKeySource({
        kind: 'individual',
        email: 'a@b.test',
        childFirstName: 'Zoë',
        childLastName: 'Nowak',
        birthYear: 2015,
      }),
    ).toBe('individual|a@b.test|zoe|nowak|2015')
  })
})

describe('categories and places (DD-OE05, BR-OE4, DD-OE08)', () => {
  const category = { birthYearFrom: 2014, birthYearTo: 2016 }

  it('checks the birth year against the range and the current year', () => {
    expect(birthYearFits(2015, category, 2026)).toBe(true)
    expect(birthYearFits(2012, category, 2026)).toBe(false)
    expect(birthYearFits(2017, category, 2026)).toBe(false)
    expect(birthYearFits(2016, { birthYearFrom: 2014, birthYearTo: 2030 }, 2015)).toBe(false)
  })

  it('tells a full category and where a confirmed entry goes', () => {
    expect(isCategoryFull(null, 99)).toBe(false)
    expect(isCategoryFull(2, 1)).toBe(false)
    expect(isCategoryFull(2, 2)).toBe(true)
    expect(confirmedState(2, 2)).toBe('waiting')
    expect(confirmedState(null, 5)).toBe('new')
    expect(acceptNeedsOverLimit(2, 2, false)).toBe(true)
    expect(acceptNeedsOverLimit(2, 2, true)).toBe(false)
    expect(acceptNeedsOverLimit(2, 1, false)).toBe(false)
  })

  it('numbers the waiting list per category by time, ties by id', () => {
    const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 10, minute))
    const numbers = waitingNumbers([
      { id: 'b', categoryId: 'c1', waitingSince: at(1) },
      { id: 'a', categoryId: 'c1', waitingSince: at(1) },
      { id: 'c', categoryId: 'c1', waitingSince: at(0) },
      { id: 'd', categoryId: 'c2', waitingSince: at(5) },
      { id: 'e', categoryId: 'c2', waitingSince: null },
    ])
    expect(Object.fromEntries(numbers)).toEqual({ c: 1, a: 2, b: 3, d: 1 })
  })

  it('finds the categories with a freed place and a waiting list', () => {
    expect(
      freedCategories([
        { id: 'free', places: 2, taken: 1, waiting: 1 },
        { id: 'full', places: 2, taken: 2, waiting: 1 },
        { id: 'nobody', places: 2, taken: 1, waiting: 0 },
        { id: 'unlimited', places: null, taken: 1, waiting: 1 },
      ]),
    ).toEqual(['free'])
    expect(freedPlaceKey('c1', '2026-12-01')).toBe('place_freed:c1:2026-12-01')
  })
})

describe('time rules (BR-OE6, BR-OE8, R27, R28)', () => {
  const now = new Date('2026-12-10T12:00:00.000Z')

  it('computes the retention cut-offs', () => {
    expect(unconfirmedCutoff(now).toISOString()).toBe('2026-12-09T12:00:00.000Z')
    expect(eventRetentionCutoff(now).toISOString()).toBe('2026-11-10T12:00:00.000Z')
  })

  it('tells whether the event started or ended', () => {
    expect(eventStarted(null, now)).toBe(false)
    expect(eventStarted(new Date('2026-12-10T12:00:00.000Z'), now)).toBe(true)
    expect(eventStarted(new Date('2026-12-11T00:00:00.000Z'), now)).toBe(false)
    expect(eventEnded(null, now)).toBe(false)
    expect(eventEnded(new Date('2026-12-10T11:00:00.000Z'), now)).toBe(true)
    expect(eventEnded(new Date('2026-12-10T12:00:00.000Z'), now)).toBe(false)
  })
})

describe('signupAllowedOnInstance (Q-OE11, *Rollout*)', () => {
  it('runs everywhere but production, and in production only with the flag on', () => {
    expect(signupAllowedOnInstance({})).toBe(true)
    expect(signupAllowedOnInstance({ VEREINO_ENVIRONMENT: 'staging' })).toBe(true)
    expect(signupAllowedOnInstance({ VEREINO_ENVIRONMENT: 'production' })).toBe(false)
    expect(signupAllowedOnInstance({ VEREINO_ENVIRONMENT: 'production', OPEN_EVENTS_SIGNUP_PRODUCTION: 'off' })).toBe(
      false,
    )
    expect(signupAllowedOnInstance({ VEREINO_ENVIRONMENT: ' production ', OPEN_EVENTS_SIGNUP_PRODUCTION: ' on' })).toBe(
      true,
    )
  })
})

describe('entryCounts (DD-OE14)', () => {
  it('counts the confirmed entries and the decided ones', () => {
    const at = new Date()
    expect(
      entryCounts([
        { state: 'unconfirmed', confirmedAt: null },
        { state: 'new', confirmedAt: at },
        { state: 'accepted', confirmedAt: at },
        { state: 'rejected', confirmedAt: at },
        { state: 'withdrawn', confirmedAt: at },
        { state: 'cancelled', confirmedAt: at },
      ]),
    ).toEqual({ confirmed: 5, accepted: 1, rejected: 1, withdrawn: 1, playersCheckedIn: 0 })
  })

  it('adds the players of the checked-in entries: a team its count, an individual entry one (#1114)', () => {
    const at = new Date()
    expect(
      entryCounts([
        { state: 'accepted', confirmedAt: at, kind: 'team', checkedInAt: at, checkedInPlayers: 9 },
        { state: 'accepted', confirmedAt: at, kind: 'team', checkedInAt: at, checkedInPlayers: null },
        { state: 'accepted', confirmedAt: at, kind: 'team', checkedInAt: null, checkedInPlayers: 7 },
        { state: 'accepted', confirmedAt: at, kind: 'individual', checkedInAt: at },
      ]).playersCheckedIn,
    ).toBe(10)
  })
})

describe('fee tiers (DD-OE10)', () => {
  it('refuses a member claim of a team and a partner claim outside the list', () => {
    expect(tierClaimProblem('team', { tier: 'member', partnerClubId: null }, [])).toBe('fee_tier_invalid')
    expect(tierClaimProblem('team', { tier: 'partner', partnerClubId: 'p1' }, ['p1'])).toBeNull()
    expect(tierClaimProblem('team', { tier: 'partner', partnerClubId: 'p2' }, ['p1'])).toBe('partner_club_invalid')
    expect(tierClaimProblem('team', { tier: 'partner', partnerClubId: null }, ['p1'])).toBe('partner_club_invalid')
    expect(tierClaimProblem('individual', { tier: 'member', partnerClubId: null }, [])).toBeNull()
    expect(tierClaimProblem('individual', { tier: 'standard', partnerClubId: 'p1' }, ['p1'])).toBe(
      'partner_club_invalid',
    )
    expect(tierClaimProblem('individual', { tier: 'standard', partnerClubId: null }, [])).toBeNull()
  })

  it('picks the fee of a tier, falling back to the standard fee', () => {
    const category = { feeStandard: 15000, feeMember: 5000, feePartner: null }
    expect(feeForTier(category, 'standard')).toBe(15000)
    expect(feeForTier(category, 'member')).toBe(5000)
    expect(feeForTier(category, 'partner')).toBe(15000)
    expect(feeForTier({ feeStandard: 1, feeMember: null, feePartner: 0 }, 'member')).toBe(1)
    expect(feeForTier({ feeStandard: 1, feeMember: null, feePartner: 0 }, 'partner')).toBe(0)
  })
})
